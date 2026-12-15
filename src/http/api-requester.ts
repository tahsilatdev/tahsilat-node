import { ResolvedConfig, resolveDuration, resolveRetries } from '../config';
import { TahsilatConnectionError } from '../errors';
import { defineHiddenProperty } from '../hidden-property';
import { TokenData } from '../resources/token';
import { VERSION } from '../version';
import { encodeForm, FormParams } from './form-encoder';
import { HttpClient, HttpMethod, HttpRequest, HttpResponse } from './http-client';
import { ApiEnvelope, isTokenRejected, parseResponse } from './response-parser';
import { TokenManager } from './token-manager';

const TOKEN_PATH = 'token/get-token';
const BACKOFF_STEP_MS = 500;
const BACKOFF_JITTER_MS = 100;
const MAX_BACKOFF_MS = 2000;

export interface RequestOptions {
  /** Time allowed for each attempt of this request, in milliseconds. */
  timeout?: number;
  /** Overrides the client's `maxNetworkRetries` for this request. */
  maxNetworkRetries?: number;
}

export interface ApiRequest {
  method: HttpMethod;
  path: string;
  query?: FormParams;
  body?: FormParams;
}

export type Sleep = (milliseconds: number) => Promise<void>;

interface ResolvedRequestOptions {
  timeout: number;
  maxNetworkRetries: number;
}

const defaultSleep: Sleep = (milliseconds) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, milliseconds);
  });

export class ApiRequester {
  private readonly secretKey!: string;
  private readonly tokenManager: TokenManager;
  private readonly userAgent: string;

  constructor(
    secretKey: string,
    private readonly config: ResolvedConfig,
    private readonly httpClient: HttpClient,
    private readonly sleep: Sleep = defaultSleep,
  ) {
    defineHiddenProperty(this, 'secretKey', secretKey);
    this.tokenManager = new TokenManager(() => this.createToken());
    this.userAgent = `tahsilat-node/${VERSION} (node ${process.version}; ${process.platform})`;
  }

  async createToken(options?: RequestOptions): Promise<TokenData> {
    const resolved = this.resolveOptions(options);
    const response = await this.send(
      this.buildRequest({ method: 'POST', path: TOKEN_PATH }, this.secretKey, resolved),
      true,
      resolved,
    );

    return parseResponse(response).data as TokenData;
  }

  async request(apiRequest: ApiRequest, options?: RequestOptions): Promise<ApiEnvelope> {
    const resolved = this.resolveOptions(options);
    const isSafeToRepeat = apiRequest.method === 'GET';
    const token = await this.acquireToken(this.tokenManager.getToken());
    let response = await this.send(
      this.buildRequest(apiRequest, token, resolved),
      isSafeToRepeat,
      resolved,
    );

    if (isTokenRejected(response)) {
      const freshToken = await this.acquireToken(this.tokenManager.refresh(token));
      response = await this.send(
        this.buildRequest(apiRequest, freshToken, resolved),
        isSafeToRepeat,
        resolved,
      );
    }

    return parseResponse(response);
  }

  private async acquireToken(pendingToken: Promise<string>): Promise<string> {
    try {
      return await pendingToken;
    } catch (error) {
      if (error instanceof TahsilatConnectionError) {
        throw new TahsilatConnectionError(
          `Could not obtain an access token, so the request was not sent. ${error.message}`,
          { isTimeout: error.isTimeout, isRequestSent: false, cause: error },
        );
      }

      throw error;
    }
  }

  private resolveOptions(options: RequestOptions | null | undefined): ResolvedRequestOptions {
    const given = options || {};

    return {
      timeout: resolveDuration('timeout', given.timeout, this.config.timeout),
      maxNetworkRetries: resolveRetries(given.maxNetworkRetries, this.config.maxNetworkRetries),
    };
  }

  private buildRequest(
    apiRequest: ApiRequest,
    bearer: string,
    options: ResolvedRequestOptions,
  ): HttpRequest {
    const query = encodeForm(apiRequest.query);
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Accept-Language': 'tr',
      Authorization: `Bearer ${bearer}`,
      'User-Agent': this.userAgent,
    };
    const request: HttpRequest = {
      method: apiRequest.method,
      url: this.config.apiBase + apiRequest.path + (query === '' ? '' : `?${query}`),
      headers,
      timeout: options.timeout,
      connectTimeout: this.config.connectTimeout,
    };

    if (apiRequest.method !== 'GET') {
      const isTokenRequest = apiRequest.path === TOKEN_PATH;
      headers['Content-Type'] = isTokenRequest
        ? 'application/json'
        : 'application/x-www-form-urlencoded';
      request.body = encodeForm(apiRequest.body);
    }

    return request;
  }

  private async send(
    request: HttpRequest,
    isSafeToRepeat: boolean,
    options: ResolvedRequestOptions,
  ): Promise<HttpResponse> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.httpClient.request(request);
      } catch (error) {
        const isRetryable =
          error instanceof TahsilatConnectionError && (isSafeToRepeat || !error.isRequestSent);

        if (!isRetryable || attempt >= options.maxNetworkRetries) {
          throw error;
        }

        await this.sleep(backoffDelay(attempt));
      }
    }
  }
}

function backoffDelay(attempt: number): number {
  const jitter = Math.floor(Math.random() * BACKOFF_JITTER_MS);

  return Math.min(BACKOFF_STEP_MS * (attempt + 1) + jitter, MAX_BACKOFF_MS);
}
