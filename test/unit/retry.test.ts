import { describe, expect, it } from 'vitest';

import { TahsilatConnectionError } from '../../src';
import { resolveConfig } from '../../src/config';
import { ApiRequester } from '../../src/http/api-requester';
import { FakeHttpClient, SECRET_KEY, success } from '../support/fake-http-client';

const notConnected = (): TahsilatConnectionError =>
  new TahsilatConnectionError('ECONNREFUSED', { isRequestSent: false });
const brokenAfterSend = (): TahsilatConnectionError =>
  new TahsilatConnectionError('ECONNRESET', { isRequestSent: true });
const timedOut = (): TahsilatConnectionError =>
  new TahsilatConnectionError('timeout', { isTimeout: true, isRequestSent: true });

function createRequester(
  http: FakeHttpClient,
  maxNetworkRetries?: number,
): { requester: ApiRequester; delays: number[] } {
  const delays: number[] = [];
  const requester = new ApiRequester(
    SECRET_KEY,
    resolveConfig(SECRET_KEY, { maxNetworkRetries }),
    http,
    (milliseconds) => {
      delays.push(milliseconds);
      return Promise.resolve();
    },
  );

  return { requester, delays };
}

const POST = { method: 'POST' as const, path: 'transaction/refund', body: { transaction_id: 1 } };
const GET = { method: 'GET' as const, path: 'transaction/1' };

describe('network retries', () => {
  it('retries a POST that never reached the server', async () => {
    const http = new FakeHttpClient().reply(notConnected(), notConnected(), success({ id: 1 }));
    const { requester, delays } = createRequester(http);

    const envelope = await requester.request(POST);

    expect(envelope.data).toEqual({ id: 1 });
    expect(http.apiRequests).toHaveLength(3);
    expect(delays).toHaveLength(2);
  });

  it.each([
    ['a broken connection', brokenAfterSend],
    ['a timeout', timedOut],
  ])('does not retry a POST after %s once the request was sent', async (_label, createError) => {
    const http = new FakeHttpClient().reply(createError(), success({ id: 1 }));
    const { requester, delays } = createRequester(http);

    await expect(requester.request(POST)).rejects.toBeInstanceOf(TahsilatConnectionError);
    expect(http.apiRequests).toHaveLength(1);
    expect(delays).toHaveLength(0);
  });

  it.each([
    ['a broken connection', brokenAfterSend],
    ['a timeout', timedOut],
  ])('retries a GET after %s', async (_label, createError) => {
    const http = new FakeHttpClient().reply(createError(), success({ id: 1 }));
    const { requester } = createRequester(http);

    await expect(requester.request(GET)).resolves.toMatchObject({ data: { id: 1 } });
    expect(http.apiRequests).toHaveLength(2);
  });

  it('retries the token request after a timeout', async () => {
    const http = new FakeHttpClient().replyToken(timedOut()).reply(success({ id: 1 }));
    const { requester } = createRequester(http);

    await requester.request(GET);

    expect(http.tokenRequests).toHaveLength(2);
  });

  it('reports a failed token request as a request that was never sent', async () => {
    const http = new FakeHttpClient().replyToken(timedOut());
    const { requester } = createRequester(http, 0);

    const error = await requester.request(POST).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(TahsilatConnectionError);
    expect(error).toMatchObject({ isRequestSent: false, isTimeout: true });
    expect((error as Error).message).toMatch(/access token.*not sent/);
    expect(http.apiRequests).toHaveLength(0);
  });

  it('gives up after maxNetworkRetries and surfaces the last error', async () => {
    const http = new FakeHttpClient().reply(
      notConnected(),
      notConnected(),
      notConnected(),
      notConnected(),
      success({ id: 1 }),
    );
    const { requester, delays } = createRequester(http);

    await expect(requester.request(GET)).rejects.toBeInstanceOf(TahsilatConnectionError);
    expect(http.apiRequests).toHaveLength(4);
    expect(delays).toHaveLength(3);
  });

  it('honours maxNetworkRetries from the client and from the request', async () => {
    const clientLevel = new FakeHttpClient().reply(notConnected(), success({ id: 1 }));
    await expect(createRequester(clientLevel, 0).requester.request(GET)).rejects.toBeInstanceOf(
      TahsilatConnectionError,
    );
    expect(clientLevel.apiRequests).toHaveLength(1);

    const requestLevel = new FakeHttpClient().reply(notConnected(), success({ id: 1 }));
    await expect(
      createRequester(requestLevel).requester.request(GET, { maxNetworkRetries: 0 }),
    ).rejects.toBeInstanceOf(TahsilatConnectionError);
    expect(requestLevel.apiRequests).toHaveLength(1);
  });

  it('backs off progressively and never waits more than 2 seconds', async () => {
    const http = new FakeHttpClient().reply(
      notConnected(),
      notConnected(),
      notConnected(),
      notConnected(),
      notConnected(),
      notConnected(),
      success({ id: 1 }),
    );
    const { requester, delays } = createRequester(http, 6);

    await requester.request(GET);

    expect(delays[0]).toBeGreaterThanOrEqual(500);
    expect(delays[0]).toBeLessThan(600);
    expect(delays[1]).toBeGreaterThanOrEqual(1000);
    expect(delays[1]).toBeLessThan(1100);
    expect(Math.max(...delays)).toBeLessThanOrEqual(2000);
  });

  it('does not retry an error that is not a connection error', async () => {
    const http = new FakeHttpClient().reply(new Error('boom'), success({ id: 1 }));
    const { requester } = createRequester(http);

    await expect(requester.request(GET)).rejects.toThrow('boom');
    expect(http.apiRequests).toHaveLength(1);
  });

  it('waits with a real timer by default', async () => {
    const http = new FakeHttpClient().reply(notConnected(), success({ id: 1 }));
    const requester = new ApiRequester(SECRET_KEY, resolveConfig(SECRET_KEY, {}), http);
    const startedAt = Date.now();

    await requester.request(GET);

    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(450);
  });
});
