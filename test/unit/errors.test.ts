import { beforeEach, describe, expect, it } from 'vitest';

import {
  TahsilatApiError,
  TahsilatAuthenticationError,
  TahsilatClient,
  TahsilatConflictError,
  TahsilatError,
  TahsilatNotFoundError,
  TahsilatPaymentError,
  TahsilatRateLimitError,
  TahsilatValidationError,
} from '../../src';
import { failure, FakeHttpClient, jsonResponse, SECRET_KEY } from '../support/fake-http-client';

const CUSTOMER_ID = 10000000000001;

describe('API errors', () => {
  let http: FakeHttpClient;
  let client: TahsilatClient;

  beforeEach(() => {
    http = new FakeHttpClient();
    client = new TahsilatClient(SECRET_KEY, { httpClient: http, maxNetworkRetries: 0 });
  });

  async function catchError(): Promise<TahsilatApiError> {
    try {
      await client.customers.delete(CUSTOMER_ID);
    } catch (error) {
      return error as TahsilatApiError;
    }
    throw new Error('Expected the request to fail.');
  }

  it.each([
    [400, TahsilatValidationError],
    [422, TahsilatValidationError],
    [402, TahsilatPaymentError],
    [403, TahsilatAuthenticationError],
    [404, TahsilatNotFoundError],
    [409, TahsilatConflictError],
    [429, TahsilatRateLimitError],
    [424, TahsilatApiError],
    [500, TahsilatApiError],
    [503, TahsilatApiError],
  ])('maps HTTP %i to its error class', async (status, errorClass) => {
    http.reply(failure(status, 'Hata', 900));

    const error = await catchError();

    expect(error).toBeInstanceOf(errorClass);
    expect(error).toBeInstanceOf(TahsilatApiError);
    expect(error).toBeInstanceOf(TahsilatError);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe(errorClass.name);
    expect(error.httpStatus).toBe(status);
    expect(error.errorCode).toBe(900);
    expect(error.message).toBe('Hata');
  });

  it('exposes field errors and appends them to the message', async () => {
    http.reply(
      failure(422, 'Doğrulama hataları oluştu.', 901, {
        email: ['E-posta geçersiz.'],
        phone: ['Telefon zorunludur.', 'Telefon geçersiz.'],
        country: 'Ülke geçersiz.',
      }),
    );

    const error = await catchError();

    expect(error).toBeInstanceOf(TahsilatValidationError);
    expect(error.errors).toEqual({
      email: ['E-posta geçersiz.'],
      phone: ['Telefon zorunludur.', 'Telefon geçersiz.'],
      country: ['Ülke geçersiz.'],
    });
    expect(error.message).toBe(
      'Doğrulama hataları oluştu. (email: E-posta geçersiz.; ' +
        'phone: Telefon zorunludur. Telefon geçersiz.; country: Ülke geçersiz.)',
    );
    expect(error.response?.error_code).toBe(901);
  });

  it('treats a 200 answer with status false as an error', async () => {
    http.reply(failure(200, 'İşlem başarısız', 2000));

    const error = await catchError();

    expect(error).toBeInstanceOf(TahsilatApiError);
    expect(error).not.toBeInstanceOf(TahsilatValidationError);
    expect(error.httpStatus).toBe(200);
    expect(error.errorCode).toBe(2000);
  });

  it('treats a 200 answer with error code 901 as a validation error', async () => {
    http.reply(failure(200, 'Doğrulama hataları oluştu.', '901'));

    expect(await catchError()).toBeInstanceOf(TahsilatValidationError);
  });

  it('reads Retry-After on a rate limit answer', async () => {
    http.reply(
      jsonResponse(
        429,
        { status: false, message: 'İstek limiti aşıldı.', error_code: 100 },
        { 'retry-after': '17' },
      ),
    );

    const error = (await catchError()) as TahsilatRateLimitError;

    expect(error.retryAfter).toBe(17);
  });

  it.each([[undefined], ['soon'], [['3', '9']]])(
    'handles the Retry-After header %j',
    async (header) => {
      http.reply(jsonResponse(429, { status: false, message: 'Limit' }, { 'retry-after': header }));

      const error = (await catchError()) as TahsilatRateLimitError;

      expect(error.retryAfter).toBe(Array.isArray(header) ? 3 : null);
    },
  );

  it('falls back to a generic message when the body carries none', async () => {
    http.reply(jsonResponse(500, { status: false }));

    const error = await catchError();

    expect(error.message).toBe('Tahsilat API error (HTTP 500)');
    expect(error.errorCode).toBeNull();
    expect(error.errors).toBeNull();
  });

  it('reports an empty error body', async () => {
    http.reply({ status: 502, headers: {}, body: '' });

    const error = await catchError();

    expect(error.httpStatus).toBe(502);
    expect(error.response).toBeNull();
  });

  it('reports a body that is not JSON without leaking it into the message', async () => {
    http.reply({ status: 502, headers: {}, body: '<html>secret upstream page</html>' });

    const error = await catchError();

    expect(error).toBeInstanceOf(TahsilatApiError);
    expect(error.httpStatus).toBe(502);
    expect(error.message).not.toContain('secret upstream page');
  });

  it('does not treat a non-JSON 403 as a rejected token', async () => {
    http.reply({ status: 403, headers: {}, body: 'Forbidden' });

    await expect(client.customers.retrieve(CUSTOMER_ID)).rejects.toBeInstanceOf(TahsilatApiError);
    expect(http.tokenRequests).toHaveLength(1);
  });

  it('ignores a non-numeric error code', async () => {
    http.reply(failure(400, 'Hata', 'E_UNKNOWN'));

    expect((await catchError()).errorCode).toBeNull();
  });

  it('accepts a successful answer with an empty body', async () => {
    http.reply({ status: 204, headers: {}, body: '' });

    await expect(client.customers.delete(CUSTOMER_ID)).resolves.toBeUndefined();
  });

  it('returns the whole body when a successful answer has no envelope', async () => {
    http.reply(jsonResponse(200, { id: 3, name: 'Ayşe' }), jsonResponse(200, [{ id: 1 }]));

    expect((await client.customers.retrieve(CUSTOMER_ID)).id).toBe(3);
    expect(await client.commissions.search()).toHaveLength(1);
  });

  it.each([
    [403, TahsilatAuthenticationError],
    [429, TahsilatRateLimitError],
    [502, TahsilatApiError],
  ])('maps an HTTP %i answer that is not JSON by its status', async (status, errorClass) => {
    http.reply({ status, headers: { 'retry-after': '7' }, body: '<html>Bad gateway</html>' });

    const error = await catchError();

    expect(error).toBeInstanceOf(errorClass);
    expect(error.httpStatus).toBe(status);
    expect(error.response).toBeNull();
    expect(error.message).not.toContain('<html>');
  });

  it.each(['customers', 'products'] as const)(
    'fails with a TahsilatError when a %s search answers without data',
    async (service) => {
      http.reply(jsonResponse(200, { status: true, message: 'OK', data: null }));

      await expect(client[service].search()).rejects.toBeInstanceOf(TahsilatError);
    },
  );
});
