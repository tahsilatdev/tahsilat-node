import { RequestOptions } from '../http/api-requester';
import { Id } from '../resources/common';
import {
  PreAuthResolution,
  PreAuthResolveParams,
  RefundResult,
  RefundCreateParams,
  TransactionResult,
  TransactionResultData,
} from '../resources/transaction';
import { assertParams, Service, toPathId } from './service';

export class TransactionService extends Service {
  /** Fetches the current state of a transaction. */
  async retrieve(transactionId: Id, options?: RequestOptions): Promise<TransactionResult> {
    const envelope = await this.requester.request(
      { method: 'GET', path: `transaction/${toPathId('transactionId', transactionId)}` },
      options,
    );

    return new TransactionResult(envelope.data as TransactionResultData);
  }

  /** Refunds a transaction fully, or partially when `amount` is given. A resolved call means the refund is final. */
  async refund(params: RefundCreateParams, options?: RequestOptions): Promise<RefundResult> {
    assertParams('params', params);

    const envelope = await this.requester.request(
      { method: 'POST', path: 'transaction/refund', body: params },
      options,
    );

    return { message: envelope.message };
  }

  /** Captures (`status: true`) or releases (`status: false`) a pre-authorized transaction. */
  async resolvePreAuth(
    params: PreAuthResolveParams,
    options?: RequestOptions,
  ): Promise<PreAuthResolution> {
    assertParams('params', params);

    const envelope = await this.requester.request(
      { method: 'POST', path: 'transaction/resolve-pre-auth', body: params },
      options,
    );

    return { message: envelope.message };
  }
}
