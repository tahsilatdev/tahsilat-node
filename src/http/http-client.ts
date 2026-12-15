export type HttpMethod = 'GET' | 'POST' | 'DELETE';

export interface HttpRequest {
  method: HttpMethod;
  url: string;
  headers: Record<string, string>;
  body?: string;
  timeout: number;
  connectTimeout: number;
}

export interface HttpResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

/**
 * Transport used for every API call. Implementations must not follow redirects and must reject
 * with a `TahsilatConnectionError` when no complete response is received.
 */
export interface HttpClient {
  request(request: HttpRequest): Promise<HttpResponse>;
}
