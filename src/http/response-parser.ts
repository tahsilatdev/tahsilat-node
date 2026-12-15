import { ErrorCode } from '../constants';
import {
  ApiErrorEnvelope,
  TahsilatApiError,
  TahsilatApiErrorDetails,
  TahsilatAuthenticationError,
  TahsilatConflictError,
  TahsilatNotFoundError,
  TahsilatPaymentError,
  TahsilatRateLimitError,
  TahsilatValidationError,
  ValidationErrors,
} from '../errors';
import { HttpResponse } from './http-client';

export interface ApiEnvelope {
  message: string | null;
  data: unknown;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseBody(response: HttpResponse): ApiErrorEnvelope | null {
  if (response.body.trim() === '') {
    return null;
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(response.body);
  } catch (error) {
    throw new TahsilatApiError('The Tahsilat API returned a response that is not valid JSON.', {
      httpStatus: response.status,
    });
  }

  return isRecord(parsed) ? parsed : { data: parsed };
}

function toErrorCode(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string' && /^\d+$/.test(value)) {
    return Number(value);
  }

  return null;
}

function toValidationErrors(value: unknown): ValidationErrors | null {
  if (!isRecord(value)) {
    return null;
  }

  const errors: ValidationErrors = {};

  Object.keys(value).forEach((field) => {
    const messages = value[field];
    errors[field] = Array.isArray(messages) ? messages.map(String) : [String(messages)];
  });

  return Object.keys(errors).length === 0 ? null : errors;
}

function formatMessage(
  envelope: ApiErrorEnvelope | null,
  errors: ValidationErrors | null,
  httpStatus: number,
): string {
  const message =
    envelope !== null && typeof envelope.message === 'string' && envelope.message !== ''
      ? envelope.message
      : `Tahsilat API error (HTTP ${httpStatus})`;

  if (errors === null) {
    return message;
  }

  const fieldMessages = Object.keys(errors).map(
    (field) => `${field}: ${(errors[field] as string[]).join(' ')}`,
  );

  return `${message} (${fieldMessages.join('; ')})`;
}

function readRetryAfter(response: HttpResponse): number | null {
  const header = response.headers['retry-after'];
  const value = Array.isArray(header) ? header[0] : header;

  if (value === undefined || !/^\d+$/.test(value.trim())) {
    return null;
  }

  return Number(value.trim());
}

function buildError(response: HttpResponse, envelope: ApiErrorEnvelope | null): TahsilatApiError {
  const errorCode = envelope === null ? null : toErrorCode(envelope.error_code);
  const errors = envelope === null ? null : toValidationErrors(envelope.errors);
  const message = formatMessage(envelope, errors, response.status);
  const details: TahsilatApiErrorDetails = {
    httpStatus: response.status,
    errorCode,
    errors,
    response: envelope,
  };

  switch (response.status) {
    case 400:
    case 422:
      return new TahsilatValidationError(message, details);
    case 401:
    case 403:
      return new TahsilatAuthenticationError(message, details);
    case 402:
      return new TahsilatPaymentError(message, details);
    case 404:
      return new TahsilatNotFoundError(message, details);
    case 409:
      return new TahsilatConflictError(message, details);
    case 429:
      return new TahsilatRateLimitError(message, details, readRetryAfter(response));
    default:
      return errors !== null || errorCode === ErrorCode.VALIDATION
        ? new TahsilatValidationError(message, details)
        : new TahsilatApiError(message, details);
  }
}

export function isTokenRejected(response: HttpResponse): boolean {
  if (response.status === 401) {
    return true;
  }

  if (response.status !== 403) {
    return false;
  }

  try {
    const envelope = parseBody(response);
    return envelope !== null && toErrorCode(envelope.error_code) === ErrorCode.INVALID_TOKEN;
  } catch (error) {
    return false;
  }
}

function parseErrorBody(response: HttpResponse): ApiErrorEnvelope | null {
  try {
    return parseBody(response);
  } catch (error) {
    return null;
  }
}

export function parseResponse(response: HttpResponse): ApiEnvelope {
  const isHttpSuccess = response.status >= 200 && response.status <= 299;
  const envelope = isHttpSuccess ? parseBody(response) : parseErrorBody(response);

  if (!isHttpSuccess || (envelope !== null && envelope.status === false)) {
    throw buildError(response, envelope);
  }

  if (envelope === null) {
    return { message: null, data: null };
  }

  return {
    message: typeof envelope.message === 'string' ? envelope.message : null,
    data: 'data' in envelope ? envelope.data : envelope,
  };
}
