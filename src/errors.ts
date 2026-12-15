export type ValidationErrors = Record<string, string[]>;

export interface ApiErrorEnvelope {
  status?: boolean;
  message?: string | null;
  errors?: unknown;
  error_code?: number | string | null;
  data?: unknown;
}

export interface TahsilatApiErrorDetails {
  httpStatus: number;
  errorCode?: number | null;
  errors?: ValidationErrors | null;
  response?: ApiErrorEnvelope | null;
}

export interface TahsilatConnectionErrorDetails {
  isTimeout?: boolean;
  isRequestSent?: boolean;
  cause?: unknown;
}

/** Base class of every error thrown by the SDK. */
export class TahsilatError extends Error {
  constructor(message: string) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = new.target.name;
    if (typeof Error.captureStackTrace === 'function') {
      Error.captureStackTrace(this, new.target);
    }
  }
}

/** The API answered with an error. */
export class TahsilatApiError extends TahsilatError {
  readonly httpStatus: number;
  readonly errorCode: number | null;
  readonly errors: ValidationErrors | null;
  readonly response: ApiErrorEnvelope | null;

  constructor(message: string, details: TahsilatApiErrorDetails) {
    super(message);
    this.httpStatus = details.httpStatus;
    this.errorCode = details.errorCode === undefined ? null : details.errorCode;
    this.errors = details.errors === undefined ? null : details.errors;
    this.response = details.response === undefined ? null : details.response;
  }
}

/** HTTP 400 / 422, or any answer that carries field errors. */
export class TahsilatValidationError extends TahsilatApiError {}

/** HTTP 401 / 403, or a secret key the SDK refuses to use. */
export class TahsilatAuthenticationError extends TahsilatApiError {}

/** HTTP 402: the parameters were valid but the request failed. */
export class TahsilatPaymentError extends TahsilatApiError {}

/** HTTP 404. */
export class TahsilatNotFoundError extends TahsilatApiError {}

/** HTTP 409. */
export class TahsilatConflictError extends TahsilatApiError {}

/** HTTP 429. */
export class TahsilatRateLimitError extends TahsilatApiError {
  readonly retryAfter: number | null;

  constructor(message: string, details: TahsilatApiErrorDetails, retryAfter: number | null) {
    super(message, details);
    this.retryAfter = retryAfter;
  }
}

/** The API could not be reached, or the connection broke before a full answer arrived. */
export class TahsilatConnectionError extends TahsilatError {
  readonly isTimeout: boolean;
  readonly isRequestSent: boolean;
  readonly cause?: unknown;

  constructor(message: string, details: TahsilatConnectionErrorDetails = {}) {
    super(message);
    this.isTimeout = details.isTimeout === true;
    this.isRequestSent = details.isRequestSent !== false;
    this.cause = details.cause;
  }
}

/** An argument was rejected before any request was sent. */
export class TahsilatInvalidRequestError extends TahsilatError {}

/** A webhook payload failed signature verification. */
export class TahsilatSignatureVerificationError extends TahsilatError {}
