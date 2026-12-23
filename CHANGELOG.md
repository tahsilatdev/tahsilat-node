# Changelog

All notable changes to this project are documented in this file. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.2.0] - 2026-12-23

### Added

- Subscription schedule: `billing_day` on `products.create` / `update` and on `Product`;
  `first_charge_date`, `first_payment_amount` and `prorate_first_payment` on `payments.create`.

## [1.1.0] - 2026-12-17

### Added

- Product categories: `category_id` on `products.create` / `update`, `category_id` and
  `category_name` on `Product`, and `products.listCategories()` for the available categories.

## [1.0.0] - Unreleased

### Added

- `TahsilatClient` for the Tahsilat payment API, with the environment (sandbox or live) chosen from
  the secret key prefix.
- Automatic access token handling: lazy minting, renewal 60 seconds before expiry, one shared
  request for concurrent callers, and a single refresh-and-retry when the API rejects the token.
- Services: `payments.create`, `transactions.retrieve` / `refund` / `resolvePreAuth`,
  `customers.create` / `retrieve` / `update` / `search` / `delete`,
  `products.create` / `retrieve` / `update` / `updateMetadata` / `search` / `delete`,
  `subscriptions.cancel`, `commissions.search`, `binLookup.detail`, `tokens.create`.
- Response objects with helper methods (`isSuccess()`, `getAmountDecimal()`,
  `getMetadataValue()`, subscription and customer accessors) and exported status constants.
- `Webhook.constructEvent` with HMAC-SHA256 verification, constant-time comparison and replay
  protection, plus `Webhook.generateTestHeader` for tests.
- Typed errors mapped from the HTTP status and the API error envelope.
- Network retries that never repeat a mutating request once it may have reached the server.
- Keep-alive connections that are closed after 15 idle seconds, so a request is not written to a
  connection the server has already dropped.
- TypeScript declarations, CommonJS and ES module entry points, zero runtime dependencies,
  Node.js 8 and later.
