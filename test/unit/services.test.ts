import { beforeEach, describe, expect, it } from 'vitest';

import {
  BillingInterval,
  BinLookup,
  Commission,
  Customer,
  Payment,
  Product,
  SubscriptionCancellation,
  TahsilatClient,
  TahsilatInvalidRequestError,
  TransactionResult,
} from '../../src';
import {
  decodeBody,
  decodeQuery,
  FakeHttpClient,
  SECRET_KEY,
  success,
} from '../support/fake-http-client';

const API_BASE = 'https://api.sandbox.tahsilat.com/v1/';
const CUSTOMER_ID = 10000000000001;
const PRODUCT_ID = 20000000000002;
const TRANSACTION_ID = 12345678912345;

describe('services', () => {
  let http: FakeHttpClient;
  let client: TahsilatClient;

  beforeEach(() => {
    http = new FakeHttpClient();
    client = new TahsilatClient(SECRET_KEY, { httpClient: http, maxNetworkRetries: 0 });
  });

  it('sends the default headers on every API request', async () => {
    http.reply(success({ id: 1 }));

    await client.customers.retrieve(CUSTOMER_ID);

    expect(http.lastApiRequest.headers).toMatchObject({
      Accept: 'application/json',
      'Accept-Language': 'tr',
    });
    expect(http.lastApiRequest.headers['User-Agent']).toMatch(/^tahsilat-node\/\d+\.\d+\.\d+ /);
    expect(http.lastApiRequest.timeout).toBe(80000);
    expect(http.lastApiRequest.connectTimeout).toBe(30000);
  });

  it('applies the per-request timeout', async () => {
    http.reply(success({ id: 1 }));

    await client.customers.retrieve(CUSTOMER_ID, { timeout: 5000 });

    expect(http.lastApiRequest.timeout).toBe(5000);
  });

  it.each([{ timeout: 0 }, { timeout: Number.NaN }, { maxNetworkRetries: -1 }])(
    'rejects the request options %j before sending anything',
    async (options) => {
      await expect(client.customers.retrieve(CUSTOMER_ID, options)).rejects.toBeInstanceOf(
        TahsilatInvalidRequestError,
      );
      expect(http.requests).toHaveLength(0);
    },
  );

  it('treats null request options as absent', async () => {
    http.reply(success({ id: 1 }));

    await expect(client.customers.retrieve(CUSTOMER_ID, null as never)).resolves.toBeInstanceOf(
      Customer,
    );
  });

  describe('payments', () => {
    it('creates a 3D payment with inline products and metadata', async () => {
      http.reply(
        success({
          transaction_id: TRANSACTION_ID,
          payment_page_url: 'https://payment.sandbox.tahsilat.com/pay/abc',
          expires_at: '2026-12-14T10:15:00+03:00',
        }),
      );

      const payment = await client.payments.create({
        amount: 10050,
        currency: 'TRY',
        redirect_url: 'https://merchant.test/return',
        pre_auth: true,
        products: [{ product_name: 'Kalem', price: 10050, description: 'Mavi' }],
        metadata: { order_id: 'A-42', attempt: 2 },
      });

      const request = http.lastApiRequest;
      const body = decodeBody(request);

      expect(request.method).toBe('POST');
      expect(request.url).toBe(`${API_BASE}payment/3ds`);
      expect(request.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
      expect(body.amount).toBe('10050');
      expect(body.pre_auth).toBe('1');
      expect(JSON.parse(body.products as string)).toEqual([
        { product_name: 'Kalem', price: 10050, description: 'Mavi' },
      ]);
      expect(body['metadata[0][key]']).toBe('order_id');
      expect(body['metadata[0][value]']).toBe('A-42');
      expect(body['metadata[1][key]']).toBe('attempt');
      expect(body['metadata[1][value]']).toBe('2');
      expect(payment).toBeInstanceOf(Payment);
      expect(payment.transaction_id).toBe(TRANSACTION_ID);
      expect(payment.payment_page_url).toBe('https://payment.sandbox.tahsilat.com/pay/abc');
    });

    it('creates a payment from stored products and a customer', async () => {
      http.reply(success({ transaction_id: TRANSACTION_ID }));

      await client.payments.create({
        amount: 5000,
        currency: 'TRY',
        customer_id: CUSTOMER_ID,
        product_ids: [PRODUCT_ID, '20000000000003'],
        subscription_credential_id: 9,
      });

      const body = decodeBody(http.lastApiRequest);

      expect(body['product_ids[0]']).toBe(String(PRODUCT_ID));
      expect(body['product_ids[1]']).toBe('20000000000003');
      expect(body.customer_id).toBe(String(CUSTOMER_ID));
      expect(body.subscription_credential_id).toBe('9');
      expect(body.products).toBeUndefined();
    });

    it('sends the subscription schedule fields', async () => {
      http.reply(success({ transaction_id: TRANSACTION_ID }));

      await client.payments.create({
        amount: 250000,
        product_ids: [PRODUCT_ID],
        first_charge_date: '2027-01-01',
        prorate_first_payment: true,
      });

      const prorated = decodeBody(http.lastApiRequest);

      expect(prorated.first_charge_date).toBe('2027-01-01');
      expect(prorated.prorate_first_payment).toBe('1');

      http.reply(success({ transaction_id: TRANSACTION_ID }));

      await client.payments.create({
        amount: 250000,
        product_ids: [PRODUCT_ID],
        first_payment_amount: 80600,
      });

      expect(decodeBody(http.lastApiRequest).first_payment_amount).toBe('80600');
    });

    it('leaves the currency to the API when it is omitted', async () => {
      http.reply(success({ transaction_id: TRANSACTION_ID }));

      await client.payments.create({ amount: 5000 });

      expect(decodeBody(http.lastApiRequest)).toEqual({ amount: '5000' });
    });

    it('accepts metadata as a list of pairs', async () => {
      http.reply(success({ transaction_id: TRANSACTION_ID }));

      await client.payments.create({
        amount: 100,
        currency: 'TRY',
        metadata: [{ key: 'a', value: true }],
      });

      expect(decodeBody(http.lastApiRequest)['metadata[0][value]']).toBe('true');
    });

    it('rejects more than 25 metadata entries before sending anything', async () => {
      const metadata: Record<string, string> = {};
      for (let index = 0; index < 26; index++) {
        metadata[`key_${index}`] = 'value';
      }

      await expect(
        client.payments.create({ amount: 100, currency: 'TRY', metadata }),
      ).rejects.toBeInstanceOf(TahsilatInvalidRequestError);
      expect(http.requests).toHaveLength(0);
    });

    it.each([null, undefined, 'amount=1', [1]])('rejects the params %j', async (params) => {
      await expect(client.payments.create(params as never)).rejects.toBeInstanceOf(
        TahsilatInvalidRequestError,
      );
      expect(http.requests).toHaveLength(0);
    });
  });

  describe('transactions', () => {
    it('retrieves a transaction', async () => {
      http.reply(success({ transaction_id: TRANSACTION_ID, amount: 10050, payment_status: 1 }));

      const transaction = await client.transactions.retrieve(TRANSACTION_ID);

      expect(http.lastApiRequest.method).toBe('GET');
      expect(http.lastApiRequest.url).toBe(`${API_BASE}transaction/${TRANSACTION_ID}`);
      expect(http.lastApiRequest.body).toBeUndefined();
      expect(transaction).toBeInstanceOf(TransactionResult);
      expect(transaction.amount).toBe(10050);
    });

    it('accepts the id as a numeric string', async () => {
      http.reply(success({ transaction_id: TRANSACTION_ID }));

      await client.transactions.retrieve(String(TRANSACTION_ID));

      expect(http.lastApiRequest.url).toBe(`${API_BASE}transaction/${TRANSACTION_ID}`);
    });

    it.each([
      '',
      'abc',
      '12/../customers',
      '12?x=1',
      ' 12',
      '1'.repeat(21),
      1.5,
      Number.NaN,
      -3,
      2 ** 60,
      null,
      undefined,
      {},
    ])('rejects the id %j before sending anything', async (id) => {
      await expect(client.transactions.retrieve(id as never)).rejects.toBeInstanceOf(
        TahsilatInvalidRequestError,
      );
      expect(http.requests).toHaveLength(0);
    });

    it('refunds a transaction', async () => {
      http.reply(success(null, 'İade işlemi başarıyla gerçekleştirildi.'));

      const refund = await client.transactions.refund({
        transaction_id: TRANSACTION_ID,
        amount: 2500,
        description: 'Kısmi iade',
      });

      expect(http.lastApiRequest.url).toBe(`${API_BASE}transaction/refund`);
      expect(decodeBody(http.lastApiRequest)).toEqual({
        transaction_id: String(TRANSACTION_ID),
        amount: '2500',
        description: 'Kısmi iade',
      });
      expect(refund).toEqual({ message: 'İade işlemi başarıyla gerçekleştirildi.' });
    });

    it('resolves a pre-authorization and returns the confirmation message', async () => {
      http.reply(success(null, 'Ön provizyon güncelleme talebiniz başarıyla alınmıştır.'));

      const resolution = await client.transactions.resolvePreAuth({
        transaction_id: TRANSACTION_ID,
        status: false,
      });

      expect(http.lastApiRequest.url).toBe(`${API_BASE}transaction/resolve-pre-auth`);
      expect(decodeBody(http.lastApiRequest)).toEqual({
        transaction_id: String(TRANSACTION_ID),
        status: '0',
      });
      expect(resolution).toEqual({
        message: 'Ön provizyon güncelleme talebiniz başarıyla alınmıştır.',
      });
    });
  });

  describe('customers', () => {
    const params = {
      name: 'Ayşe',
      lastname: 'Yılmaz',
      email: 'ayse@example.com',
      phone: '5551234567',
      country: 'TR',
      metadata: { segment: 'gold' },
    };

    it('creates a customer', async () => {
      http.reply(success({ id: CUSTOMER_ID, name: 'Ayşe', lastname: 'Yılmaz' }));

      const customer = await client.customers.create(params);
      const body = decodeBody(http.lastApiRequest);

      expect(http.lastApiRequest.method).toBe('POST');
      expect(http.lastApiRequest.url).toBe(`${API_BASE}customers`);
      expect(body.name).toBe('Ayşe');
      expect(body['metadata[0][key]']).toBe('segment');
      expect(customer).toBeInstanceOf(Customer);
      expect(customer.id).toBe(CUSTOMER_ID);
    });

    it('does not mutate the params it is given', async () => {
      http.reply(success({ id: CUSTOMER_ID }));
      const frozen = Object.freeze(Object.assign({}, params));

      await client.customers.create(frozen);

      expect(frozen.metadata).toEqual({ segment: 'gold' });
    });

    it('retrieves a customer', async () => {
      http.reply(success({ id: CUSTOMER_ID }));

      await client.customers.retrieve(CUSTOMER_ID);

      expect(http.lastApiRequest.method).toBe('GET');
      expect(http.lastApiRequest.url).toBe(`${API_BASE}customers/${CUSTOMER_ID}`);
    });

    it('updates a customer', async () => {
      http.reply(success({ id: CUSTOMER_ID, name: 'Ayşe' }));

      await client.customers.update(CUSTOMER_ID, params);

      expect(http.lastApiRequest.method).toBe('POST');
      expect(http.lastApiRequest.url).toBe(`${API_BASE}customers/${CUSTOMER_ID}`);
      expect(decodeBody(http.lastApiRequest).email).toBe('ayse@example.com');
    });

    it('searches customers with nested filters and wraps each row', async () => {
      http.reply(
        success({
          meta: { total: 1, limit: 10, page: 2, total_page: 2 },
          customers: [{ id: CUSTOMER_ID, name: 'Ayşe', lastname: 'Yılmaz' }],
        }),
      );

      const result = await client.customers.search({
        search: 'ayşe',
        page: 2,
        limit: 10,
        customer_date: { start_date: '2026-01-01', end_date: '2026-01-31' },
        metadata: { key: 'segment', value: 'gold' },
      });

      expect(http.lastApiRequest.method).toBe('GET');
      expect(http.lastApiRequest.url.indexOf(`${API_BASE}customers/search?`)).toBe(0);
      expect(decodeQuery(http.lastApiRequest)).toEqual({
        search: 'ayşe',
        page: '2',
        limit: '10',
        'customer_date[start_date]': '2026-01-01',
        'customer_date[end_date]': '2026-01-31',
        'metadata[key]': 'segment',
        'metadata[value]': 'gold',
      });
      expect(result.meta.total).toBe(1);
      expect(result.customers[0]).toBeInstanceOf(Customer);
      expect(result.customers[0]?.getFullName()).toBe('Ayşe Yılmaz');
    });

    it('searches without params and tolerates a missing list', async () => {
      http.reply(success({ meta: { total: 0, limit: 10, page: 1, total_page: 0 } }));

      const result = await client.customers.search();

      expect(http.lastApiRequest.url).toBe(`${API_BASE}customers/search`);
      expect(result.customers).toEqual([]);
    });

    it('deletes a customer', async () => {
      http.reply(success(null, 'Müşteri silindi.'));

      await expect(client.customers.delete(CUSTOMER_ID)).resolves.toBeUndefined();
      expect(http.lastApiRequest.method).toBe('DELETE');
      expect(http.lastApiRequest.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
      expect(http.lastApiRequest.url).toBe(`${API_BASE}customers/${CUSTOMER_ID}`);
      expect(http.lastApiRequest.body).toBe('');
    });
  });

  describe('products', () => {
    const params = {
      product_name: 'Aylık Plan',
      price: 19900,
      is_recurring: true,
      billing_interval: BillingInterval.MONTH,
      interval_count: 1,
      billing_day: 4,
    };

    it('creates a recurring product', async () => {
      http.reply(success({ id: PRODUCT_ID, product_name: 'Aylık Plan', price: 19900 }));

      const product = await client.products.create(params);

      expect(http.lastApiRequest.url).toBe(`${API_BASE}products`);
      expect(decodeBody(http.lastApiRequest)).toEqual({
        product_name: 'Aylık Plan',
        price: '19900',
        is_recurring: '1',
        billing_interval: '3',
        interval_count: '1',
        billing_day: '4',
      });
      expect(product).toBeInstanceOf(Product);
    });

    it('retrieves a product', async () => {
      http.reply(success({ id: PRODUCT_ID }));

      await client.products.retrieve(PRODUCT_ID);

      expect(http.lastApiRequest.method).toBe('GET');
      expect(http.lastApiRequest.url).toBe(`${API_BASE}products/${PRODUCT_ID}`);
    });

    it('updates a product', async () => {
      http.reply(success({ id: PRODUCT_ID }));

      await client.products.update(PRODUCT_ID, params);

      expect(http.lastApiRequest.method).toBe('POST');
      expect(http.lastApiRequest.url).toBe(`${API_BASE}products/${PRODUCT_ID}`);
    });

    it('updates only the metadata of a product', async () => {
      http.reply(success({ id: PRODUCT_ID }));

      await client.products.updateMetadata(PRODUCT_ID, { sku: 'P-1' });

      expect(http.lastApiRequest.url).toBe(`${API_BASE}products/update-metadata/${PRODUCT_ID}`);
      expect(decodeBody(http.lastApiRequest)).toEqual({
        'metadata[0][key]': 'sku',
        'metadata[0][value]': 'P-1',
      });
    });

    it.each([null, undefined, 'sku'])('rejects the metadata %j', async (metadata) => {
      await expect(
        client.products.updateMetadata(PRODUCT_ID, metadata as never),
      ).rejects.toBeInstanceOf(TahsilatInvalidRequestError);
      expect(http.requests).toHaveLength(0);
    });

    it('searches products by price', async () => {
      http.reply(
        success({
          meta: { total: 1, limit: 20, page: 1, total_page: 1 },
          products: [{ id: PRODUCT_ID, product_name: 'Kalem', price: 1500 }],
        }),
      );

      const result = await client.products.search({
        financial: { price: 1000, operator: '>=' },
        start: 0,
      });

      expect(decodeQuery(http.lastApiRequest)).toEqual({
        'financial[price]': '1000',
        'financial[operator]': '>=',
        start: '0',
      });
      expect(result.products[0]).toBeInstanceOf(Product);
      expect(result.products[0]?.getPriceDecimal()).toBe(15);
    });

    it('tolerates a missing product list', async () => {
      http.reply(success({ meta: { total: 0, limit: 20, page: 1, total_page: 0 } }));

      expect((await client.products.search()).products).toEqual([]);
    });

    it('sends the category and reads it back', async () => {
      http.reply(success({ id: PRODUCT_ID, category_id: 203, category_name: 'Ayakkabı ve Çanta' }));

      const product = await client.products.create({ ...params, category_id: 203 });

      expect(decodeBody(http.lastApiRequest).category_id).toBe('203');
      expect(product.category_id).toBe(203);
      expect(product.category_name).toBe('Ayakkabı ve Çanta');
    });

    it('leaves the category out when it is not given', async () => {
      http.reply(success({ id: PRODUCT_ID }));

      await client.products.update(PRODUCT_ID, params);

      expect(decodeBody(http.lastApiRequest)).not.toHaveProperty('category_id');
    });

    it('lists the product categories', async () => {
      const groups = [
        {
          id: 2,
          name: 'Fiziksel Ürünler',
          categories: [
            { id: 203, name: 'Ayakkabı ve Çanta', description: 'Bot, çanta.', is_default: false },
          ],
        },
      ];
      http.reply(success(groups));

      expect(await client.products.listCategories()).toEqual(groups);
      expect(http.lastApiRequest.method).toBe('GET');
      expect(http.lastApiRequest.url).toBe(`${API_BASE}products/categories`);
    });

    it('returns an empty list when the API sends no categories', async () => {
      http.reply(success(null));

      expect(await client.products.listCategories()).toEqual([]);
    });

    it('deletes a product', async () => {
      http.reply(success(null));

      await client.products.delete(PRODUCT_ID);

      expect(http.lastApiRequest.method).toBe('DELETE');
      expect(http.lastApiRequest.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
      expect(http.lastApiRequest.url).toBe(`${API_BASE}products/${PRODUCT_ID}`);
    });
  });

  describe('subscriptions', () => {
    it('cancels a subscription with an empty POST', async () => {
      http.reply(
        success({ subscription_id: 55, status: 3, cancelled_at: '2026-12-14T10:00:00+03:00' }),
      );

      const cancellation = await client.subscriptions.cancel(55);

      expect(http.lastApiRequest.method).toBe('POST');
      expect(http.lastApiRequest.url).toBe(`${API_BASE}subscriptions/55/cancel`);
      expect(http.lastApiRequest.body).toBe('');
      expect(cancellation).toBeInstanceOf(SubscriptionCancellation);
      expect(cancellation.isCancelled()).toBe(true);
    });
  });

  describe('commissions', () => {
    it('lists commissions for a BIN', async () => {
      http.reply(
        success([
          { id: 1, installment: 1, commission_rate: '2.49', commission_by: 1 },
          { id: 2, installment: 3, commission_rate: '4.10', commission_by: 2 },
        ]),
      );

      const commissions = await client.commissions.search({ bin_number: 45438812 });

      expect(http.lastApiRequest.url).toBe(`${API_BASE}pos/commissions?bin_number=45438812`);
      expect(commissions).toHaveLength(2);
      expect(commissions[0]).toBeInstanceOf(Commission);
      expect(commissions[1]?.isPaidByCustomer()).toBe(true);
    });

    it('returns an empty list when the API sends no rows', async () => {
      http.reply(success(null));

      expect(await client.commissions.search()).toEqual([]);
      expect(http.lastApiRequest.url).toBe(`${API_BASE}pos/commissions`);
    });
  });

  describe('binLookup', () => {
    it('looks up a BIN', async () => {
      http.reply(success({ bank_name: 'Test Bankası', card_brand: 'VISA', card_type: 'credit' }));

      const bin = await client.binLookup.detail({ bin_number: '45438812' });

      expect(http.lastApiRequest.url).toBe(`${API_BASE}bin-lookup?bin_number=45438812`);
      expect(bin).toBeInstanceOf(BinLookup);
      expect(bin.bank_name).toBe('Test Bankası');
    });
  });
});
