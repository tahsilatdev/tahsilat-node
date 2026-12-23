import { MetadataInput } from '../metadata';
import { ApiResource } from './api-resource';
import { Id } from './common';

export interface PaymentProductParams {
  product_name: string;
  /** Unit price in minor units (kuruş). */
  price: number;
  description?: string;
}

export interface PaymentCreateParams {
  /** Amount in minor units (kuruş): 10050 is 100,50. */
  amount: number;
  /** ISO 4217 code. Defaults to `TRY`. */
  currency?: string;
  /** HTTPS address the customer returns to after paying. */
  redirect_url?: string;
  customer_id?: Id;
  /** Inline products. Ignored by the API when `product_ids` is given. */
  products?: PaymentProductParams[];
  /** Ids of previously created products. */
  product_ids?: Id[];
  metadata?: MetadataInput;
  description?: string;
  /** Authorize only; capture or release later with `transactions.resolvePreAuth`. */
  pre_auth?: boolean;
  /** POS credential to charge a subscription with. */
  subscription_credential_id?: Id;
  /** Subscription payments: date of the first automatic charge, `YYYY-MM-DD`. */
  first_charge_date?: string;
  /** Subscription payments: amount of the first payment in minor units (kuruş). Not with `prorate_first_payment`. */
  first_payment_amount?: number;
  /** Subscription payments: charge only the days left until the first automatic charge. */
  prorate_first_payment?: boolean;
}

export interface PaymentData {
  transaction_id: number;
  payment_page_url: string;
  expires_at: string;
}

export interface Payment extends PaymentData {}

export class Payment extends ApiResource<PaymentData> {}
