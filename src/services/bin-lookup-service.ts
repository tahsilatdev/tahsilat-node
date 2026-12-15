import { RequestOptions } from '../http/api-requester';
import { BinLookup, BinLookupData, BinLookupParams } from '../resources/bin-lookup';
import { assertParams, Service } from './service';

export class BinLookupService extends Service {
  /** Returns the bank and card details behind a BIN. */
  async detail(params: BinLookupParams, options?: RequestOptions): Promise<BinLookup> {
    assertParams('params', params);

    const envelope = await this.requester.request(
      { method: 'GET', path: 'bin-lookup', query: params },
      options,
    );

    return new BinLookup(envelope.data as BinLookupData);
  }
}
