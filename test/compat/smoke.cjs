'use strict';

const assert = require('assert');
const nodeCrypto = require('crypto');
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');

const tahsilat = require('../..');

const SECRET_KEY = 'sk_test_compatSmoke123';
const WEBHOOK_SECRET = 'whsec_compat';
const TEST_CERTIFICATE = fs.readFileSync(
  path.join(__dirname, 'fixtures', 'localhost-test-cert.pem'),
);
const TEST_PRIVATE_KEY = fs.readFileSync(
  path.join(__dirname, 'fixtures', 'localhost-test-key.pem'),
);
const received = [];

function respond(request, body, response) {
  const route = request.method + ' ' + request.url;

  if (route === 'GET /v1/customers/504') {
    return;
  }

  if (route === 'GET /v1/customers/500') {
    response.writeHead(200, { 'Content-Length': '1000' });
    response.write('{"status":');
    setTimeout(function () {
      request.socket.destroy();
    }, 10);
    return;
  }
  let status = 200;
  let payload;

  if (route === 'POST /v1/token/get-token') {
    payload = {
      status: true,
      data: {
        access_token: 'compat-token',
        expires_at: new Date(Date.now() + 600000).toISOString(),
        supports_3d: true,
      },
    };
  } else if (route === 'POST /v1/payment/3ds') {
    payload = {
      status: true,
      data: { transaction_id: 12345678912345, payment_page_url: 'https://pay.test/pay/abc' },
    };
  } else if (route.indexOf('GET /v1/customers/search') === 0) {
    payload = {
      status: true,
      data: {
        meta: { total: 1, limit: 10, page: 1, total_page: 1 },
        customers: [{ id: 1, name: 'Ayşe', lastname: 'Yılmaz' }],
      },
    };
  } else if (route === 'GET /v1/transaction/12345678912345') {
    payload = {
      status: true,
      data: {
        transaction_id: 12345678912345,
        amount: 10050,
        payment_status: 1,
        transaction_status: 2,
      },
    };
  } else if (route === 'DELETE /v1/products/20000000000002') {
    payload = { status: true, message: 'Silindi', data: null };
  } else {
    status = 404;
    payload = { status: false, message: 'Bulunamadı', error_code: 2004 };
  }

  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(payload));
}

function handleRequest(request, response) {
  const chunks = [];
  request.on('data', function (chunk) {
    chunks.push(chunk);
  });
  request.on('end', function () {
    const body = Buffer.concat(chunks).toString('utf8');
    received.push({
      method: request.method,
      url: request.url,
      headers: request.headers,
      body: body,
    });
    respond(request, body, response);
  });
}

function startServer(server) {
  return new Promise(function (resolve) {
    server.listen(0, '127.0.0.1', function () {
      resolve(server);
    });
  });
}

function closeServer(server) {
  return new Promise(function (resolve) {
    server.close(resolve);
  });
}

function checkWebhook() {
  const payload = JSON.stringify({
    transaction_id: 1,
    amount: 500,
    payment_status: 1,
    transaction_status: 2,
  });
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = nodeCrypto
    .createHmac('sha256', WEBHOOK_SECRET)
    .update(timestamp + '.' + payload)
    .digest('hex');
  const event = tahsilat.Webhook.constructEvent(
    Buffer.from(payload),
    't=' + timestamp + ',v1=' + signature,
    WEBHOOK_SECRET,
  );

  assert.strictEqual(event.isSuccess(), true);
  assert.strictEqual(event.getAmountDecimal(), 5);
  assert.throws(function () {
    tahsilat.Webhook.constructEvent(payload, 't=' + timestamp + ',v1=' + signature, 'whsec_wrong');
  }, tahsilat.TahsilatSignatureVerificationError);
}

function captureError(promise) {
  return promise.then(
    function () {
      throw new Error('Expected the call to fail.');
    },
    function (error) {
      return error;
    },
  );
}

async function checkHttps() {
  const server = await startServer(
    https.createServer({ key: TEST_PRIVATE_KEY, cert: TEST_CERTIFICATE }, handleRequest),
  );
  const apiBase = 'https://127.0.0.1:' + server.address().port + '/v1';
  const trustingAgent = new https.Agent({ ca: TEST_CERTIFICATE, keepAlive: true });

  try {
    const trusted = new tahsilat.TahsilatClient(SECRET_KEY, {
      apiBase: apiBase,
      httpAgent: trustingAgent,
      maxNetworkRetries: 0,
    });
    const transaction = await trusted.transactions.retrieve(12345678912345);
    assert.strictEqual(transaction.transaction_id, 12345678912345);
    assert.strictEqual((await trusted.transactions.retrieve(12345678912345)).isSuccess(), true);

    const untrusted = await captureError(
      new tahsilat.TahsilatClient(SECRET_KEY, {
        apiBase: apiBase,
        maxNetworkRetries: 0,
      }).transactions.retrieve(12345678912345),
    );
    assert.ok(untrusted instanceof tahsilat.TahsilatConnectionError);
    assert.strictEqual(untrusted.isRequestSent, false);
  } finally {
    trustingAgent.destroy();
    await closeServer(server);
  }
}

async function run() {
  assert.strictEqual(typeof tahsilat.TahsilatClient, 'function');
  assert.strictEqual(tahsilat.default, tahsilat.TahsilatClient);
  assert.strictEqual(tahsilat.VERSION, require('../../package.json').version);
  assert.throws(function () {
    return new tahsilat.TahsilatClient('pk_test_abc');
  }, tahsilat.TahsilatAuthenticationError);

  checkWebhook();

  const server = await startServer(http.createServer(handleRequest));
  const apiBase = 'http://127.0.0.1:' + server.address().port + '/v1';
  const agent = new http.Agent({ keepAlive: false });
  const client = new tahsilat.TahsilatClient(SECRET_KEY, {
    apiBase: apiBase,
    httpAgent: agent,
    maxNetworkRetries: 0,
  });

  try {
    const payment = await client.payments.create({
      amount: 10050,
      pre_auth: true,
      products: [{ product_name: 'Kalem', price: 10050 }],
      metadata: { order_id: 'A-42' },
    });
    assert.strictEqual(payment.transaction_id, 12345678912345);
    assert.strictEqual(payment.payment_page_url, 'https://pay.test/pay/abc');

    const search = await client.customers.search({ search: 'ayşe', limit: 10 });
    assert.strictEqual(search.customers[0].getFullName(), 'Ayşe Yılmaz');

    const transaction = await client.transactions.retrieve('12345678912345');
    assert.strictEqual(transaction.isSuccess(), true);
    assert.strictEqual(transaction.getAmountDecimal(), 100.5);

    assert.strictEqual(await client.products.delete(20000000000002), undefined);

    let notFound = null;
    try {
      await client.customers.retrieve(404);
    } catch (error) {
      notFound = error;
    }
    assert.ok(notFound instanceof tahsilat.TahsilatNotFoundError);
    assert.ok(notFound instanceof Error);
    assert.strictEqual(notFound.httpStatus, 404);
    assert.strictEqual(notFound.errorCode, 2004);
    assert.strictEqual(notFound.name, 'TahsilatNotFoundError');

    const timedOut = await captureError(client.customers.retrieve(504, { timeout: 200 }));
    assert.ok(timedOut instanceof tahsilat.TahsilatConnectionError);
    assert.strictEqual(timedOut.isTimeout, true);

    const dropped = await captureError(client.customers.retrieve(500, { maxNetworkRetries: 0 }));
    assert.ok(dropped instanceof tahsilat.TahsilatConnectionError);
    assert.strictEqual(dropped.isRequestSent, true);

    assert.strictEqual(received[0].url, '/v1/token/get-token');
    assert.strictEqual(received[0].headers.authorization, 'Bearer ' + SECRET_KEY);
    assert.strictEqual(
      received.filter(function (entry) {
        return entry.url === '/v1/token/get-token';
      }).length,
      1,
    );
    assert.strictEqual(received[1].headers.authorization, 'Bearer compat-token');
    assert.strictEqual(received[1].headers['content-type'], 'application/x-www-form-urlencoded');
    assert.ok(received[1].body.indexOf('amount=10050&pre_auth=1&products=%5B%7B') === 0);
    assert.ok(received[1].body.indexOf('metadata%5B0%5D%5Bkey%5D=order_id') !== -1);
    assert.strictEqual(received[2].url, '/v1/customers/search?search=ay%C5%9Fe&limit=10');
  } finally {
    agent.destroy();
    await closeServer(server);
  }

  const refused = await captureError(
    new tahsilat.TahsilatClient(SECRET_KEY, {
      apiBase: apiBase,
      maxNetworkRetries: 0,
    }).customers.retrieve(1),
  );
  assert.ok(refused instanceof tahsilat.TahsilatConnectionError);
  assert.strictEqual(refused.isRequestSent, false);

  await checkHttps();

  console.log('CommonJS smoke test passed on Node ' + process.version);
}

module.exports = run();
