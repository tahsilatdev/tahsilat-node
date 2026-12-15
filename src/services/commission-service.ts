import { RequestOptions } from '../http/api-requester';
import { Commission, CommissionData, CommissionSearchParams } from '../resources/commission';
import { assertParams, Service } from './service';

export class CommissionService extends Service {
  /** Lists the commission and installment rows of the account, optionally for one card BIN. */
  async search(
    params: CommissionSearchParams = {},
    options?: RequestOptions,
  ): Promise<Commission[]> {
    assertParams('params', params);

    const envelope = await this.requester.request(
      { method: 'GET', path: 'pos/commissions', query: params },
      options,
    );
    const rows = Array.isArray(envelope.data) ? (envelope.data as CommissionData[]) : [];

    return rows.map((row) => new Commission(row));
  }
}
