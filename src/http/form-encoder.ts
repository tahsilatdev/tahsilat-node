import { TahsilatInvalidRequestError } from '../errors';

export type FormParams = object;

function encodeComponent(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (character) => '%' + character.charCodeAt(0).toString(16).toUpperCase(),
  );
}

function scalarToString(name: string, value: string | number | boolean | bigint): string {
  if (typeof value === 'boolean') {
    return value ? '1' : '0';
  }

  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new TahsilatInvalidRequestError(`${name} must be a finite number`);
  }

  return String(value);
}

function appendValue(name: string, value: unknown, pairs: string[]): void {
  if (value === undefined || value === null) {
    return;
  }

  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    pairs.push(encodeComponent(name) + '=' + encodeComponent(scalarToString(name, value)));
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((item, index) => appendValue(`${name}[${index}]`, item, pairs));
    return;
  }

  if (Object.prototype.toString.call(value) === '[object Object]') {
    const record = value as Record<string, unknown>;
    Object.keys(record).forEach((key) => appendValue(`${name}[${key}]`, record[key], pairs));
    return;
  }

  throw new TahsilatInvalidRequestError(`${name} has a value that cannot be sent to the API`);
}

export function encodeForm(params: FormParams | null | undefined): string {
  const pairs: string[] = [];

  if (params) {
    const record = params as Record<string, unknown>;
    Object.keys(record).forEach((key) => appendValue(key, record[key], pairs));
  }

  return pairs.join('&');
}
