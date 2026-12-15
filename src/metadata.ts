import { TahsilatInvalidRequestError } from './errors';

export interface MetadataEntry {
  key: string;
  value: string | null;
  merchant_id?: string | number | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface MetadataPair {
  key: string;
  value: string | number | boolean;
}

export type MetadataInput = Record<string, string | number | boolean> | MetadataPair[];

export const MAX_METADATA_ENTRIES = 25;

export function normalizeMetadata(metadata: MetadataInput): Array<{ key: string; value: string }> {
  if (typeof metadata !== 'object' || metadata === null) {
    throw new TahsilatInvalidRequestError(
      'metadata must be an object or an array of { key, value } pairs.',
    );
  }

  const pairs: MetadataPair[] = Array.isArray(metadata)
    ? metadata
    : Object.keys(metadata).map((key) => ({ key, value: metadata[key] as MetadataPair['value'] }));

  if (pairs.length > MAX_METADATA_ENTRIES) {
    throw new TahsilatInvalidRequestError(
      `metadata accepts at most ${MAX_METADATA_ENTRIES} entries, ${pairs.length} given`,
    );
  }

  return pairs.map((pair) => ({ key: String(pair.key), value: String(pair.value) }));
}

export function findMetadataValue(
  entries: MetadataEntry[] | null | undefined,
  key: string,
): string | null {
  if (!Array.isArray(entries)) {
    return null;
  }

  for (const entry of entries) {
    if (entry && entry.key === key) {
      return entry.value === undefined ? null : entry.value;
    }
  }

  return null;
}

export function metadataToRecord(
  entries: MetadataEntry[] | null | undefined,
): Record<string, string | null> {
  const record: Record<string, string | null> = {};

  if (!Array.isArray(entries)) {
    return record;
  }

  for (const entry of entries) {
    if (entry && typeof entry.key === 'string') {
      record[entry.key] = entry.value === undefined ? null : entry.value;
    }
  }

  return record;
}
