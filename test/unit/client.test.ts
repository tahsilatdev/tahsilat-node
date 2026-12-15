import { inspect } from 'util';
import { describe, expect, it } from 'vitest';

import TahsilatDefault, {
  HttpResponse,
  LIVE_API_BASE,
  SANDBOX_API_BASE,
  TahsilatAuthenticationError,
  TahsilatClient,
  TahsilatError,
  TahsilatInvalidRequestError,
  VERSION,
  Webhook,
} from '../../src';
import { ACCESS_TOKEN, SECRET_KEY, success, tokenResponse } from '../support/fake-http-client';

const packageJson = require('../../package.json') as { version: string };

describe('TahsilatClient', () => {
  it('is also the default export', () => {
    expect(TahsilatDefault).toBe(TahsilatClient);
  });

  it('reports the version published in package.json', () => {
    expect(VERSION).toBe(packageJson.version);
  });

  it('targets the sandbox for test keys and production for live keys', () => {
    const sandbox = new TahsilatClient('sk_test_abc123');
    const live = new TahsilatClient('sk_live_abc123');

    expect(sandbox.apiBase).toBe(SANDBOX_API_BASE);
    expect(sandbox.isSandbox).toBe(true);
    expect(live.apiBase).toBe(LIVE_API_BASE);
    expect(live.isSandbox).toBe(false);
  });

  it.each([
    ['an empty key', ''],
    ['a public key', 'pk_test_abc123'],
    ['an unknown environment', 'sk_prod_abc123'],
    ['a key with whitespace', ' sk_test_abc123'],
    ['a key with a line break', 'sk_test_abc\r\nX-Injected: 1'],
    ['a non-string key', 42 as unknown as string],
  ])('rejects %s', (_label, key) => {
    expect(() => new TahsilatClient(key)).toThrow(TahsilatAuthenticationError);
    expect(() => new TahsilatClient(key)).toThrow(TahsilatError);
  });

  it('never echoes the rejected key in the error message', () => {
    const leakedKey = 'pk_live_doNotLeakMe';

    expect(() => new TahsilatClient(leakedKey)).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining(leakedKey) }),
    );
  });

  it('accepts an HTTPS apiBase and normalizes the trailing slash', () => {
    const client = new TahsilatClient(SECRET_KEY, { apiBase: 'https://example.test/v1' });

    expect(client.apiBase).toBe('https://example.test/v1/');
  });

  it.each(['http://localhost:8080/v1/', 'http://127.0.0.1:8080/v1', 'http://[::1]:8080/v1'])(
    'accepts the plain HTTP loopback address %s',
    (apiBase) => {
      expect(() => new TahsilatClient(SECRET_KEY, { apiBase })).not.toThrow();
    },
  );

  it.each([
    'http://api.tahsilat.com/v1/',
    'ftp://api.tahsilat.com/v1/',
    'not a url',
    'https://user:pass@example.test/v1/',
    'https://example.test/v1/?a=1',
    'https://example.test/v1/#fragment',
  ])('rejects the apiBase %s', (apiBase) => {
    expect(() => new TahsilatClient(SECRET_KEY, { apiBase })).toThrow(TahsilatInvalidRequestError);
  });

  it.each([
    ['timeout', { timeout: 0 }],
    ['timeout', { timeout: Number.NaN }],
    ['timeout', { timeout: 3e9 }],
    ['connectTimeout', { connectTimeout: -1 }],
    ['maxNetworkRetries', { maxNetworkRetries: -1 }],
    ['maxNetworkRetries', { maxNetworkRetries: 1.5 }],
  ])('rejects an invalid %s', (_name, options) => {
    expect(() => new TahsilatClient(SECRET_KEY, options)).toThrow(TahsilatInvalidRequestError);
  });

  it('does not expose the secret key or the access token when inspected or serialized', async () => {
    const answers = [tokenResponse(), success({ id: 1 })];
    const client = new TahsilatClient(SECRET_KEY, {
      httpClient: { request: () => Promise.resolve(answers.shift() as HttpResponse) },
    });

    await client.customers.retrieve(10000000000001);

    const dump = inspect(client, { depth: 10, showHidden: false }) + JSON.stringify(client);

    expect(answers).toHaveLength(0);
    expect(dump).not.toContain(SECRET_KEY);
    expect(dump).not.toContain(ACCESS_TOKEN);
  });

  it('exposes the webhook helpers on the client', () => {
    expect(new TahsilatClient(SECRET_KEY).webhooks).toBe(Webhook);
  });
});
