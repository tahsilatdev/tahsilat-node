'use strict';

const { TahsilatClient, TahsilatApiError, TahsilatConnectionError } = require('tahsilat');

const tahsilat = new TahsilatClient(process.env.TAHSILAT_SECRET_KEY);

async function main() {
  const payment = await tahsilat.payments.create({
    amount: 10050,
    currency: 'TRY',
    redirect_url: 'https://example.com/payment/result',
    products: [{ product_name: 'Örnek Ürün', price: 10050 }],
    metadata: { order_id: 'ORDER-1001' },
  });

  console.log('Müşteriyi şu adrese yönlendirin:', payment.payment_page_url);
  console.log('İşlem numarası:', payment.transaction_id);
}

main().catch((error) => {
  if (error instanceof TahsilatApiError) {
    console.error(
      `API hatası (HTTP ${error.httpStatus}, kod ${error.errorCode}): ${error.message}`,
    );
  } else if (error instanceof TahsilatConnectionError) {
    console.error('Bağlantı hatası:', error.message);
  } else {
    console.error(error);
  }
  process.exitCode = 1;
});
