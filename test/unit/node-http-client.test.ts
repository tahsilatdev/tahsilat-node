import * as http from 'http';
import { AddressInfo } from 'net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  HttpRequest,
  NodeHttpClient,
  TahsilatClient,
  TahsilatConnectionError,
  TahsilatNotFoundError,
} from '../../src';
import { evictIdleSockets } from '../../src/http/idle-socket-eviction';
import { SECRET_KEY } from '../support/fake-http-client';

type Handler = (request: http.IncomingMessage, body: string, response: http.ServerResponse) => void;

interface Received {
  method: string | undefined;
  url: string | undefined;
  headers: http.IncomingHttpHeaders;
  body: string;
}

describe('NodeHttpClient', () => {
  let server: http.Server;
  let baseUrl: string;
  let received: Received[];
  let handler: Handler;

  beforeEach(async () => {
    received = [];
    handler = (_request, _body, response) => {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end('{"status":true,"data":{"ok":true}}');
    };
    server = http.createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        received.push({ method: request.method, url: request.url, headers: request.headers, body });
        handler(request, body, response);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
    });
  });

  function request(overrides: Partial<HttpRequest> = {}): HttpRequest {
    return Object.assign(
      {
        method: 'GET' as const,
        url: `${baseUrl}/v1/customers/1?a=1`,
        headers: { Accept: 'application/json' },
        timeout: 2000,
        connectTimeout: 2000,
      },
      overrides,
    );
  }

  it('sends a GET without a body and returns the response', async () => {
    const response = await new NodeHttpClient().request(request());

    expect(response.status).toBe(200);
    expect(JSON.parse(response.body)).toEqual({ status: true, data: { ok: true } });
    expect(response.headers['content-type']).toBe('application/json');
    expect(received[0]).toMatchObject({ method: 'GET', url: '/v1/customers/1?a=1', body: '' });
    expect(received[0]?.headers['content-length']).toBeUndefined();
  });

  it('sends a POST body with its byte length', async () => {
    const body = 'name=%C3%87a%C4%9Fr%C4%B1';

    await new NodeHttpClient().request(
      request({
        method: 'POST',
        body,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      }),
    );

    expect(received[0]?.body).toBe(body);
    expect(received[0]?.headers['content-length']).toBe(String(Buffer.byteLength(body)));
    expect(received[0]?.headers['content-type']).toBe('application/x-www-form-urlencoded');
  });

  it('sends an explicit zero length for an empty POST and for a DELETE', async () => {
    const client = new NodeHttpClient();

    await client.request(request({ method: 'POST' }));
    await client.request(request({ method: 'DELETE' }));

    expect(received.map((entry) => entry.headers['content-length'])).toEqual(['0', '0']);
  });

  it('decodes a multi-byte response split across chunks', async () => {
    handler = (_request, _body, response) => {
      const bytes = Buffer.from('{"message":"İşlem başarılı"}', 'utf8');
      response.writeHead(200);
      response.write(bytes.slice(0, 13));
      setTimeout(() => response.end(bytes.slice(13)), 10);
    };

    const response = await new NodeHttpClient().request(request());

    expect(JSON.parse(response.body)).toEqual({ message: 'İşlem başarılı' });
  });

  it('does not follow redirects', async () => {
    handler = (_request, _body, response) => {
      response.writeHead(302, { Location: 'https://attacker.test/' });
      response.end();
    };

    const response = await new NodeHttpClient().request(request());

    expect(response.status).toBe(302);
    expect(received).toHaveLength(1);
  });

  it('fails with a timeout when the server does not answer in time', async () => {
    handler = () => undefined;

    const error = await new NodeHttpClient()
      .request(request({ timeout: 100 }))
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(TahsilatConnectionError);
    expect(error).toMatchObject({ isTimeout: true, isRequestSent: true });
  });

  it('reports a refused connection as not sent', async () => {
    const closedPort = (server.address() as AddressInfo).port;
    await new Promise<void>((resolve) => server.close(() => resolve()));

    const error = await new NodeHttpClient()
      .request(request({ url: `http://127.0.0.1:${closedPort}/v1/x` }))
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(TahsilatConnectionError);
    expect(error).toMatchObject({ isTimeout: false, isRequestSent: false });
    expect((error as TahsilatConnectionError).cause).toBeInstanceOf(Error);

    await new Promise<void>((resolve) => server.listen(closedPort, '127.0.0.1', resolve));
  });

  it('reports a connection dropped mid-response as sent', async () => {
    handler = (request, _body, response) => {
      response.writeHead(200, { 'Content-Length': '1000' });
      response.write('{"status":');
      setTimeout(() => request.socket.destroy(), 10);
    };

    const error = await new NodeHttpClient().request(request()).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(TahsilatConnectionError);
    expect(error).toMatchObject({ isRequestSent: true });
  });

  it('reports a connection closed without any response as sent', async () => {
    handler = (request) => {
      request.socket.destroy();
    };

    const error = await new NodeHttpClient().request(request()).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(TahsilatConnectionError);
    expect(error).toMatchObject({ isRequestSent: true });
  });

  it('aborts a response larger than 10 MB', async () => {
    handler = (_request, _body, response) => {
      response.writeHead(200);
      response.end(Buffer.alloc(10 * 1024 * 1024 + 1, 'a'));
    };

    const error = await new NodeHttpClient()
      .request(request({ timeout: 10000 }))
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(TahsilatConnectionError);
    expect((error as Error).message).toMatch(/exceeded/);
  });

  it('uses the agent it is given and reuses its connections', async () => {
    const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
    const client = new NodeHttpClient({ agent });
    const ports = new Set<number | undefined>();
    handler = (request, _body, response) => {
      ports.add(request.socket.remotePort);
      response.writeHead(200);
      response.end('{}');
    };

    await client.request(request());
    await client.request(request());
    agent.destroy();

    expect(ports.size).toBe(1);
  });

  it('closes a pooled connection that stayed idle and opens a new one afterwards', async () => {
    const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
    evictIdleSockets(agent, 40);
    const client = new NodeHttpClient({ agent });
    const ports: (number | undefined)[] = [];
    handler = (request, _body, response) => {
      ports.push(request.socket.remotePort);
      response.writeHead(200);
      response.end('{}');
    };

    await client.request(request());
    await client.request(request());
    await new Promise((resolve) => setTimeout(resolve, 150));
    const idleSocketCount = Object.keys(agent.freeSockets).length;
    await client.request(request());
    agent.destroy();

    expect(idleSocketCount).toBe(0);
    expect(ports[1]).toBe(ports[0]);
    expect(ports[2]).not.toBe(ports[0]);
  });

  it('keeps a connection open while a slow answer is on its way', async () => {
    const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
    evictIdleSockets(agent, 40);
    const client = new NodeHttpClient({ agent });
    await client.request(request());
    handler = (_request, _body, response) => {
      setTimeout(() => {
        response.writeHead(200);
        response.end('{"slow":true}');
      }, 150);
    };

    const response = await client.request(request());
    agent.destroy();

    expect(response.body).toBe('{"slow":true}');
  });

  it('does not list its agents among its own properties', async () => {
    const client = new NodeHttpClient({ agent: new http.Agent() });

    await client.request(request());

    expect(Object.keys(client)).toEqual([]);
  });

  it('fails over HTTPS when nothing listens, without leaving the request pending', async () => {
    const client = new NodeHttpClient();
    const url = 'https://127.0.0.1:1/v1/x';

    const first = await client.request(request({ url })).catch((caught: unknown) => caught);
    const second = await client.request(request({ url })).catch((caught: unknown) => caught);

    expect(first).toMatchObject({ isRequestSent: false });
    expect(second).toBeInstanceOf(TahsilatConnectionError);
  });

  it('fails with a connect timeout when the host does not accept the connection', async () => {
    const error = await new NodeHttpClient()
      .request(request({ url: 'http://10.255.255.1:81/v1/x', connectTimeout: 150, timeout: 5000 }))
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(TahsilatConnectionError);
    expect(error).toMatchObject({ isRequestSent: false });
  });

  describe('through TahsilatClient', () => {
    function respondAsApi(): void {
      handler = (request, _body, response) => {
        response.writeHead(request.url === '/v1/customers/404' ? 404 : 200, {
          'Content-Type': 'application/json',
        });

        if (request.url === '/v1/token/get-token') {
          response.end(
            JSON.stringify({
              status: true,
              data: { access_token: 'live-token', expires_at: new Date(Date.now() + 600000) },
            }),
          );
        } else if (request.url === '/v1/customers/404') {
          response.end(
            JSON.stringify({ status: false, message: 'Müşteri bulunamadı.', error_code: 404 }),
          );
        } else {
          response.end(JSON.stringify({ status: true, data: { id: 1, name: 'Ayşe' } }));
        }
      };
    }

    it('performs the token exchange and the API call over a real socket', async () => {
      respondAsApi();
      const client = new TahsilatClient(SECRET_KEY, { apiBase: `${baseUrl}/v1` });

      const customer = await client.customers.create({
        name: 'Ayşe',
        lastname: 'Yılmaz',
        email: 'ayse@example.com',
        phone: '5551234567',
        country: 'TR',
      });

      expect(customer.name).toBe('Ayşe');
      expect(received.map((entry) => `${entry.method} ${entry.url}`)).toEqual([
        'POST /v1/token/get-token',
        'POST /v1/customers',
      ]);
      expect(received[0]?.headers.authorization).toBe(`Bearer ${SECRET_KEY}`);
      expect(received[1]?.headers.authorization).toBe('Bearer live-token');
      expect(received[1]?.headers['user-agent']).toMatch(/^tahsilat-node\//);
      expect(received[1]?.body).toContain('name=Ay%C5%9Fe');
    });

    it('maps an error answer received over a real socket', async () => {
      respondAsApi();
      const client = new TahsilatClient(SECRET_KEY, { apiBase: `${baseUrl}/v1` });

      await expect(client.customers.retrieve(404)).rejects.toBeInstanceOf(TahsilatNotFoundError);
    });
  });
});
