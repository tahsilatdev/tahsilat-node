import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TahsilatApiError, TahsilatAuthenticationError, TahsilatClient } from '../../src';
import {
  failure,
  FakeHttpClient,
  SECRET_KEY,
  success,
  tokenResponse,
} from '../support/fake-http-client';

const CUSTOMER_ID = 10000000000001;
const START = new Date('2026-12-14T10:00:00Z');

function isoAfter(seconds: number): string {
  return new Date(Date.now() + seconds * 1000).toISOString();
}

describe('access token lifecycle', () => {
  let http: FakeHttpClient;
  let client: TahsilatClient;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: START });
    http = new FakeHttpClient();
    client = new TahsilatClient(SECRET_KEY, { httpClient: http, maxNetworkRetries: 0 });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not request a token until the first API call', () => {
    expect(http.requests).toHaveLength(0);
  });

  it('mints the token with the secret key and calls the API with the access token', async () => {
    http.replyToken(tokenResponse('token-a')).reply(success({ id: 1 }));

    await client.customers.retrieve(CUSTOMER_ID);

    const [tokenRequest] = http.tokenRequests;
    expect(tokenRequest?.method).toBe('POST');
    expect(tokenRequest?.url).toBe('https://api.sandbox.tahsilat.com/v1/token/get-token');
    expect(tokenRequest?.headers.Authorization).toBe(`Bearer ${SECRET_KEY}`);
    expect(tokenRequest?.headers['Content-Type']).toBe('application/json');
    expect(http.lastApiRequest.headers.Authorization).toBe('Bearer token-a');
  });

  it('reuses the token across calls', async () => {
    http.reply(success({ id: 1 }), success({ id: 1 }), success({ id: 1 }));

    await client.customers.retrieve(CUSTOMER_ID);
    await client.customers.retrieve(CUSTOMER_ID);
    await client.customers.retrieve(CUSTOMER_ID);

    expect(http.tokenRequests).toHaveLength(1);
  });

  it('shares one token request between concurrent calls', async () => {
    http.reply(success({ id: 1 }), success({ id: 1 }), success({ id: 1 }));

    await Promise.all([
      client.customers.retrieve(CUSTOMER_ID),
      client.customers.retrieve(CUSTOMER_ID),
      client.customers.retrieve(CUSTOMER_ID),
    ]);

    expect(http.tokenRequests).toHaveLength(1);
  });

  it('renews the token 60 seconds before it expires', async () => {
    http
      .replyToken(tokenResponse('token-a', isoAfter(600)), tokenResponse('token-b'))
      .reply(success({ id: 1 }), success({ id: 1 }), success({ id: 1 }));

    await client.customers.retrieve(CUSTOMER_ID);
    vi.setSystemTime(new Date(START.getTime() + 539000));
    await client.customers.retrieve(CUSTOMER_ID);
    expect(http.tokenRequests).toHaveLength(1);

    vi.setSystemTime(new Date(START.getTime() + 541000));
    await client.customers.retrieve(CUSTOMER_ID);

    expect(http.tokenRequests).toHaveLength(2);
    expect(http.lastApiRequest.headers.Authorization).toBe('Bearer token-b');
  });

  it.each([
    ['a missing expiry', undefined as unknown as string],
    ['an unparseable expiry', 'soon'],
    ['an expiry in the past', '2020-01-01T00:00:00Z'],
    ['an expiry beyond the token lifetime', '2030-01-01T00:00:00Z'],
  ])('falls back to a 9 minute lifetime for %s', async (_label, expiresAt) => {
    http
      .replyToken(
        success({ access_token: 'token-a', expires_at: expiresAt }),
        tokenResponse('token-b'),
      )
      .reply(success({ id: 1 }), success({ id: 1 }), success({ id: 1 }));

    await client.customers.retrieve(CUSTOMER_ID);
    vi.setSystemTime(new Date(START.getTime() + 479000));
    await client.customers.retrieve(CUSTOMER_ID);
    expect(http.tokenRequests).toHaveLength(1);

    vi.setSystemTime(new Date(START.getTime() + 481000));
    await client.customers.retrieve(CUSTOMER_ID);
    expect(http.tokenRequests).toHaveLength(2);
  });

  it('refreshes the token once and repeats the request after a 401', async () => {
    http
      .replyToken(tokenResponse('token-a'), tokenResponse('token-b'))
      .reply(failure(401, 'Geçersiz token', 1002), success({ id: 7 }));

    const customer = await client.customers.retrieve(CUSTOMER_ID);

    expect(customer.id).toBe(7);
    expect(http.tokenRequests).toHaveLength(2);
    expect(http.apiRequests.map((request) => request.headers.Authorization)).toEqual([
      'Bearer token-a',
      'Bearer token-b',
    ]);
  });

  it('treats a 403 with error code 1002 as a rejected token', async () => {
    http
      .replyToken(tokenResponse('token-a'), tokenResponse('token-b'))
      .reply(failure(403, 'Geçersiz token', '1002'), success({ id: 7 }));

    await client.customers.retrieve(CUSTOMER_ID);

    expect(http.tokenRequests).toHaveLength(2);
  });

  it('does not refresh the token for any other 403', async () => {
    http.reply(failure(403, 'Yetkiniz yok', 1005));

    await expect(client.customers.retrieve(CUSTOMER_ID)).rejects.toBeInstanceOf(
      TahsilatAuthenticationError,
    );
    expect(http.tokenRequests).toHaveLength(1);
  });

  it('surfaces the error when the request is still rejected after a refresh', async () => {
    http.reply(failure(401, 'Yetkisiz erişim', 1000), failure(401, 'Yetkisiz erişim', 1000));

    await expect(client.customers.retrieve(CUSTOMER_ID)).rejects.toMatchObject({
      name: 'TahsilatAuthenticationError',
      httpStatus: 401,
      errorCode: 1000,
    });
    expect(http.apiRequests).toHaveLength(2);
    expect(http.tokenRequests).toHaveLength(2);
  });

  it('mints a single replacement when concurrent requests are all rejected', async () => {
    http
      .replyToken(tokenResponse('token-a'), tokenResponse('token-b'))
      .reply(
        failure(401, 'Geçersiz token', 1002),
        failure(401, 'Geçersiz token', 1002),
        success({ id: 1 }),
        success({ id: 1 }),
      );

    await Promise.all([
      client.customers.retrieve(CUSTOMER_ID),
      client.customers.retrieve(CUSTOMER_ID),
    ]);

    expect(http.tokenRequests).toHaveLength(2);
  });

  it('propagates a rejected secret key and retries minting on the next call', async () => {
    http
      .replyToken(failure(401, 'Kimlik doğrulama bilgileriniz geçersiz.', 1100))
      .reply(success({ id: 1 }));

    await expect(client.customers.retrieve(CUSTOMER_ID)).rejects.toBeInstanceOf(
      TahsilatAuthenticationError,
    );
    expect(http.apiRequests).toHaveLength(0);

    await client.customers.retrieve(CUSTOMER_ID);
    expect(http.tokenRequests).toHaveLength(2);
  });

  it('fails when the token answer carries no access token', async () => {
    http.replyToken(success({ expires_at: isoAfter(600) }));

    await expect(client.customers.retrieve(CUSTOMER_ID)).rejects.toBeInstanceOf(TahsilatApiError);
  });

  it('returns a fresh token with its capability flags from tokens.create', async () => {
    http.replyToken(tokenResponse('token-x'));

    const token = await client.tokens.create();

    expect(token.access_token).toBe('token-x');
    expect(token.supports_3d).toBe(true);
    expect(token.supports_2d).toBe(false);
  });
});
