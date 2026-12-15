import { HttpClient, HttpRequest, HttpResponse } from '../../src';

export const SECRET_KEY = 'sk_test_abcDEF123';
export const ACCESS_TOKEN = 'access-token-1';

type Reply =
  HttpResponse | Error | ((request: HttpRequest) => HttpResponse | Promise<HttpResponse>);

export function jsonResponse(
  status: number,
  body: unknown,
  headers: HttpResponse['headers'] = {},
): HttpResponse {
  return { status, headers, body: JSON.stringify(body) };
}

export function success(data: unknown, message = 'OK'): HttpResponse {
  return jsonResponse(200, { status: true, message, errors: [], error_code: null, data });
}

export function failure(
  status: number,
  message: string,
  errorCode: number | string | null = null,
  errors: unknown = [],
): HttpResponse {
  return jsonResponse(status, {
    status: false,
    message,
    errors,
    error_code: errorCode,
    data: null,
  });
}

export function tokenResponse(accessToken = ACCESS_TOKEN, expiresAt?: string): HttpResponse {
  return success({
    access_token: accessToken,
    expires_at: expiresAt === undefined ? new Date(Date.now() + 600000).toISOString() : expiresAt,
    supports_3d: true,
    supports_2d: false,
    supports_white_label: false,
    supports_installment: true,
  });
}

export class FakeHttpClient implements HttpClient {
  readonly requests: HttpRequest[] = [];
  private readonly apiReplies: Reply[] = [];
  private readonly tokenReplies: Reply[] = [];

  reply(...replies: Reply[]): this {
    this.apiReplies.push(...replies);
    return this;
  }

  replyToken(...replies: Reply[]): this {
    this.tokenReplies.push(...replies);
    return this;
  }

  get apiRequests(): HttpRequest[] {
    return this.requests.filter((request) => !isTokenRequest(request));
  }

  get tokenRequests(): HttpRequest[] {
    return this.requests.filter(isTokenRequest);
  }

  get lastApiRequest(): HttpRequest {
    const requests = this.apiRequests;
    const request = requests[requests.length - 1];

    if (request === undefined) {
      throw new Error('No API request was sent.');
    }

    return request;
  }

  async request(request: HttpRequest): Promise<HttpResponse> {
    this.requests.push(request);

    const queue = isTokenRequest(request) ? this.tokenReplies : this.apiReplies;
    const reply = queue.shift();

    if (reply === undefined) {
      if (isTokenRequest(request)) {
        return tokenResponse();
      }
      throw new Error(`No reply queued for ${request.method} ${request.url}`);
    }

    if (reply instanceof Error) {
      throw reply;
    }

    return typeof reply === 'function' ? reply(request) : reply;
  }
}

function isTokenRequest(request: HttpRequest): boolean {
  return request.url.indexOf('token/get-token') !== -1;
}

export function decodeBody(request: HttpRequest): Record<string, string> {
  const decoded: Record<string, string> = {};

  new URLSearchParams(request.body === undefined ? '' : request.body).forEach((value, key) => {
    decoded[key] = value;
  });

  return decoded;
}

export function decodeQuery(request: HttpRequest): Record<string, string> {
  const decoded: Record<string, string> = {};

  new URL(request.url).searchParams.forEach((value, key) => {
    decoded[key] = value;
  });

  return decoded;
}
