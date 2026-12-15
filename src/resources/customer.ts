import { findMetadataValue, MetadataEntry, MetadataInput, metadataToRecord } from '../metadata';
import { ApiResource } from './api-resource';
import {
  DateRangeFilter,
  Id,
  MetadataFilter,
  PaginationParams,
  PaymentLinkInfo,
  SearchMeta,
  SubscriptionLinkInfo,
  TimelineEntry,
} from './common';

export interface CustomerCreateParams {
  name: string;
  lastname: string;
  email: string;
  phone: string;
  /** ISO 3166-1 alpha-2 code, for example `TR`. */
  country: string;
  city?: string;
  /** Required by the API when `city` is given. */
  district?: string;
  address?: string;
  zip_code?: string;
  metadata?: MetadataInput;
}

export type CustomerUpdateParams = CustomerCreateParams;

export interface CustomerSearchParams extends PaginationParams {
  /** Free-text search over the customer's fields. */
  search?: string;
  customer_id?: Id;
  name_lastname?: string;
  email?: string;
  phone?: string;
  customer_date?: DateRangeFilter;
  metadata?: MetadataFilter;
}

export interface CustomerNote {
  note?: string;
  created_at?: string;
  [field: string]: unknown;
}

export interface CustomerData {
  id: number;
  merchant_id?: number;
  name: string;
  lastname: string;
  name_lastname?: string | null;
  phone_code?: string | null;
  phone?: string | null;
  email?: string | null;
  country?: string | null;
  country_flag_url?: string | null;
  city?: string | null;
  district?: string | null;
  address?: string | null;
  zip_code?: string | null;
  created_via_payment?: boolean;
  created_at?: string;
  updated_at?: string;
  formatted_created_at?: string;
  formatted_updated_at?: string;
  ip?: string | null;
  notes?: CustomerNote[] | null;
  metadata?: MetadataEntry[] | null;
  timeline?: TimelineEntry[] | null;
  payment_link?: PaymentLinkInfo | null;
  subscription?: SubscriptionLinkInfo | null;
}

export interface Customer extends CustomerData {}

export class Customer extends ApiResource<CustomerData> {
  getFullName(): string | null {
    if (typeof this.name_lastname === 'string' && this.name_lastname !== '') {
      return this.name_lastname;
    }

    const fullName = [this.name, this.lastname]
      .filter((part) => typeof part === 'string' && part !== '')
      .join(' ');

    return fullName === '' ? null : fullName;
  }

  getFullPhone(): string | null {
    if (typeof this.phone !== 'string' || this.phone === '') {
      return null;
    }

    return [this.phone_code, this.phone]
      .filter((part) => typeof part === 'string' && part !== '')
      .join(' ');
  }

  getMetadataValue(key: string): string | null {
    return findMetadataValue(this.metadata, key);
  }

  getMetadataAsKeyValue(): Record<string, string | null> {
    return metadataToRecord(this.metadata);
  }

  /** The customer record was created by a payment, not through the customers API. */
  wasCreatedViaPayment(): boolean {
    return this.created_via_payment === true;
  }

  getTimeline(): TimelineEntry[] {
    return Array.isArray(this.timeline) ? this.timeline : [];
  }
}

export interface CustomerSearchResult {
  meta: SearchMeta;
  customers: Customer[];
}
