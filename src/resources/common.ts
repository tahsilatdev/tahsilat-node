import { SubscriptionStatusValue } from '../constants';

export type Id = number | string;

export interface TimelineEntry {
  type: string;
  order: number;
  text: string;
  date: string;
  icon?: string | null;
}

export interface SearchMeta {
  total: number;
  limit: number;
  page: number;
  total_page: number;
  start?: number | null;
  sort?: string | null;
  duration?: number | null;
}

export interface PaymentLinkInfo {
  has_payment_link: boolean;
}

export interface SubscriptionLinkInfo {
  has_subscription: boolean;
}

export interface EditLockInfo {
  locked: boolean;
  reason?: string | null;
}

export interface SubscriptionInfo {
  subscription_id: number;
  status: SubscriptionStatusValue;
  status_text?: string | null;
  cycle_number?: number | null;
  next_billing_at?: string | null;
  cancelled_at?: string | null;
  is_initial_payment?: boolean;
}

export interface DateRangeFilter {
  /** `YYYY-MM-DD` */
  start_date?: string;
  /** `YYYY-MM-DD` */
  end_date?: string;
}

export interface MetadataFilter {
  key: string;
  value: string;
}

export interface PaginationParams {
  /** 1-based page number. */
  page?: number;
  /** Zero-based offset, as an alternative to `page`. */
  start?: number;
  /** Page size, 1 to 100. */
  limit?: number;
}
