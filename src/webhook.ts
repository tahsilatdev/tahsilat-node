import { createHmac, timingSafeEqual } from 'crypto';

import { TahsilatInvalidRequestError, TahsilatSignatureVerificationError } from './errors';
import { WebhookEvent, WebhookEventData } from './resources/transaction';

export const SIGNATURE_HEADER = 'X-Tahsilat-Signature';
export const DEFAULT_TOLERANCE_SECONDS = 300;

const TIMESTAMP_KEY = 't';
const SIGNATURE_KEY = 'v1';
const MILLISECONDS_PER_SECOND = 1000;

export interface ParsedSignatureHeader {
  timestamp: number | null;
  signatures: string[];
}

function computeSignature(timestamp: number, payload: Buffer, secret: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.`, 'utf8').update(payload).digest('hex');
}

function isEqualSignature(expected: string, candidate: string): boolean {
  const expectedBuffer = Buffer.from(expected, 'utf8');
  const candidateBuffer = Buffer.from(candidate, 'utf8');

  return (
    expectedBuffer.length === candidateBuffer.length &&
    timingSafeEqual(expectedBuffer, candidateBuffer)
  );
}

function toBuffer(payload: string | Buffer | Uint8Array): Buffer {
  if (typeof payload === 'string') {
    return Buffer.from(payload, 'utf8');
  }

  if (Buffer.isBuffer(payload)) {
    return payload;
  }

  if (payload instanceof Uint8Array) {
    return Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength);
  }

  throw new TahsilatSignatureVerificationError(
    'The webhook payload must be the raw request body as a string or a Buffer. ' +
      'A parsed JSON object cannot be verified.',
  );
}

/** Splits an `X-Tahsilat-Signature` header (`t=timestamp,v1=signature`) into its parts. */
export function parseSignatureHeader(header: string): ParsedSignatureHeader {
  const parsed: ParsedSignatureHeader = { timestamp: null, signatures: [] };

  if (typeof header !== 'string') {
    return parsed;
  }

  header.split(',').forEach((part) => {
    const separatorIndex = part.indexOf('=');

    if (separatorIndex === -1) {
      return;
    }

    const key = part.slice(0, separatorIndex).trim();
    const value = part.slice(separatorIndex + 1).trim();

    if (key === TIMESTAMP_KEY && /^\d+$/.test(value)) {
      parsed.timestamp = Number(value);
    } else if (key === SIGNATURE_KEY && value !== '') {
      parsed.signatures.push(value);
    }
  });

  return parsed;
}

/**
 * Verifies the signature of a webhook request and returns its event.
 *
 * @param payload Raw request body, exactly as received.
 * @param signatureHeader Value of the `X-Tahsilat-Signature` header.
 * @param secret Webhook secret of the endpoint.
 * @param toleranceSeconds Maximum accepted age of the request. Default 300.
 * @throws TahsilatSignatureVerificationError
 */
export function constructEvent(
  payload: string | Buffer | Uint8Array,
  signatureHeader: string | string[] | undefined,
  secret: string,
  toleranceSeconds: number = DEFAULT_TOLERANCE_SECONDS,
): WebhookEvent {
  if (typeof secret !== 'string' || secret === '') {
    throw new TahsilatSignatureVerificationError('The webhook secret is required.');
  }

  const header = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;

  if (typeof header !== 'string' || header === '') {
    throw new TahsilatSignatureVerificationError(`No ${SIGNATURE_HEADER} header found.`);
  }

  const body = toBuffer(payload);

  if (typeof toleranceSeconds !== 'number' || !(toleranceSeconds >= 0)) {
    throw new TahsilatInvalidRequestError('toleranceSeconds must be a non-negative number.');
  }

  if (body.length === 0) {
    throw new TahsilatSignatureVerificationError('The webhook payload is empty.');
  }

  const { timestamp, signatures } = parseSignatureHeader(header);

  if (timestamp === null || signatures.length === 0) {
    throw new TahsilatSignatureVerificationError(
      `Unable to parse the ${SIGNATURE_HEADER} header. Expected format: t=timestamp,v1=signature`,
    );
  }

  const expectedSignature = computeSignature(timestamp, body, secret);
  const isSignatureValid = signatures.some((signature) =>
    isEqualSignature(expectedSignature, signature),
  );

  if (!isSignatureValid) {
    throw new TahsilatSignatureVerificationError('Invalid webhook signature.');
  }

  const ageSeconds = Math.abs(Math.floor(Date.now() / MILLISECONDS_PER_SECOND) - timestamp);

  if (ageSeconds > toleranceSeconds) {
    throw new TahsilatSignatureVerificationError(
      `The webhook timestamp is outside the tolerance of ${toleranceSeconds} seconds.`,
    );
  }

  let data: unknown;

  try {
    data = JSON.parse(body.toString('utf8'));
  } catch (error) {
    throw new TahsilatSignatureVerificationError('The webhook payload is not valid JSON.');
  }

  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new TahsilatSignatureVerificationError('The webhook payload must be a JSON object.');
  }

  return new WebhookEvent(data as WebhookEventData);
}

/** Builds a valid signature header for a payload, for use in tests of a webhook handler. */
export function generateTestHeader(
  payload: string | Buffer | Uint8Array,
  secret: string,
  timestamp: number = Math.floor(Date.now() / MILLISECONDS_PER_SECOND),
): string {
  const signature = computeSignature(timestamp, toBuffer(payload), secret);

  return `${TIMESTAMP_KEY}=${timestamp},${SIGNATURE_KEY}=${signature}`;
}

export const Webhook = {
  SIGNATURE_HEADER,
  DEFAULT_TOLERANCE_SECONDS,
  constructEvent,
  parseSignatureHeader,
  generateTestHeader,
};
