import { createHmac } from 'crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  TahsilatInvalidRequestError,
  TahsilatSignatureVerificationError,
  Webhook,
  WebhookEvent,
} from '../../src';

const SECRET = 'whsec_test_secret';
const NOW_SECONDS = 1797242400;
const PAYLOAD = JSON.stringify({
  transaction_id: 12345678912345,
  amount: 10050,
  payment_status: 1,
  transaction_status: 2,
  transaction_message: 'Ödeme başarılı',
  metadata: [{ key: 'order_id', value: 'A-42' }],
});

function sign(payload: string, secret = SECRET, timestamp = NOW_SECONDS): string {
  const signature = createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');

  return `t=${timestamp},v1=${signature}`;
}

describe('Webhook.constructEvent', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW_SECONDS * 1000 });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns the event for a valid signature', () => {
    const event = Webhook.constructEvent(PAYLOAD, sign(PAYLOAD), SECRET);

    expect(event).toBeInstanceOf(WebhookEvent);
    expect(event.transaction_id).toBe(12345678912345);
    expect(event.isSuccess()).toBe(true);
    expect(event.getMetadataValue('order_id')).toBe('A-42');
  });

  it('matches the signature the API computes', () => {
    const header = sign(PAYLOAD);

    expect(Webhook.generateTestHeader(PAYLOAD, SECRET, NOW_SECONDS)).toBe(header);
    expect(Webhook.generateTestHeader(PAYLOAD, SECRET)).toBe(header);
  });

  it('accepts the raw body as a Buffer or a Uint8Array', () => {
    const buffer = Buffer.from(PAYLOAD, 'utf8');
    const bytes = new Uint8Array(buffer);

    expect(Webhook.constructEvent(buffer, sign(PAYLOAD), SECRET).amount).toBe(10050);
    expect(Webhook.constructEvent(bytes, sign(PAYLOAD), SECRET).amount).toBe(10050);
  });

  it('verifies the bytes of a non-ASCII payload', () => {
    const payload = JSON.stringify({ transaction_id: 1, transaction_message: 'İşlem başarılı ✓' });

    expect(
      Webhook.constructEvent(Buffer.from(payload, 'utf8'), sign(payload), SECRET)
        .transaction_message,
    ).toBe('İşlem başarılı ✓');
  });

  it('accepts a header given as a list and tolerates spaces', () => {
    const [timestampPart, signaturePart] = sign(PAYLOAD).split(',');

    expect(
      Webhook.constructEvent(PAYLOAD, [` ${timestampPart} , ${signaturePart} `], SECRET).amount,
    ).toBe(10050);
  });

  it('accepts any one of several v1 signatures', () => {
    const header = sign(PAYLOAD, 'whsec_old_secret') + ',' + sign(PAYLOAD).split(',')[1];

    expect(Webhook.constructEvent(PAYLOAD, header, SECRET).amount).toBe(10050);
  });

  it.each([
    ['a tampered payload', PAYLOAD.replace('10050', '99999'), sign(PAYLOAD), SECRET],
    ['a wrong secret', PAYLOAD, sign(PAYLOAD), 'whsec_other'],
    ['a signature of another length', PAYLOAD, `t=${NOW_SECONDS},v1=abc`, SECRET],
    [
      'a signature for another timestamp',
      PAYLOAD,
      sign(PAYLOAD).replace(`t=${NOW_SECONDS}`, `t=${NOW_SECONDS - 1}`),
      SECRET,
    ],
  ])('rejects %s', (_label, payload, header, secret) => {
    expect(() => Webhook.constructEvent(payload, header, secret)).toThrow(
      new TahsilatSignatureVerificationError('Invalid webhook signature.'),
    );
  });

  it.each([
    ['a missing header', undefined],
    ['an empty header', ''],
    ['an empty header list', []],
  ])('rejects %s', (_label, header) => {
    expect(() => Webhook.constructEvent(PAYLOAD, header, SECRET)).toThrow(
      /No X-Tahsilat-Signature/,
    );
  });

  it.each([
    'v1=abc',
    `t=${NOW_SECONDS}`,
    't=abc,v1=abc',
    `t=${NOW_SECONDS},v0=abc`,
    `t=${NOW_SECONDS},v1=`,
    'garbage',
  ])('rejects the malformed header %s', (header) => {
    expect(() => Webhook.constructEvent(PAYLOAD, header, SECRET)).toThrow(/Unable to parse/);
  });

  it('rejects a missing secret and an empty payload', () => {
    expect(() => Webhook.constructEvent(PAYLOAD, sign(PAYLOAD), '')).toThrow(/secret is required/);
    expect(() => Webhook.constructEvent('', sign(''), SECRET)).toThrow(/payload is empty/);
  });

  it.each([Number.NaN, -1, '300', null])('rejects the tolerance %s', (tolerance) => {
    expect(() =>
      Webhook.constructEvent(PAYLOAD, sign(PAYLOAD), SECRET, tolerance as never),
    ).toThrow(TahsilatInvalidRequestError);
  });

  it('rejects a payload that was already parsed', () => {
    expect(() =>
      Webhook.constructEvent(JSON.parse(PAYLOAD) as never, sign(PAYLOAD), SECRET),
    ).toThrow(/raw request body/);
  });

  it('enforces the timestamp tolerance in both directions', () => {
    const old = sign(PAYLOAD, SECRET, NOW_SECONDS - 301);
    const future = sign(PAYLOAD, SECRET, NOW_SECONDS + 301);
    const edge = sign(PAYLOAD, SECRET, NOW_SECONDS - 300);

    expect(() => Webhook.constructEvent(PAYLOAD, old, SECRET)).toThrow(/outside the tolerance/);
    expect(() => Webhook.constructEvent(PAYLOAD, future, SECRET)).toThrow(/outside the tolerance/);
    expect(Webhook.constructEvent(PAYLOAD, edge, SECRET).amount).toBe(10050);
    expect(Webhook.constructEvent(PAYLOAD, old, SECRET, 600).amount).toBe(10050);
  });

  it.each([
    ['text that is not JSON', 'not json', /not valid JSON/],
    ['a JSON list', '[1,2]', /must be a JSON object/],
    ['a JSON scalar', '42', /must be a JSON object/],
  ])('rejects a correctly signed payload that is %s', (_label, payload, message) => {
    expect(() => Webhook.constructEvent(payload, sign(payload), SECRET)).toThrow(message);
  });

  it('always throws TahsilatSignatureVerificationError', () => {
    expect(() => Webhook.constructEvent(PAYLOAD, 'garbage', SECRET)).toThrow(
      TahsilatSignatureVerificationError,
    );
  });
});

describe('Webhook.parseSignatureHeader', () => {
  it('extracts the timestamp and every v1 signature', () => {
    expect(Webhook.parseSignatureHeader('t=123,v1=aa,v1=bb,v2=cc')).toEqual({
      timestamp: 123,
      signatures: ['aa', 'bb'],
    });
  });

  it('returns an empty result for unusable input', () => {
    expect(Webhook.parseSignatureHeader(undefined as never)).toEqual({
      timestamp: null,
      signatures: [],
    });
  });

  it('exposes the header name and default tolerance', () => {
    expect(Webhook.SIGNATURE_HEADER).toBe('X-Tahsilat-Signature');
    expect(Webhook.DEFAULT_TOLERANCE_SECONDS).toBe(300);
  });
});
