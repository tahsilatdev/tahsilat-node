import { TahsilatError, TahsilatInvalidRequestError } from '../errors';
import { ApiRequester } from '../http/api-requester';
import { isRecord } from '../http/response-parser';
import { MetadataInput, normalizeMetadata } from '../metadata';
import { Id } from '../resources/common';

const ID_PATTERN = /^[0-9]{1,20}$/;

export abstract class Service {
  constructor(protected readonly requester: ApiRequester) {}
}

export function toPathId(name: string, id: Id): string {
  const value = typeof id === 'number' && Number.isSafeInteger(id) ? String(id) : id;

  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    throw new TahsilatInvalidRequestError(`${name} must be a numeric id.`);
  }

  return value;
}

export function assertParams(name: string, params: unknown): void {
  if (typeof params !== 'object' || params === null || Array.isArray(params)) {
    throw new TahsilatInvalidRequestError(`${name} must be an object.`);
  }
}

export function withNormalizedMetadata<T extends { metadata?: MetadataInput }>(
  params: T,
): Record<string, unknown> {
  const body: Record<string, unknown> = Object.assign({}, params);

  if (params.metadata !== undefined && params.metadata !== null) {
    body.metadata = normalizeMetadata(params.metadata);
  }

  return body;
}

export function toRecord<T extends object>(data: unknown): T {
  if (!isRecord(data)) {
    throw new TahsilatError('The Tahsilat API returned a response without the expected data.');
  }

  return data as T;
}
