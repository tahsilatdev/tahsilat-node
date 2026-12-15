import {
  PaymentMethod,
  PaymentMethodValue,
  PaymentStatus,
  PaymentStatusValue,
  SubscriptionStatus,
  TransactionStatus,
  TransactionStatusValue,
} from '../constants';
import { findMetadataValue, MetadataEntry, metadataToRecord } from '../metadata';
import { ApiResource } from './api-resource';
import { Id, SubscriptionInfo } from './common';

const MINOR_UNITS_PER_MAJOR = 100;
const UNKNOWN_TEXT_TR = 'Bilinmiyor';

const PAYMENT_STATUS_TEXT_TR: Record<number, string> = {
  [PaymentStatus.SUCCESS]: 'Başarılı',
  [PaymentStatus.FAILED]: 'Başarısız',
  [PaymentStatus.INCOMPLETE]: 'Tamamlanmadı',
};

const TRANSACTION_STATUS_TEXT_TR: Record<number, string> = {
  [TransactionStatus.PENDING]: 'Beklemede',
  [TransactionStatus.COMPLETED]: 'Tamamlandı',
  [TransactionStatus.PRE_AUTHORIZED]: 'Ön Provizyon',
  [TransactionStatus.CANCELLED]: 'İptal',
  [TransactionStatus.REFUNDED]: 'İade',
  [TransactionStatus.PARTIAL_REFUNDED]: 'Kısmi İade',
  [TransactionStatus.CHARGEBACK]: 'İtiraz',
  [TransactionStatus.PARTIAL_CHARGEBACK]: 'Kısmi İtiraz',
  [TransactionStatus.FRAUD]: 'Şüpheli',
  [TransactionStatus.TIMEOUT]: 'Zaman Aşımı',
};

const SUBSCRIPTION_STATUS_TEXT_TR: Record<number, string> = {
  [SubscriptionStatus.ACTIVE]: 'Aktif',
  [SubscriptionStatus.PAST_DUE]: 'Ödeme Bekliyor',
  [SubscriptionStatus.CANCELLED]: 'İptal Edildi',
  [SubscriptionStatus.COMPLETED]: 'Tamamlandı',
  [SubscriptionStatus.PENDING]: 'İlk Ödeme Bekleniyor',
};

export interface TransactionCustomer {
  customer_id: number;
  name?: string | null;
  lastname?: string | null;
  email?: string | null;
  phone_code?: string | null;
  phone?: string | null;
  country?: string | null;
  city?: string | null;
  district?: string | null;
  address?: string | null;
  zip_code?: string | null;
  metadata?: MetadataEntry[] | null;
}

export interface TransactionStateData {
  transaction_id: number;
  /** Amount in minor units (kuruş). */
  amount: number;
  currency_code: string;
  installment_count: number;
  payment_status: PaymentStatusValue;
  payment_status_text: string;
  transaction_status: TransactionStatusValue;
  transaction_status_text: string;
  transaction_message: string | null;
  transaction_code: string | null;
  payment_method: PaymentMethodValue;
  payment_method_text: string;
  pre_auth: boolean;
  created_at: string;
  start_at: string | null;
  end_at: string | null;
  metadata: MetadataEntry[] | null;
  formatted_amount?: string;
  subscription?: SubscriptionInfo | null;
}

export interface TransactionResultData extends TransactionStateData {
  /** Amount charged to the card in minor units, when it differs from `amount`. */
  charged_amount?: number | null;
  formatted_charged_amount?: string | null;
  customer?: TransactionCustomer | null;
}

export type WebhookEventData = TransactionStateData;

export interface RefundCreateParams {
  transaction_id: Id;
  /** Amount to refund in minor units. Omit to refund the full amount. */
  amount?: number;
  description: string;
}

export interface PreAuthResolveParams {
  transaction_id: Id;
  /** `true` captures the authorized amount, `false` releases it. */
  status: boolean;
}

export interface TransactionState extends TransactionStateData {}

export class TransactionState extends ApiResource<TransactionStateData> {
  /** The payment succeeded: it is completed or pre-authorized. */
  isSuccess(): boolean {
    return (
      this.payment_status === PaymentStatus.SUCCESS &&
      (this.transaction_status === TransactionStatus.COMPLETED ||
        this.transaction_status === TransactionStatus.PRE_AUTHORIZED)
    );
  }

  /** The payment was declined; the card was not charged. */
  isFailed(): boolean {
    return this.payment_status === PaymentStatus.FAILED;
  }

  isIncomplete(): boolean {
    return this.payment_status === PaymentStatus.INCOMPLETE;
  }

  isPending(): boolean {
    return this.transaction_status === TransactionStatus.PENDING;
  }

  isCompleted(): boolean {
    return this.transaction_status === TransactionStatus.COMPLETED;
  }

  isPreAuthorized(): boolean {
    return this.transaction_status === TransactionStatus.PRE_AUTHORIZED;
  }

  isCancelled(): boolean {
    return this.transaction_status === TransactionStatus.CANCELLED;
  }

  isRefunded(): boolean {
    return this.transaction_status === TransactionStatus.REFUNDED;
  }

  isPartialRefunded(): boolean {
    return this.transaction_status === TransactionStatus.PARTIAL_REFUNDED;
  }

  hasRefund(): boolean {
    return this.isRefunded() || this.isPartialRefunded();
  }

  isChargeback(): boolean {
    return this.transaction_status === TransactionStatus.CHARGEBACK;
  }

  isPartialChargeback(): boolean {
    return this.transaction_status === TransactionStatus.PARTIAL_CHARGEBACK;
  }

  hasChargeback(): boolean {
    return this.isChargeback() || this.isPartialChargeback();
  }

  isFraud(): boolean {
    return this.transaction_status === TransactionStatus.FRAUD;
  }

  isTimeout(): boolean {
    return this.transaction_status === TransactionStatus.TIMEOUT;
  }

  is3D(): boolean {
    return this.payment_method === PaymentMethod.THREE_D;
  }

  is2D(): boolean {
    return this.payment_method === PaymentMethod.TWO_D;
  }

  isPreAuth(): boolean {
    return this.pre_auth === true;
  }

  /** Amount in major units: 10050 becomes 100.5. */
  getAmountDecimal(): number {
    return this.amount / MINOR_UNITS_PER_MAJOR;
  }

  getMetadataValue(key: string): string | null {
    return findMetadataValue(this.metadata, key);
  }

  getMetadataAsKeyValue(): Record<string, string | null> {
    return metadataToRecord(this.metadata);
  }

  getPaymentStatusTextTr(): string {
    return PAYMENT_STATUS_TEXT_TR[this.payment_status] || UNKNOWN_TEXT_TR;
  }

  getStatusTextTr(): string {
    return TRANSACTION_STATUS_TEXT_TR[this.transaction_status] || UNKNOWN_TEXT_TR;
  }

  hasSubscription(): boolean {
    return this.getSubscription() !== null;
  }

  getSubscription(): SubscriptionInfo | null {
    const subscription = this.subscription;

    return typeof subscription === 'object' && subscription !== null ? subscription : null;
  }

  getSubscriptionId(): number | null {
    const subscription = this.getSubscription();

    return subscription === null ? null : subscription.subscription_id;
  }

  getSubscriptionCycleNumber(): number | null {
    const subscription = this.getSubscription();

    return subscription === null || typeof subscription.cycle_number !== 'number'
      ? null
      : subscription.cycle_number;
  }

  isInitialSubscriptionPayment(): boolean {
    const subscription = this.getSubscription();

    return subscription !== null && subscription.is_initial_payment === true;
  }

  getSubscriptionStatusTextTr(): string | null {
    const subscription = this.getSubscription();

    if (subscription === null) {
      return null;
    }

    return SUBSCRIPTION_STATUS_TEXT_TR[subscription.status] || UNKNOWN_TEXT_TR;
  }
}

export interface TransactionResult extends TransactionResultData {}

export class TransactionResult extends TransactionState {
  override toObject(): TransactionResultData {
    return super.toObject();
  }

  /** Amount charged to the card in major units; falls back to the transaction amount. */
  getChargedAmountDecimal(): number {
    const chargedAmount =
      typeof this.charged_amount === 'number' ? this.charged_amount : this.amount;

    return chargedAmount / MINOR_UNITS_PER_MAJOR;
  }

  hasCustomer(): boolean {
    return this.getCustomer() !== null;
  }

  getCustomer(): TransactionCustomer | null {
    const customer = this.customer;

    return typeof customer === 'object' && customer !== null ? customer : null;
  }

  getCustomerId(): number | null {
    const customer = this.getCustomer();

    return customer === null ? null : customer.customer_id;
  }

  getCustomerMetadataValue(key: string): string | null {
    const customer = this.getCustomer();

    return customer === null ? null : findMetadataValue(customer.metadata, key);
  }

  getCustomerMetadataAsKeyValue(): Record<string, string | null> {
    const customer = this.getCustomer();

    return customer === null ? {} : metadataToRecord(customer.metadata);
  }
}

export interface WebhookEvent extends WebhookEventData {}

export class WebhookEvent extends TransactionState {}

export interface RefundResult {
  message: string | null;
}

export interface PreAuthResolution {
  /** Confirmation text returned by the API. */
  message: string | null;
}
