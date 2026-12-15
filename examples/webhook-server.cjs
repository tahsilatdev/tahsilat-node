'use strict';

const http = require('http');

const { Webhook, TahsilatSignatureVerificationError } = require('tahsilat');

const webhookSecret = process.env.TAHSILAT_WEBHOOK_SECRET;
const port = Number(process.env.PORT || 3000);

const server = http.createServer((request, response) => {
  if (request.method !== 'POST' || request.url !== '/webhooks/tahsilat') {
    response.writeHead(404).end();
    return;
  }

  const chunks = [];

  request.on('data', (chunk) => chunks.push(chunk));
  request.on('end', () => {
    try {
      const event = Webhook.constructEvent(
        Buffer.concat(chunks),
        request.headers['x-tahsilat-signature'],
        webhookSecret,
      );

      if (event.isSuccess()) {
        console.log('Ödeme başarılı:', event.transaction_id, event.getMetadataValue('order_id'));
      } else if (event.isFailed()) {
        console.log('Ödeme reddedildi:', event.transaction_id, event.transaction_message);
      }

      response.writeHead(200).end();
    } catch (error) {
      if (error instanceof TahsilatSignatureVerificationError) {
        response.writeHead(400).end();
        return;
      }

      console.error(error);
      response.writeHead(500).end();
    }
  });
});

server.listen(port, () =>
  console.log(`Webhook dinleniyor: http://localhost:${port}/webhooks/tahsilat`),
);
