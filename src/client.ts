import { assertSecretKey, isSandboxKey, resolveConfig, TahsilatClientOptions } from './config';
import { ApiRequester } from './http/api-requester';
import { NodeHttpClient } from './http/node-http-client';
import { BinLookupService } from './services/bin-lookup-service';
import { CommissionService } from './services/commission-service';
import { CustomerService } from './services/customer-service';
import { PaymentService } from './services/payment-service';
import { ProductService } from './services/product-service';
import { SubscriptionService } from './services/subscription-service';
import { TokenService } from './services/token-service';
import { TransactionService } from './services/transaction-service';
import { Webhook } from './webhook';

/**
 * Entry point of the SDK. Create one client per secret key and reuse it: it caches its access
 * token and keeps connections alive.
 */
export class TahsilatClient {
  readonly tokens: TokenService;
  readonly payments: PaymentService;
  readonly transactions: TransactionService;
  readonly customers: CustomerService;
  readonly products: ProductService;
  readonly subscriptions: SubscriptionService;
  readonly commissions: CommissionService;
  readonly binLookup: BinLookupService;
  readonly webhooks: typeof Webhook = Webhook;
  /** Base URL the client sends its requests to. */
  readonly apiBase: string;
  /** `true` when the client was created with an `sk_test_` key. */
  readonly isSandbox: boolean;

  /**
   * @param secretKey Secret key of the account (`sk_live_...` or `sk_test_...`).
   * @throws TahsilatAuthenticationError when the key is not a secret key.
   */
  constructor(secretKey: string, options: TahsilatClientOptions = {}) {
    const key = assertSecretKey(secretKey);
    const config = resolveConfig(key, options);
    const httpClient =
      options.httpClient === undefined
        ? new NodeHttpClient({ agent: options.httpAgent })
        : options.httpClient;
    const requester = new ApiRequester(key, config, httpClient);

    this.apiBase = config.apiBase;
    this.isSandbox = isSandboxKey(key);
    this.tokens = new TokenService(requester);
    this.payments = new PaymentService(requester);
    this.transactions = new TransactionService(requester);
    this.customers = new CustomerService(requester);
    this.products = new ProductService(requester);
    this.subscriptions = new SubscriptionService(requester);
    this.commissions = new CommissionService(requester);
    this.binLookup = new BinLookupService(requester);
  }
}
