import { describe, expect, it } from 'vitest';

import {
  Commission,
  Customer,
  PaymentMethod,
  PaymentStatus,
  Product,
  SubscriptionCancellation,
  SubscriptionStatus,
  TransactionResult,
  TransactionResultData,
  TransactionStatus,
  TransactionStatusValue,
  WebhookEvent,
} from '../../src';

function transaction(overrides: Partial<TransactionResultData> = {}): TransactionResult {
  return new TransactionResult(
    Object.assign(
      {
        transaction_id: 12345678912345,
        amount: 10050,
        currency_code: 'TRY',
        installment_count: 1,
        payment_status: PaymentStatus.SUCCESS,
        payment_status_text: 'success',
        transaction_status: TransactionStatus.COMPLETED,
        transaction_status_text: 'completed',
        transaction_message: 'Onaylandı',
        transaction_code: '00',
        payment_method: PaymentMethod.THREE_D,
        payment_method_text: 'is_3d',
        pre_auth: false,
        created_at: '2026-12-14T10:00:00+03:00',
        start_at: null,
        end_at: null,
        metadata: [
          { key: 'order_id', value: 'A-42' },
          { key: 'note', value: null },
        ],
      },
      overrides,
    ),
  );
}

describe('TransactionResult', () => {
  it('exposes the API fields and serializes back to them', () => {
    const result = transaction();

    expect(result.transaction_id).toBe(12345678912345);
    expect(JSON.parse(JSON.stringify(result))).toMatchObject({ amount: 10050 });
    expect(result.toObject()).toEqual(JSON.parse(JSON.stringify(result)));
    expect(Object.keys(result)).not.toContain('isSuccess');
  });

  it('survives a missing payload', () => {
    expect(new TransactionResult(null).toObject()).toEqual({});
  });

  it('reports success for completed and pre-authorized payments only', () => {
    expect(transaction().isSuccess()).toBe(true);
    expect(transaction({ transaction_status: TransactionStatus.PRE_AUTHORIZED }).isSuccess()).toBe(
      true,
    );
    expect(transaction({ transaction_status: TransactionStatus.PENDING }).isSuccess()).toBe(false);
    expect(transaction({ payment_status: PaymentStatus.FAILED }).isSuccess()).toBe(false);
  });

  it('reports the payment status', () => {
    expect(transaction({ payment_status: PaymentStatus.FAILED }).isFailed()).toBe(true);
    expect(transaction({ payment_status: PaymentStatus.INCOMPLETE }).isIncomplete()).toBe(true);
    expect(transaction().isFailed()).toBe(false);
    expect(transaction().isIncomplete()).toBe(false);
  });

  it.each([
    [TransactionStatus.PENDING, 'isPending', 'Beklemede'],
    [TransactionStatus.COMPLETED, 'isCompleted', 'Tamamlandı'],
    [TransactionStatus.PRE_AUTHORIZED, 'isPreAuthorized', 'Ön Provizyon'],
    [TransactionStatus.CANCELLED, 'isCancelled', 'İptal'],
    [TransactionStatus.REFUNDED, 'isRefunded', 'İade'],
    [TransactionStatus.PARTIAL_REFUNDED, 'isPartialRefunded', 'Kısmi İade'],
    [TransactionStatus.CHARGEBACK, 'isChargeback', 'İtiraz'],
    [TransactionStatus.PARTIAL_CHARGEBACK, 'isPartialChargeback', 'Kısmi İtiraz'],
    [TransactionStatus.FRAUD, 'isFraud', 'Şüpheli'],
    [TransactionStatus.TIMEOUT, 'isTimeout', 'Zaman Aşımı'],
  ] as const)('recognizes transaction status %i', (status, predicate, text) => {
    const predicates = [
      'isPending',
      'isCompleted',
      'isPreAuthorized',
      'isCancelled',
      'isRefunded',
      'isPartialRefunded',
      'isChargeback',
      'isPartialChargeback',
      'isFraud',
      'isTimeout',
    ] as const;
    const result = transaction({ transaction_status: status });

    predicates.forEach((name) => {
      expect(result[name]()).toBe(name === predicate);
    });
    expect(result.getStatusTextTr()).toBe(text);
  });

  it('groups refunds and chargebacks', () => {
    expect(transaction({ transaction_status: TransactionStatus.REFUNDED }).hasRefund()).toBe(true);
    expect(
      transaction({ transaction_status: TransactionStatus.PARTIAL_REFUNDED }).hasRefund(),
    ).toBe(true);
    expect(transaction().hasRefund()).toBe(false);
    expect(transaction({ transaction_status: TransactionStatus.CHARGEBACK }).hasChargeback()).toBe(
      true,
    );
    expect(
      transaction({ transaction_status: TransactionStatus.PARTIAL_CHARGEBACK }).hasChargeback(),
    ).toBe(true);
    expect(transaction().hasChargeback()).toBe(false);
  });

  it('reports the payment method and pre-authorization flag', () => {
    expect(transaction().is3D()).toBe(true);
    expect(transaction().is2D()).toBe(false);
    expect(transaction({ payment_method: PaymentMethod.TWO_D }).is2D()).toBe(true);
    expect(transaction({ pre_auth: true }).isPreAuth()).toBe(true);
    expect(transaction().isPreAuth()).toBe(false);
  });

  it('converts amounts to major units', () => {
    expect(transaction().getAmountDecimal()).toBe(100.5);
    expect(transaction().getChargedAmountDecimal()).toBe(100.5);
    expect(transaction({ charged_amount: 10300 }).getChargedAmountDecimal()).toBe(103);
    expect(transaction({ charged_amount: null }).getChargedAmountDecimal()).toBe(100.5);
  });

  it('reads metadata', () => {
    const result = transaction();

    expect(result.getMetadataValue('order_id')).toBe('A-42');
    expect(result.getMetadataValue('note')).toBeNull();
    expect(result.getMetadataValue('missing')).toBeNull();
    expect(result.getMetadataAsKeyValue()).toEqual({ order_id: 'A-42', note: null });
    expect(transaction({ metadata: null }).getMetadataValue('order_id')).toBeNull();
    expect(transaction({ metadata: null }).getMetadataAsKeyValue()).toEqual({});
  });

  it('translates statuses to Turkish and falls back for unknown values', () => {
    expect(transaction().getPaymentStatusTextTr()).toBe('Başarılı');
    expect(transaction({ payment_status: PaymentStatus.FAILED }).getPaymentStatusTextTr()).toBe(
      'Başarısız',
    );
    expect(transaction({ payment_status: 99 as never }).getPaymentStatusTextTr()).toBe(
      'Bilinmiyor',
    );
    expect(
      transaction({ transaction_status: 99 as TransactionStatusValue }).getStatusTextTr(),
    ).toBe('Bilinmiyor');
  });

  it('reads the subscription block', () => {
    const withSubscription = transaction({
      subscription: {
        subscription_id: 55,
        status: SubscriptionStatus.PAST_DUE,
        cycle_number: 3,
        is_initial_payment: false,
      },
    });
    const withoutSubscription = transaction({ subscription: null });

    expect(withSubscription.hasSubscription()).toBe(true);
    expect(withSubscription.getSubscriptionId()).toBe(55);
    expect(withSubscription.getSubscriptionCycleNumber()).toBe(3);
    expect(withSubscription.isInitialSubscriptionPayment()).toBe(false);
    expect(withSubscription.getSubscriptionStatusTextTr()).toBe('Ödeme Bekliyor');
    expect(withoutSubscription.hasSubscription()).toBe(false);
    expect(withoutSubscription.getSubscription()).toBeNull();
    expect(withoutSubscription.getSubscriptionId()).toBeNull();
    expect(withoutSubscription.getSubscriptionCycleNumber()).toBeNull();
    expect(withoutSubscription.isInitialSubscriptionPayment()).toBe(false);
    expect(withoutSubscription.getSubscriptionStatusTextTr()).toBeNull();
  });

  it('handles a subscription with partial data', () => {
    const result = transaction({
      subscription: { subscription_id: 55, status: 99 as never, is_initial_payment: true },
    });

    expect(result.getSubscriptionCycleNumber()).toBeNull();
    expect(result.isInitialSubscriptionPayment()).toBe(true);
    expect(result.getSubscriptionStatusTextTr()).toBe('Bilinmiyor');
  });

  it('reads the customer block', () => {
    const withCustomer = transaction({
      customer: { customer_id: 10000000000001, metadata: [{ key: 'segment', value: 'gold' }] },
    });
    const withoutCustomer = transaction();

    expect(withCustomer.hasCustomer()).toBe(true);
    expect(withCustomer.getCustomerId()).toBe(10000000000001);
    expect(withCustomer.getCustomerMetadataValue('segment')).toBe('gold');
    expect(withCustomer.getCustomerMetadataAsKeyValue()).toEqual({ segment: 'gold' });
    expect(withoutCustomer.hasCustomer()).toBe(false);
    expect(withoutCustomer.getCustomer()).toBeNull();
    expect(withoutCustomer.getCustomerId()).toBeNull();
    expect(withoutCustomer.getCustomerMetadataValue('segment')).toBeNull();
    expect(withoutCustomer.getCustomerMetadataAsKeyValue()).toEqual({});
  });
});

describe('WebhookEvent', () => {
  it('shares the transaction helpers', () => {
    const event = new WebhookEvent(transaction().toObject());

    expect(event.isSuccess()).toBe(true);
    expect(event.getMetadataValue('order_id')).toBe('A-42');
  });
});

describe('Customer', () => {
  it('builds the full name and phone', () => {
    const customer = new Customer({
      id: 1,
      name: 'Ayşe',
      lastname: 'Yılmaz',
      phone_code: '+90',
      phone: '5551234567',
    });

    expect(customer.getFullName()).toBe('Ayşe Yılmaz');
    expect(customer.getFullPhone()).toBe('+90 5551234567');
  });

  it('prefers name_lastname and handles missing parts', () => {
    expect(
      new Customer({ id: 1, name: 'A', lastname: 'B', name_lastname: 'Ayşe Y.' }).getFullName(),
    ).toBe('Ayşe Y.');
    expect(new Customer({ id: 1, name: '', lastname: '' }).getFullName()).toBeNull();
    expect(new Customer({ id: 1, name: 'Ayşe', lastname: '' }).getFullName()).toBe('Ayşe');
    expect(new Customer({ id: 1, name: 'A', lastname: 'B' }).getFullPhone()).toBeNull();
    expect(new Customer({ id: 1, name: 'A', lastname: 'B', phone: '555' }).getFullPhone()).toBe(
      '555',
    );
  });

  it('reads metadata, timeline and origin', () => {
    const customer = new Customer({
      id: 1,
      name: 'A',
      lastname: 'B',
      created_via_payment: true,
      metadata: [{ key: 'segment', value: 'gold' }],
      timeline: [{ type: 'created', order: 1, text: 'Oluşturuldu', date: '2026-12-14' }],
    });
    const bare = new Customer({ id: 2, name: 'A', lastname: 'B' });

    expect(customer.getMetadataValue('segment')).toBe('gold');
    expect(customer.getMetadataAsKeyValue()).toEqual({ segment: 'gold' });
    expect(customer.wasCreatedViaPayment()).toBe(true);
    expect(customer.getTimeline()).toHaveLength(1);
    expect(bare.wasCreatedViaPayment()).toBe(false);
    expect(bare.getTimeline()).toEqual([]);
    expect(bare.getMetadataValue('segment')).toBeNull();
  });
});

describe('Product', () => {
  it('reads price, recurrence, metadata and timeline', () => {
    const product = new Product({
      id: 1,
      product_name: 'Plan',
      price: 19900,
      is_recurring: true,
      recurring_text: 'Aylık',
      metadata: [{ key: 'sku', value: 'P-1' }],
      timeline: [{ type: 'created', order: 1, text: 'Oluşturuldu', date: '2026-12-14' }],
    });
    const bare = new Product({ id: 2, product_name: 'Kalem', price: undefined as never });

    expect(product.getPriceDecimal()).toBe(199);
    expect(product.isRecurring()).toBe(true);
    expect(product.getRecurringText()).toBe('Aylık');
    expect(product.getMetadataValue('sku')).toBe('P-1');
    expect(product.getMetadataAsKeyValue()).toEqual({ sku: 'P-1' });
    expect(product.getTimeline()).toHaveLength(1);
    expect(bare.getPriceDecimal()).toBe(0);
    expect(bare.isRecurring()).toBe(false);
    expect(bare.getRecurringText()).toBeNull();
    expect(bare.getTimeline()).toEqual([]);
  });
});

describe('Commission', () => {
  it('reports who pays and where the card is from', () => {
    const byMerchant = new Commission({
      id: 1,
      installment: 1,
      commission_rate: '2.49',
      commission_by: 1,
      is_foreign: true,
    });
    const byCustomer = new Commission({
      id: 2,
      installment: 3,
      commission_rate: 4.1,
      commission_by: 2,
    });

    expect(byMerchant.isPaidByMerchant()).toBe(true);
    expect(byMerchant.isPaidByCustomer()).toBe(false);
    expect(byMerchant.isForeign()).toBe(true);
    expect(byCustomer.isPaidByCustomer()).toBe(true);
    expect(byCustomer.isForeign()).toBe(false);
  });

  it('resolves the bank name and logo', () => {
    const nested = new Commission({
      id: 1,
      installment: 1,
      commission_rate: 1,
      commission_by: 1,
      company_pos_credential: {
        pos_integration: { integration_name: 'Banka POS', bank_logo_url: 'https://cdn.test/b.png' },
      },
    });
    const named = new Commission({
      id: 2,
      installment: 1,
      commission_rate: 1,
      commission_by: 1,
      pos_name: 'Ana POS',
    });
    const bare = new Commission({
      id: 3,
      installment: 1,
      commission_rate: 1,
      commission_by: 1,
      company_pos_credential: { pos_integration: null },
    });

    expect(nested.getBankName()).toBe('Banka POS');
    expect(nested.getBankLogoUrl()).toBe('https://cdn.test/b.png');
    expect(named.getBankName()).toBe('Ana POS');
    expect(named.getBankLogoUrl()).toBeNull();
    expect(bare.getBankName()).toBeNull();
    expect(bare.getBankLogoUrl()).toBeNull();
  });
});

describe('SubscriptionCancellation', () => {
  it('reports the cancelled state, also when the status arrives as a string', () => {
    expect(new SubscriptionCancellation({ subscription_id: 1, status: 3 }).isCancelled()).toBe(
      true,
    );
    expect(
      new SubscriptionCancellation({ subscription_id: 1, status: '3' as never }).isCancelled(),
    ).toBe(true);
    expect(new SubscriptionCancellation({ subscription_id: 1, status: 1 }).isCancelled()).toBe(
      false,
    );
  });
});
