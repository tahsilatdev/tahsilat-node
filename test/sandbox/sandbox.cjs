'use strict';

const assert = require('assert');

const tahsilat = require('../..');

const secretKey = process.env.TAHSILAT_SECRET_KEY || '';
const apiBase = process.env.TAHSILAT_API_BASE || undefined;
const RUN_ID = Date.now();
const customerEmail =
  process.env.TAHSILAT_TEST_EMAIL || 'tahsilat.sdk.e2e.' + RUN_ID + '@gmail.com';
const SEARCH_INDEX_WAIT_MS = 60000;
const SEARCH_POLL_MS = 2000;
const binNumber = process.env.TAHSILAT_TEST_BIN || '45438812';
const UNKNOWN_ID = '99999999999999';

if (secretKey.indexOf('sk_test_') !== 0) {
  console.error('Set TAHSILAT_SECRET_KEY to a sandbox secret key (sk_test_...).');
  process.exit(1);
}

const client = new tahsilat.TahsilatClient(secretKey, { apiBase: apiBase });
const steps = [];

async function step(name, action) {
  try {
    const detail = await action();
    steps.push({ name: name, ok: true });
    console.log('ok   ' + name + (detail === undefined ? '' : '  ' + detail));
  } catch (error) {
    steps.push({ name: name, ok: false });
    console.log('FAIL ' + name + '  ' + error.name + ': ' + error.message);
  }
}

async function expectError(errorClass, action) {
  try {
    await action();
  } catch (error) {
    assert.ok(error instanceof errorClass, 'expected ' + errorClass.name + ', got ' + error.name);
    return error;
  }
  throw new Error('expected ' + errorClass.name + ', but the call succeeded');
}

function sleep(milliseconds) {
  return new Promise(function (resolve) {
    setTimeout(resolve, milliseconds);
  });
}

async function searchUntilIndexed(search) {
  const deadline = Date.now() + SEARCH_INDEX_WAIT_MS;
  let result = await search();

  while (result.rows.length === 0 && Date.now() < deadline) {
    await sleep(SEARCH_POLL_MS);
    result = await search();
  }

  return result;
}

async function run() {
  const customerParams = {
    name: 'Sdk',
    lastname: 'Deneme',
    email: customerEmail,
    phone: '5551234567',
    country: 'TR',
    metadata: { source: 'node_sdk_e2e' },
  };
  const productParams = { product_name: 'Node SDK Deneme', price: 12500, description: 'E2E' };
  let customer = null;
  let product = null;
  let payment = null;

  await step('tokens.create', async function () {
    const token = await client.tokens.create();
    assert.strictEqual(typeof token.access_token, 'string');
    assert.ok(Date.parse(token.expires_at) > Date.now(), 'expires_at must be a future date');
    return 'expires_at=' + token.expires_at + ' supports_3d=' + token.supports_3d;
  });

  await step('customers.create', async function () {
    customer = await client.customers.create(customerParams);
    assert.ok(customer.id > 0);
    return 'id=' + customer.id;
  });

  await step('customers.retrieve', async function () {
    const found = await client.customers.retrieve(customer.id);
    assert.strictEqual(found.id, customer.id);
    assert.strictEqual(found.getMetadataValue('source'), 'node_sdk_e2e');
  });

  await step('customers.update', async function () {
    const updated = await client.customers.update(
      customer.id,
      Object.assign({}, customerParams, { lastname: 'Guncel' }),
    );
    assert.strictEqual(updated.lastname, 'Guncel');
  });

  await step('customers.search', async function () {
    const result = await searchUntilIndexed(async function () {
      const found = await client.customers.search({ customer_id: customer.id, page: 1, limit: 10 });
      return { rows: found.customers, meta: found.meta };
    });
    assert.strictEqual(result.rows.length, 1);
    assert.strictEqual(result.rows[0].id, customer.id);
    return 'total=' + result.meta.total;
  });

  await step('customers.create validation error', async function () {
    const error = await expectError(tahsilat.TahsilatValidationError, function () {
      return client.customers.create(Object.assign({}, customerParams, { email: 'not-an-email' }));
    });
    assert.ok(error.errors && error.errors.email, 'expected a field error for email');
    return 'error_code=' + error.errorCode;
  });

  await step('products.create', async function () {
    product = await client.products.create(productParams);
    assert.strictEqual(product.price, 12500);
    return 'id=' + product.id;
  });

  await step('products.retrieve', async function () {
    assert.strictEqual((await client.products.retrieve(product.id)).id, product.id);
  });

  await step('products.update', async function () {
    const updated = await client.products.update(
      product.id,
      Object.assign({}, productParams, { price: 15000 }),
    );
    assert.strictEqual(updated.getPriceDecimal(), 150);
  });

  await step('products.updateMetadata', async function () {
    const updated = await client.products.updateMetadata(product.id, { sku: 'node-e2e' });
    assert.strictEqual(updated.getMetadataValue('sku'), 'node-e2e');
  });

  await step('products.search', async function () {
    const result = await searchUntilIndexed(async function () {
      const found = await client.products.search({ product_id: product.id, page: 1, limit: 10 });
      return { rows: found.products, meta: found.meta };
    });
    assert.strictEqual(result.rows.length, 1);
    assert.strictEqual(result.rows[0].id, product.id);
    return 'total=' + result.meta.total;
  });

  await step('payments.create', async function () {
    payment = await client.payments.create({
      amount: 12500,
      currency: 'TRY',
      redirect_url: 'https://example.com/return',
      products: [{ product_name: 'Node SDK Deneme', price: 12500 }],
      metadata: { order_id: 'node-e2e-' + RUN_ID },
    });
    assert.ok(/^https:\/\//.test(payment.payment_page_url));
    return 'transaction_id=' + payment.transaction_id + ' url=' + payment.payment_page_url;
  });

  await step('transactions.retrieve', async function () {
    const transaction = await client.transactions.retrieve(payment.transaction_id);
    assert.strictEqual(transaction.transaction_id, payment.transaction_id);
    assert.strictEqual(transaction.isSuccess(), false);
    return 'status=' + transaction.getStatusTextTr() + ' amount=' + transaction.getAmountDecimal();
  });

  await step('transactions.retrieve unknown id', async function () {
    const error = await expectError(tahsilat.TahsilatApiError, function () {
      return client.transactions.retrieve(UNKNOWN_ID);
    });
    return error.name + ' http=' + error.httpStatus + ' error_code=' + error.errorCode;
  });

  await step('transactions.refund on an unpaid transaction', async function () {
    const error = await expectError(tahsilat.TahsilatApiError, function () {
      return client.transactions.refund({
        transaction_id: payment.transaction_id,
        description: 'Node SDK E2E',
      });
    });
    return error.name + ' http=' + error.httpStatus + ' error_code=' + error.errorCode;
  });

  await step('subscriptions.cancel unknown id', async function () {
    const error = await expectError(tahsilat.TahsilatApiError, function () {
      return client.subscriptions.cancel(UNKNOWN_ID);
    });
    return error.name + ' http=' + error.httpStatus + ' error_code=' + error.errorCode;
  });

  await step('commissions.search', async function () {
    return 'rows=' + (await client.commissions.search()).length;
  });

  await step('binLookup.detail', async function () {
    const bin = await client.binLookup.detail({ bin_number: binNumber });
    return 'bank=' + bin.bank_name + ' brand=' + bin.card_brand;
  });

  await step('products.delete', async function () {
    await client.products.delete(product.id);
    await expectError(tahsilat.TahsilatApiError, function () {
      return client.products.retrieve(product.id);
    });
  });

  await step('customers.delete', async function () {
    await client.customers.delete(customer.id);
    await expectError(tahsilat.TahsilatApiError, function () {
      return client.customers.retrieve(customer.id);
    });
  });

  const failed = steps.filter(function (entry) {
    return !entry.ok;
  });

  console.log('\n' + (steps.length - failed.length) + '/' + steps.length + ' steps passed');
  process.exit(failed.length === 0 ? 0 : 1);
}

run();
