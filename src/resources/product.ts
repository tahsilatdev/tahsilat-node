import { BillingIntervalValue } from '../constants';
import { findMetadataValue, MetadataEntry, MetadataInput, metadataToRecord } from '../metadata';
import { ApiResource } from './api-resource';
import {
  DateRangeFilter,
  EditLockInfo,
  Id,
  MetadataFilter,
  PaginationParams,
  PaymentLinkInfo,
  SearchMeta,
  SubscriptionLinkInfo,
  TimelineEntry,
} from './common';

const MINOR_UNITS_PER_MAJOR = 100;

export interface ProductCreateParams {
  product_name: string;
  /** Price in minor units (kuruş). */
  price: number;
  description?: string;
  /** See `products.listCategories()`. Omitted: the default on create, unchanged on update. */
  category_id?: number;
  metadata?: MetadataInput;
  /** Marks the product as a subscription plan. */
  is_recurring?: boolean;
  /** Required when `is_recurring` is true. See `BillingInterval`. */
  billing_interval?: BillingIntervalValue;
  /** Required when `is_recurring` is true: charge every N intervals, 1 to 366. */
  interval_count?: number;
  /** Day of the month to charge on, 1 to 28. Monthly plans only (`interval_count` 1). */
  billing_day?: number;
}

export type ProductUpdateParams = ProductCreateParams;

export type PriceOperator = '=' | '>' | '<' | '>=' | '<=';

export interface PriceFilter {
  /** Price in minor units (kuruş). */
  price: number;
  operator: PriceOperator;
}

export interface ProductSearchParams extends PaginationParams {
  product_id?: Id;
  product_name?: string;
  financial?: PriceFilter;
  product_date?: DateRangeFilter;
  metadata?: MetadataFilter;
}

export interface ProductData {
  id: number;
  merchant_id?: number;
  product_name: string;
  category_id?: number;
  category_name?: string;
  /** Price in minor units (kuruş). */
  price: number;
  currency_code?: string;
  currency_id?: number | null;
  quantity?: number;
  description?: string | null;
  product_image?: string | null;
  product_image_url?: string | null;
  created_at?: string;
  updated_at?: string;
  formatted_price?: string;
  formatted_created_at?: string;
  system_id?: number;
  metadata?: MetadataEntry[] | null;
  timeline?: TimelineEntry[] | null;
  is_recurring?: boolean;
  billing_interval?: BillingIntervalValue | null;
  interval_count?: number | null;
  billing_day?: number | null;
  recurring_text?: string | null;
  payment_link?: PaymentLinkInfo | null;
  edit_lock?: EditLockInfo | null;
  subscription?: SubscriptionLinkInfo | null;
}

export interface Product extends ProductData {}

export class Product extends ApiResource<ProductData> {
  /** Price in major units: 10050 becomes 100.5. */
  getPriceDecimal(): number {
    return (typeof this.price === 'number' ? this.price : 0) / MINOR_UNITS_PER_MAJOR;
  }

  getMetadataValue(key: string): string | null {
    return findMetadataValue(this.metadata, key);
  }

  getMetadataAsKeyValue(): Record<string, string | null> {
    return metadataToRecord(this.metadata);
  }

  getTimeline(): TimelineEntry[] {
    return Array.isArray(this.timeline) ? this.timeline : [];
  }

  isRecurring(): boolean {
    return this.is_recurring === true;
  }

  getRecurringText(): string | null {
    return typeof this.recurring_text === 'string' ? this.recurring_text : null;
  }
}

export interface ProductCategory {
  id: number;
  name: string;
  description: string;
  is_default: boolean;
}

export interface ProductCategoryGroup {
  id: number;
  name: string;
  categories: ProductCategory[];
}

export interface ProductSearchResult {
  meta: SearchMeta;
  products: Product[];
}
