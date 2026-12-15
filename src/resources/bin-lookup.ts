import { ApiResource } from './api-resource';

export interface BinLookupParams {
  /** First 8 digits of the card. */
  bin_number: number | string;
}

export interface BinLookupData {
  bank_code?: number | null;
  bank_name?: string | null;
  bank_image?: string | null;
  bin_number?: number | null;
  card_brand?: string | null;
  card_brand_image_url?: string | null;
  card_type?: string | null;
  card_family_logo_path?: string | null;
}

export interface BinLookup extends BinLookupData {}

export class BinLookup extends ApiResource<BinLookupData> {}
