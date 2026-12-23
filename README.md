# Tahsilat Node.js SDK

Tahsilat ödeme API'si için resmi Node.js kütüphanesi. Sunucu tarafında çalışır, TypeScript tipleriyle birlikte gelir ve çalışma zamanında hiçbir bağımlılığı yoktur.

- [Gereksinimler](#gereksinimler)
- [Kurulum](#kurulum)
- [Hızlı başlangıç](#hızlı-başlangıç)
- [Kullanım](#kullanım)
- [Yanıt nesneleri](#yanıt-nesneleri)
- [Hata yönetimi](#hata-yönetimi)
- [Webhook doğrulama](#webhook-doğrulama)
- [Yapılandırma](#yapılandırma)
- [Güvenlik](#güvenlik)
- [Geliştirme](#geliştirme)

## Gereksinimler

- Node.js 8 veya üzeri. Her sürümde CommonJS (`require`) çalışır; ES modülleri (`import`) Node.js 12.20 ve üzerinde desteklenir.
- TypeScript kullanıyorsanız 4.5 veya üzeri.
- Bir Tahsilat secret key'i (`sk_test_...` ya da `sk_live_...`). Anahtarlarınızı üye işyeri panelinden alırsınız.

Güvenlik güncellemesi almayan Node.js sürümlerinde canlı ödeme almanızı önermiyoruz. Eski sürüm desteği, yükseltme yapamayan sistemlerin entegrasyonu için vardır.

## Kurulum

```bash
npm install tahsilat
```

## Hızlı başlangıç

```js
const { TahsilatClient } = require('tahsilat');

const tahsilat = new TahsilatClient(process.env.TAHSILAT_SECRET_KEY);

const payment = await tahsilat.payments.create({
  amount: 10050,
  currency: 'TRY',
  redirect_url: 'https://example.com/odeme/sonuc', // opsiyonel
  products: [{ product_name: 'Örnek Ürün', price: 10050 }], // opsiyonel
  metadata: { order_id: 'ORDER-1001' }, // opsiyonel
});

console.log(payment.payment_page_url);
```

ES modülü ya da TypeScript ile:

```ts
import { TahsilatClient } from 'tahsilat';

const tahsilat = new TahsilatClient(process.env.TAHSILAT_SECRET_KEY!);
```

Bilmeniz gerekenler:

- **Ortam anahtardan seçilir.** `sk_test_` ile başlayan anahtar sandbox'a (`api.sandbox.tahsilat.com`), `sk_live_` ile başlayan anahtar canlı ortama (`api.tahsilat.com`) gider.
- **Yalnızca secret key kabul edilir.** Public key (`pk_...`) tarayıcı içindir; istemci oluşturulurken reddedilir.
- **Tutarlar kuruş cinsindendir.** `10050` değeri 100,50 TL demektir.
- **Erişim token'ı otomatik yönetilir.** SDK token'ı ilk istekte alır, süresi dolmadan 60 saniye önce yeniler ve sunucu token'ı reddederse bir kez yenileyip isteği tekrarlar.
- **İstemciyi bir kez oluşturup paylaşın.** Her istemci kendi token'ını ve açık bağlantılarını tutar; her istekte yeni istemci oluşturmak gereksiz token isteği demektir.
- **Canlı ortamda IP izin listesi gerekir.** Sunucunuzun çıkış IP'si panelde tanımlı değilse tüm istekler 401 döner.

## Kullanım

Tüm metotlar `Promise` döner. Her metodun son parametresi isteğe bağlı [istek seçenekleridir](#istek-bazında-seçenekler).

### Müşteriler

```js
const customer = await tahsilat.customers.create({
  name: 'Ayşe',
  lastname: 'Yılmaz',
  email: 'ayse@example.com',
  phone: '5551234567',
  country: 'TR',
  city: 'İstanbul',
  district: 'Kadıköy',
  address: 'Örnek Mahallesi, Örnek Sokak No: 1',
  zip_code: '34710',
  metadata: { segment: 'gold' },
});

const same = await tahsilat.customers.retrieve(customer.id);

const updated = await tahsilat.customers.update(customer.id, {
  name: 'Ayşe',
  lastname: 'Demir',
  email: 'ayse@example.com',
  phone: '5551234567',
  country: 'TR',
});

const result = await tahsilat.customers.search({
  search: 'ayşe',
  customer_date: { start_date: '2026-01-01', end_date: '2026-01-31' },
  metadata: { key: 'segment', value: 'gold' },
  page: 1,
  limit: 20,
});

console.log(result.meta.total, result.customers.length);

await tahsilat.customers.delete(customer.id);
```

`update` kısmi güncelleme yapmaz: API zorunlu alanların tamamını (`name`, `lastname`, `email`, `phone`, `country`) bekler.

### Ürünler

```js
const product = await tahsilat.products.create({
  product_name: 'Kablosuz Kulaklık',
  price: 149900,
  description: 'Siyah',
  category_id: 205, // opsiyonel, gönderilmezse varsayılan kategori atanır
  metadata: { sku: 'KK-001' },
});

await tahsilat.products.retrieve(product.id);
await tahsilat.products.update(product.id, { product_name: 'Kablosuz Kulaklık', price: 139900 });
await tahsilat.products.updateMetadata(product.id, { sku: 'KK-002' });

const result = await tahsilat.products.search({
  financial: { price: 100000, operator: '>=' },
  limit: 50,
});

await tahsilat.products.delete(product.id);
```

Kategori numaralarını API'den alabilirsiniz:

```js
const groups = await tahsilat.products.listCategories();

for (const group of groups) {
  for (const category of group.categories) {
    console.log(group.name, category.id, category.name);
  }
}
```

### Ödeme (3D Secure)

Ürünleri isteğin içinde göndererek:

```js
const payment = await tahsilat.payments.create({
  amount: 149900,
  currency: 'TRY',
  redirect_url: 'https://example.com/odeme/sonuc',
  customer_id: customer.id,
  products: [{ product_name: 'Kablosuz Kulaklık', price: 149900, description: 'Siyah' }],
  metadata: { order_id: 'ORDER-1001' },
  description: 'Sipariş 1001',
});
```

Kayıtlı ürünlerle:

```js
const payment = await tahsilat.payments.create({
  amount: 149900,
  customer_id: customer.id,
  product_ids: [product.id],
});
```

`currency` verilmezse API tutarı TRY kabul eder.

Yanıttaki `payment_page_url` adresine müşteriyi yönlendirirsiniz. Ödeme adresini kendiniz kurmayın ya da değiştirmeyin; her zaman API'nin döndüğü adresi kullanın. `transaction_id` değerini siparişinizle birlikte saklayın; sonucu bu numarayla sorgularsınız.

`redirect_url` HTTPS olmalıdır. Sonucu yalnızca müşterinin bu adrese dönmesine bağlamayın: müşteri tarayıcıyı kapatabilir. Kesin sonuç için [webhook](#webhook-doğrulama) kullanın ya da işlemi sorgulayın.

### Ön provizyon

```js
const payment = await tahsilat.payments.create({ amount: 50000, pre_auth: true });

await tahsilat.transactions.resolvePreAuth({
  transaction_id: payment.transaction_id,
  status: true,
});
```

`status: true` tutarı tahsil eder, `status: false` provizyonu serbest bırakır. Kapatılmayan provizyonda karttan tahsilat yapılmaz.

### İşlem sorgulama

```js
const transaction = await tahsilat.transactions.retrieve(payment.transaction_id);

if (transaction.isSuccess()) {
  console.log('Ödendi:', transaction.getAmountDecimal(), transaction.currency_code);
} else if (transaction.isFailed()) {
  console.log('Reddedildi:', transaction.transaction_message);
} else if (transaction.isPending()) {
  console.log('Henüz sonuçlanmadı');
}
```

### İade

```js
await tahsilat.transactions.refund({
  transaction_id: payment.transaction_id,
  description: 'Müşteri talebi',
});

await tahsilat.transactions.refund({
  transaction_id: payment.transaction_id,
  amount: 5000,
  description: 'Kısmi iade',
});
```

`amount` verilmezse işlemin (kalan) tamamı iade edilir; `description` zorunludur. İade bankaya anında iletilir ve yanıt kesindir: çağrı hata fırlatmadan dönerse iade tamamlanmıştır, dönen nesne yalnız API'nin onay mesajını (`message`) taşır.

### Abonelik

Abonelik, tekrarlayan bir ürünle başlatılan ödemedir. Bu özellik sınırlı erişimdedir; hesabınızda açık değilse API 4002 ya da 4007 hata kodunu döner.

```js
const { BillingInterval } = require('tahsilat');

const plan = await tahsilat.products.create({
  product_name: 'Aylık Üyelik',
  price: 19900,
  is_recurring: true,
  billing_interval: BillingInterval.MONTH,
  interval_count: 1,
});

const payment = await tahsilat.payments.create({
  amount: 19900,
  customer_id: customer.id,
  product_ids: [plan.id],
});
```

#### İlk çekim tarihi ve ilk ödeme tutarı

Otomatik çekimler varsayılan olarak ilk ödemenin yapıldığı günü izler. Her ayın belli bir gününde çekim için ürüne `billing_day` (1-28, yalnız her ay yenilenen ürünler) verin ya da ödemede `first_charge_date` gönderin:

```js
const scheduledPayment = await tahsilat.payments.create({
  amount: 250000,
  product_ids: [plan.id],
  first_charge_date: '2027-01-01',
  prorate_first_payment: true, // ilk ödemeyi kalan gün sayısına göre Tahsilat hesaplar
  // first_payment_amount: 80600, // ya da ilk ödeme tutarını siz belirleyin
});
```

`amount` her zaman ürünlerin toplam tutarıdır; bu alanlar yalnız ilk ödemede çekilen tutarı değiştirir. `prorate_first_payment` ile `first_payment_amount` birlikte gönderilemez. Tüm kurallar: [docs.tahsilat.com](https://docs.tahsilat.com/api-reference/subscriptions).

#### Abonelik işlemleri

İlk ödeme ve sonraki her dönem tahsilatı ayrı bir işlem olarak bildirilir. İşlemdeki `subscription` bloğu aboneliğin kimliğini ve dönem numarasını taşır:

```js
const subscriptionId = transaction.getSubscriptionId();

if (subscriptionId !== null) {
  console.log(subscriptionId, transaction.getSubscriptionCycleNumber());

  const cancellation = await tahsilat.subscriptions.cancel(subscriptionId);
  console.log(cancellation.isCancelled());
}
```

### Komisyon ve taksit

```js
const commissions = await tahsilat.commissions.search({ bin_number: 45438812 });

for (const row of commissions) {
  console.log(row.installment, row.commission_rate, row.isPaidByCustomer());
}
```

`bin_number` verilmezse hesabın tüm komisyon satırları döner.

### BIN sorgulama

```js
const bin = await tahsilat.binLookup.detail({ bin_number: '45438812' });

console.log(bin.bank_name, bin.card_brand, bin.card_type);
```

`bin_number` kartın ilk 8 hanesidir; daha kısa ya da uzun değeri API reddeder.

### Metot özeti

| Servis          | Metot                          | API ucu                              |
| --------------- | ------------------------------ | ------------------------------------ |
| `payments`      | `create(params)`               | `POST payment/3ds`                   |
| `transactions`  | `retrieve(id)`                 | `GET transaction/{id}`               |
| `transactions`  | `refund(params)`               | `POST transaction/refund`            |
| `transactions`  | `resolvePreAuth(params)`       | `POST transaction/resolve-pre-auth`  |
| `customers`     | `create(params)`               | `POST customers`                     |
| `customers`     | `retrieve(id)`                 | `GET customers/{id}`                 |
| `customers`     | `update(id, params)`           | `POST customers/{id}`                |
| `customers`     | `search(params)`               | `GET customers/search`               |
| `customers`     | `delete(id)`                   | `DELETE customers/{id}`              |
| `products`      | `create(params)`               | `POST products`                      |
| `products`      | `retrieve(id)`                 | `GET products/{id}`                  |
| `products`      | `update(id, params)`           | `POST products/{id}`                 |
| `products`      | `updateMetadata(id, metadata)` | `POST products/update-metadata/{id}` |
| `products`      | `search(params)`               | `GET products/search`                |
| `products`      | `delete(id)`                   | `DELETE products/{id}`               |
| `products`      | `listCategories()`             | `GET products/categories`            |
| `subscriptions` | `cancel(id)`                   | `POST subscriptions/{id}/cancel`     |
| `commissions`   | `search(params)`               | `GET pos/commissions`                |
| `binLookup`     | `detail(params)`               | `GET bin-lookup`                     |
| `tokens`        | `create()`                     | `POST token/get-token`               |

`tokens.create()` yalnızca hesabın yetenek bayraklarını (`supports_3d`, `supports_installment` gibi) okumak içindir; token'ı elle yönetmeniz gerekmez.

## Yanıt nesneleri

Yanıtlar, API alanlarını aynı adlarla (`snake_case`) taşıyan nesnelerdir ve üzerlerinde yardımcı metotlar bulunur. `JSON.stringify` yalnızca API alanlarını yazar; düz nesne gerekiyorsa `toObject()` kullanın.

```js
transaction.transaction_id;
transaction.amount;
transaction.getAmountDecimal();
transaction.getMetadataValue('order_id');
transaction.getMetadataAsKeyValue();
transaction.toObject();
```

`TransactionResult` ve `WebhookEvent` üzerindeki durum metotları:

| Metot               | Anlamı                                                |
| ------------------- | ----------------------------------------------------- |
| `isSuccess()`       | Ödeme başarılı (tamamlandı ya da ön provizyon alındı) |
| `isFailed()`        | Ödeme reddedildi, karttan tahsilat yapılmadı          |
| `isIncomplete()`    | Müşteri ödemeyi tamamlamadı                           |
| `isPending()`       | İşlem henüz sonuçlanmadı                              |
| `isPreAuthorized()` | Ön provizyon alındı, kapatılmayı bekliyor             |
| `hasRefund()`       | Tam ya da kısmi iade var                              |
| `hasChargeback()`   | Tam ya da kısmi itiraz var                            |
| `isFraud()`         | Güvenlik kontrolü işlemi engelledi                    |
| `isTimeout()`       | İşlem zaman aşımına uğradı                            |

Sayısal durum değerleri için sabitler dışa aktarılır: `PaymentStatus`, `TransactionStatus`, `PaymentMethod`, `SubscriptionStatus`, `BillingInterval`, `CommissionBy`.

Metadata gönderirken düz nesne (`{ order_id: 'A-1' }`) ya da `[{ key, value }]` listesi verebilirsiniz; en fazla 25 kayıt kabul edilir. Anahtarlar küçük harfle başlamalı ve yalnızca küçük harf, rakam ve alt çizgi içermelidir.

## Hata yönetimi

SDK'nın fırlattığı her hata `TahsilatError` sınıfından türer.

| Sınıf                                | Ne zaman                                                                             |
| ------------------------------------ | ------------------------------------------------------------------------------------ |
| `TahsilatValidationError`            | HTTP 400 / 422 ya da alan hatası içeren yanıt. `errors` alan bazında mesajları taşır |
| `TahsilatAuthenticationError`        | HTTP 401 / 403, ya da geçersiz secret key                                            |
| `TahsilatPaymentError`               | HTTP 402                                                                             |
| `TahsilatNotFoundError`              | HTTP 404                                                                             |
| `TahsilatConflictError`              | HTTP 409                                                                             |
| `TahsilatRateLimitError`             | HTTP 429. `retryAfter` saniye cinsinden bekleme süresidir (başlık yoksa `null`)      |
| `TahsilatApiError`                   | Yukarıdakilerin üst sınıfı ve diğer tüm API hataları                                 |
| `TahsilatConnectionError`            | API'ye ulaşılamadı ya da yanıt tamamlanmadan bağlantı koptu                          |
| `TahsilatInvalidRequestError`        | Parametre, istek gönderilmeden önce SDK tarafından reddedildi                        |
| `TahsilatSignatureVerificationError` | Webhook imzası doğrulanamadı                                                         |

```js
const {
  TahsilatApiError,
  TahsilatConnectionError,
  TahsilatRateLimitError,
  TahsilatValidationError,
} = require('tahsilat');

try {
  await tahsilat.customers.create(params);
} catch (error) {
  if (error instanceof TahsilatValidationError) {
    console.log(error.errors);
  } else if (error instanceof TahsilatRateLimitError) {
    console.log('Tekrar denemeden önce bekleyin:', error.retryAfter);
  } else if (error instanceof TahsilatApiError) {
    console.log(error.httpStatus, error.errorCode, error.message);
  } else if (error instanceof TahsilatConnectionError) {
    console.log(error.isTimeout, error.isRequestSent);
  } else {
    throw error;
  }
}
```

`TahsilatApiError` alanları: `httpStatus`, `errorCode` (API'nin [hata kodu](https://docs.tahsilat.com/api-reference/errors), yoksa `null`), `errors` ve `response` (API'nin ham yanıtı).

### Zaman aşımı ve yeniden deneme

Ağ seviyesinde başarısız olan istekler en fazla 3 kez, artan beklemeyle (en çok 2 saniye) yeniden denenir. Çift tahsilatı önlemek için kural şudur:

- Sunucuya hiç ulaşmamış istekler (bağlantı reddi, DNS, TLS hatası) her metot için yeniden denenir.
- İstek gönderildikten sonra kopan ya da zaman aşımına uğrayan istekler yalnızca okuma (`GET`) ve token isteklerinde yeniden denenir.
- Ödeme, iade ve ön provizyon gibi yazma istekleri bu durumda yeniden **denenmez**; `TahsilatConnectionError` fırlatılır ve `isRequestSent` değeri `true` olur. İşlem sunucuda gerçekleşmiş olabilir: yeniden göndermeden önce işlemi sorgulayın.

HTTP hata yanıtları (429 ve 5xx dahil) otomatik yeniden denenmez.

## Webhook doğrulama

Tahsilat her bildirimi `X-Tahsilat-Signature` başlığıyla imzalar. İmzayı doğrulamadan bildirime güvenmeyin.

Doğrulama, isteğin **ham gövdesi** üzerinde yapılır. Gövdeyi JSON olarak ayrıştırıp yeniden yazarsanız imza tutmaz.

Express ile:

```js
const express = require('express');
const { Webhook, TahsilatSignatureVerificationError } = require('tahsilat');

const app = express();

app.post('/webhooks/tahsilat', express.raw({ type: 'application/json' }), (req, res) => {
  let event;

  try {
    event = Webhook.constructEvent(
      req.body,
      req.headers['x-tahsilat-signature'],
      process.env.TAHSILAT_WEBHOOK_SECRET,
    );
  } catch (error) {
    if (error instanceof TahsilatSignatureVerificationError) {
      return res.status(400).end();
    }
    throw error;
  }

  if (event.isSuccess()) {
    // siparişi onaylayın: event.transaction_id, event.getMetadataValue('order_id')
  } else if (event.isFailed()) {
    // sipariş ödenmedi
  }

  res.status(200).end();
});
```

Dikkat edilecekler:

- Aynı bildirim birden fazla kez gelebilir (başarısız teslimatlar yeniden denenir). İşleyicinizi `transaction_id` üzerinden tekrara dayanıklı yazın.
- HTTP 200 dönene kadar bildirim tamamlanmış sayılmaz.
- Varsayılan olarak 300 saniyeden eski ya da ileri tarihli bildirimler reddedilir. Süreyi dördüncü parametreyle değiştirebilirsiniz: `Webhook.constructEvent(body, header, secret, 600)`.
- Yalnızca "başarılı" olayına abone olmayın; reddedilen ödemeleri de öğrenmek için başarısız ve şüpheli işlem olaylarını da dinleyin.

Kendi testlerinizde geçerli bir başlık üretmek için:

```js
const header = Webhook.generateTestHeader(payload, 'whsec_test');
```

Bağımlılıksız bir örnek sunucu `examples/webhook-server.cjs` dosyasındadır.

## Yapılandırma

```js
const tahsilat = new TahsilatClient(process.env.TAHSILAT_SECRET_KEY, {
  timeout: 30000,
  connectTimeout: 10000,
  maxNetworkRetries: 2,
});
```

| Seçenek             | Varsayılan       | Açıklama                                                                                                                      |
| ------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `timeout`           | `80000`          | Bir isteğin her denemesi için tanınan süre (ms); yeniden denemeler bu süreyi baştan kullanır                                  |
| `connectTimeout`    | `30000`          | Bağlantı kurma süresi (ms)                                                                                                    |
| `maxNetworkRetries` | `3`              | Ağ hatasında yeniden deneme sayısı. `0` yeniden denemeyi kapatır                                                              |
| `apiBase`           | anahtara göre    | API adresini değiştirir. HTTPS zorunludur; düz HTTP yalnızca `localhost` için kabul edilir                                    |
| `httpAgent`         | keep-alive ajanı | Yerleşik HTTP istemcisinin kullanacağı `http.Agent` / `https.Agent`; varsayılan ajan 15 saniye boşta kalan bağlantıyı kapatır |
| `httpClient`        | yerleşik istemci | HTTP katmanını tümüyle değiştirir (`HttpClient` arayüzü)                                                                      |

### İstek bazında seçenekler

```js
await tahsilat.transactions.retrieve(id, { timeout: 5000, maxNetworkRetries: 0 });
```

### Proxy

```js
const { HttpsProxyAgent } = require('https-proxy-agent');

const tahsilat = new TahsilatClient(process.env.TAHSILAT_SECRET_KEY, {
  httpAgent: new HttpsProxyAgent('http://proxy.example.com:8080'),
});
```

### TypeScript

Parametre ve yanıt tipleri pakette gelir; ayrı bir `@types` paketi gerekmez.

```ts
import { TahsilatClient, type PaymentCreateParams, type TransactionResult } from 'tahsilat';

const params: PaymentCreateParams = { amount: 10050, currency: 'TRY' };
```

## Güvenlik

- Secret key'i kaynak koduna yazmayın ve tarayıcıya ya da mobil uygulamaya göndermeyin. Ortam değişkeninden ya da gizli anahtar kasasından okuyun.
- SDK yalnızca HTTPS ile konuşur, sertifikayı doğrular ve yönlendirmeleri izlemez.
- Secret key ve erişim token'ı, istemci nesnesi loglandığında ya da serileştirildiğinde görünmez.
- Kart verisi bu SDK'dan geçmez; kart bilgisini müşteri, Tahsilat'ın ödeme sayfasında girer.
- Bir güvenlik açığı bulduysanız herkese açık kayıt açmayın; konu satırında "Güvenlik" yazarak info@tahsilat.com adresine bildirin.

## Geliştirme

```bash
npm install
npm run verify
```

`verify` sırasıyla biçim, lint, tip kontrolü, birim testleri (kapsam eşiğiyle), derleme, derlenmiş paketin duman testi ve paket denetimini çalıştırır.

| Komut                   | İş                                                                              |
| ----------------------- | ------------------------------------------------------------------------------- |
| `npm test`              | Birim testleri                                                                  |
| `npm run test:coverage` | Birim testleri ve kapsam raporu                                                 |
| `npm run test:compat`   | Derlenmiş paketin duman testi (CI'da desteklenen her Node.js sürümünde çalışır) |
| `npm run test:sandbox`  | Sandbox'a karşı uçtan uca test; `TAHSILAT_SECRET_KEY=sk_test_...` gerekir       |
| `npm run build`         | `dist/` klasörünü üretir                                                        |

## Lisans

MIT. Ayrıntı için [LICENSE](LICENSE) dosyasına bakın.

## Destek

- Doküman: <https://docs.tahsilat.com>
- Hata ve öneriler: <https://github.com/tahsilatdev/tahsilat-node/issues>
