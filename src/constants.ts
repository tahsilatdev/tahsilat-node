export const PaymentStatus = {
  SUCCESS: 1,
  FAILED: 2,
  INCOMPLETE: 3,
} as const;

export const TransactionStatus = {
  PENDING: 1,
  COMPLETED: 2,
  PRE_AUTHORIZED: 3,
  CANCELLED: 4,
  REFUNDED: 5,
  PARTIAL_REFUNDED: 6,
  CHARGEBACK: 7,
  PARTIAL_CHARGEBACK: 8,
  FRAUD: 9,
  TIMEOUT: 10,
} as const;

export const PaymentMethod = {
  THREE_D: 1,
  TWO_D: 2,
} as const;

export const SubscriptionStatus = {
  ACTIVE: 1,
  PAST_DUE: 2,
  CANCELLED: 3,
  COMPLETED: 4,
  PENDING: 5,
} as const;

export const BillingInterval = {
  DAY: 1,
  WEEK: 2,
  MONTH: 3,
  YEAR: 4,
} as const;

export const CommissionBy = {
  MERCHANT: 1,
  CUSTOMER: 2,
} as const;

export const ErrorCode = {
  RATE_LIMITED: 100,
  VALIDATION: 901,
  INVALID_TOKEN: 1002,
  TRANSACTION_NOT_FOUND: 2004,
} as const;

export type PaymentStatusValue = (typeof PaymentStatus)[keyof typeof PaymentStatus];
export type TransactionStatusValue = (typeof TransactionStatus)[keyof typeof TransactionStatus];
export type PaymentMethodValue = (typeof PaymentMethod)[keyof typeof PaymentMethod];
export type SubscriptionStatusValue = (typeof SubscriptionStatus)[keyof typeof SubscriptionStatus];
export type BillingIntervalValue = (typeof BillingInterval)[keyof typeof BillingInterval];
export type CommissionByValue = (typeof CommissionBy)[keyof typeof CommissionBy];
