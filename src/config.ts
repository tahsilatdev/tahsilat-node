import * as http from 'http';
import * as https from 'https';
import { URL } from 'url';

import { TahsilatAuthenticationError, TahsilatInvalidRequestError } from './errors';
import { HttpClient } from './http/http-client';

export const LIVE_API_BASE = 'https://api.tahsilat.com/v1/';
export const SANDBOX_API_BASE = 'https://api.sandbox.tahsilat.com/v1/';

export const DEFAULT_TIMEOUT_MS = 80000;
export const DEFAULT_CONNECT_TIMEOUT_MS = 30000;
export const DEFAULT_MAX_NETWORK_RETRIES = 3;

const SECRET_KEY_PATTERN = /^sk_(live|test)_[a-zA-Z0-9]+$/;
const SANDBOX_KEY_PREFIX = 'sk_test_';
const LOOPBACK_HOSTNAMES = ['localhost', '127.0.0.1', '[::1]', '::1'];

export interface TahsilatClientOptions {
  /** Overrides the API base URL. Must be HTTPS unless it points at this machine. */
  apiBase?: string;
  /** Total time allowed for one request, in milliseconds. Default 80000. */
  timeout?: number;
  /** Time allowed to establish the connection, in milliseconds. Default 30000. */
  connectTimeout?: number;
  /** How many times a request that failed at network level is retried. Default 3. */
  maxNetworkRetries?: number;
  /** Agent used by the built-in transport, for example to go through a proxy. */
  httpAgent?: http.Agent | https.Agent;
  /** Replaces the built-in transport entirely. */
  httpClient?: HttpClient;
}

export interface ResolvedConfig {
  apiBase: string;
  timeout: number;
  connectTimeout: number;
  maxNetworkRetries: number;
}

export function assertSecretKey(secretKey: unknown): string {
  if (typeof secretKey !== 'string' || secretKey === '') {
    throw new TahsilatAuthenticationError('A secret key is required.', { httpStatus: 0 });
  }

  if (!SECRET_KEY_PATTERN.test(secretKey)) {
    throw new TahsilatAuthenticationError(
      'Invalid secret key format. The key must start with "sk_live_" or "sk_test_". ' +
        'Public keys (pk_*) cannot be used for server-side API calls.',
      { httpStatus: 0 },
    );
  }

  return secretKey;
}

export function isSandboxKey(secretKey: string): boolean {
  return secretKey.indexOf(SANDBOX_KEY_PREFIX) === 0;
}

function resolveApiBase(secretKey: string, apiBase: string | undefined): string {
  if (apiBase === undefined) {
    return isSandboxKey(secretKey) ? SANDBOX_API_BASE : LIVE_API_BASE;
  }

  let url: URL;

  try {
    url = new URL(apiBase);
  } catch (error) {
    throw new TahsilatInvalidRequestError('apiBase must be an absolute URL.');
  }

  const isLoopback = LOOPBACK_HOSTNAMES.indexOf(url.hostname) !== -1;

  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopback)) {
    throw new TahsilatInvalidRequestError('The Tahsilat API must be called over HTTPS.');
  }

  if (url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '') {
    throw new TahsilatInvalidRequestError(
      'apiBase must not contain credentials, a query string or a fragment.',
    );
  }

  return url.origin + url.pathname.replace(/\/+$/, '') + '/';
}

const MAX_TIMER_MS = 2147483647;

export function resolveDuration(name: string, value: number | undefined, fallback: number): number {
  if (value === undefined) {
    return fallback;
  }

  if (typeof value !== 'number' || !(value > 0) || value > MAX_TIMER_MS) {
    throw new TahsilatInvalidRequestError(
      `${name} must be a positive number of milliseconds, at most ${MAX_TIMER_MS}.`,
    );
  }

  return value;
}

export function resolveRetries(value: number | undefined, fallback: number): number {
  if (value === undefined) {
    return fallback;
  }

  if (!Number.isInteger(value) || value < 0) {
    throw new TahsilatInvalidRequestError('maxNetworkRetries must be a non-negative integer.');
  }

  return value;
}

export function resolveConfig(secretKey: string, options: TahsilatClientOptions): ResolvedConfig {
  return {
    apiBase: resolveApiBase(secretKey, options.apiBase),
    timeout: resolveDuration('timeout', options.timeout, DEFAULT_TIMEOUT_MS),
    connectTimeout: resolveDuration(
      'connectTimeout',
      options.connectTimeout,
      DEFAULT_CONNECT_TIMEOUT_MS,
    ),
    maxNetworkRetries: resolveRetries(options.maxNetworkRetries, DEFAULT_MAX_NETWORK_RETRIES),
  };
}
