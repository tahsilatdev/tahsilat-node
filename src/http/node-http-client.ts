import * as http from 'http';
import * as https from 'https';
import { URL } from 'url';

import { TahsilatConnectionError } from '../errors';
import { defineHiddenProperty } from '../hidden-property';
import { HttpClient, HttpRequest, HttpResponse } from './http-client';
import { evictIdleSockets, markSocketInUse } from './idle-socket-eviction';

const MAX_RESPONSE_BYTES = 10 * 1024 * 1024;
const IDLE_SOCKET_MS = 15000;

export interface NodeHttpClientOptions {
  agent?: http.Agent | https.Agent;
}

export class NodeHttpClient implements HttpClient {
  private readonly agent!: http.Agent | https.Agent | undefined;
  private keepAliveAgent!: https.Agent | undefined;

  constructor(options: NodeHttpClientOptions = {}) {
    defineHiddenProperty(this, 'agent', options.agent);
    defineHiddenProperty(this, 'keepAliveAgent', undefined);
  }

  request(request: HttpRequest): Promise<HttpResponse> {
    return new Promise<HttpResponse>((resolve, reject) => {
      const url = new URL(request.url);
      const isSecure = url.protocol === 'https:';
      const headers: Record<string, string | number> = Object.assign({}, request.headers);
      const body = request.body === undefined ? '' : request.body;

      if (request.method !== 'GET') {
        headers['Content-Length'] = Buffer.byteLength(body);
      }

      let isSettled = false;
      let isRequestSent = false;
      let connectTimer: NodeJS.Timeout | undefined;

      const clientRequest = (isSecure ? https : http).request({
        protocol: url.protocol,
        hostname: url.hostname.replace(/^\[|\]$/g, ''),
        port: url.port || undefined,
        path: url.pathname + url.search,
        method: request.method,
        headers,
        agent: this.resolveAgent(isSecure),
      });

      const totalTimer = setTimeout(() => {
        fail(
          new TahsilatConnectionError(
            `The request to the Tahsilat API timed out after ${request.timeout} ms. ` +
              'A mutating request (payment, refund, pre-auth) may still have been processed; ' +
              'query the transaction before retrying.',
            { isTimeout: true, isRequestSent },
          ),
        );
      }, request.timeout);

      const clearTimers = (): void => {
        clearTimeout(totalTimer);
        if (connectTimer !== undefined) {
          clearTimeout(connectTimer);
        }
      };

      const fail = (error: TahsilatConnectionError): void => {
        if (isSettled) {
          return;
        }
        isSettled = true;
        clearTimers();
        clientRequest.destroy();
        reject(error);
      };

      const succeed = (response: HttpResponse): void => {
        if (isSettled) {
          return;
        }
        isSettled = true;
        clearTimers();
        resolve(response);
      };

      clientRequest.on('socket', (socket) => {
        markSocketInUse(socket);

        if (isSettled) {
          return;
        }

        if (!socket.connecting) {
          isRequestSent = true;
          return;
        }

        connectTimer = setTimeout(() => {
          fail(
            new TahsilatConnectionError(
              `Could not connect to the Tahsilat API within ${request.connectTimeout} ms.`,
              { isTimeout: true, isRequestSent: false },
            ),
          );
        }, request.connectTimeout);

        socket.once(isSecure ? 'secureConnect' : 'connect', () => {
          isRequestSent = true;
          if (connectTimer !== undefined) {
            clearTimeout(connectTimer);
          }
        });
      });

      clientRequest.on('error', (error: Error) => {
        fail(
          new TahsilatConnectionError(`Could not reach the Tahsilat API: ${error.message}`, {
            isRequestSent,
            cause: error,
          }),
        );
      });

      clientRequest.on('response', (response) => {
        const chunks: Buffer[] = [];
        let receivedBytes = 0;

        response.on('data', (chunk: Buffer) => {
          receivedBytes += chunk.length;
          if (receivedBytes > MAX_RESPONSE_BYTES) {
            fail(
              new TahsilatConnectionError(
                `The Tahsilat API response exceeded ${MAX_RESPONSE_BYTES} bytes.`,
                { isRequestSent: true },
              ),
            );
            return;
          }
          chunks.push(chunk);
        });

        response.on('error', (error: Error) => {
          fail(
            new TahsilatConnectionError(
              `Connection to the Tahsilat API was lost: ${error.message}`,
              { isRequestSent: true, cause: error },
            ),
          );
        });

        response.on('aborted', () => {
          fail(
            new TahsilatConnectionError('Connection to the Tahsilat API was lost.', {
              isRequestSent: true,
            }),
          );
        });

        response.on('end', () => {
          succeed({
            status: response.statusCode === undefined ? 0 : response.statusCode,
            headers: response.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      });

      clientRequest.end(request.method === 'GET' ? undefined : body);
    });
  }

  private resolveAgent(isSecure: boolean): http.Agent | https.Agent | undefined {
    if (this.agent !== undefined) {
      return this.agent;
    }

    if (!isSecure) {
      return undefined;
    }

    if (this.keepAliveAgent === undefined) {
      this.keepAliveAgent = new https.Agent({ keepAlive: true });
      evictIdleSockets(this.keepAliveAgent, IDLE_SOCKET_MS);
    }

    return this.keepAliveAgent;
  }
}
