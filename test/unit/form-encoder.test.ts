import { describe, expect, it } from 'vitest';

import { TahsilatInvalidRequestError } from '../../src';
import { encodeForm } from '../../src/http/form-encoder';

describe('encodeForm', () => {
  it('returns an empty string for missing or empty params', () => {
    expect(encodeForm(undefined)).toBe('');
    expect(encodeForm(null)).toBe('');
    expect(encodeForm({})).toBe('');
  });

  it('encodes scalars and skips null and undefined', () => {
    expect(encodeForm({ a: 'x', b: 12, c: undefined, d: null, e: 0, f: '' })).toBe(
      'a=x&b=12&e=0&f=',
    );
  });

  it('encodes booleans as 1 and 0', () => {
    expect(encodeForm({ pre_auth: true, white_label: false })).toBe('pre_auth=1&white_label=0');
  });

  it('encodes arrays and nested objects with bracket notation', () => {
    const encoded = encodeForm({
      product_ids: [11, 22],
      customer_date: { start_date: '2026-01-01', end_date: '2026-01-31' },
      metadata: [{ key: 'order_id', value: '42' }],
    });

    expect(decodeURIComponent(encoded)).toBe(
      'product_ids[0]=11&product_ids[1]=22' +
        '&customer_date[start_date]=2026-01-01&customer_date[end_date]=2026-01-31' +
        '&metadata[0][key]=order_id&metadata[0][value]=42',
    );
  });

  it('percent-encodes reserved and non-ASCII characters', () => {
    expect(encodeForm({ name: "Çağrı & Co. (A*B)!'" })).toBe(
      'name=%C3%87a%C4%9Fr%C4%B1%20%26%20Co.%20%28A%2AB%29%21%27',
    );
  });

  it('keeps large integers exact', () => {
    expect(encodeForm({ transaction_id: 12345678912345 })).toBe('transaction_id=12345678912345');
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY])('rejects the number %s', (value) => {
    expect(() => encodeForm({ amount: value })).toThrow(TahsilatInvalidRequestError);
  });

  it.each([
    ['a function', () => 1],
    ['a Date', new Date()],
    ['a symbol', Symbol('x')],
  ])('rejects %s', (_label, value) => {
    expect(() => encodeForm({ field: value })).toThrow(TahsilatInvalidRequestError);
  });
});
