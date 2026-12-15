import { RequestOptions } from '../http/api-requester';
import { Id, SearchMeta } from '../resources/common';
import {
  Customer,
  CustomerCreateParams,
  CustomerData,
  CustomerSearchParams,
  CustomerSearchResult,
  CustomerUpdateParams,
} from '../resources/customer';
import { assertParams, Service, toRecord, toPathId, withNormalizedMetadata } from './service';

interface CustomerSearchData {
  meta: SearchMeta;
  customers?: CustomerData[] | null;
}

export class CustomerService extends Service {
  async create(params: CustomerCreateParams, options?: RequestOptions): Promise<Customer> {
    assertParams('params', params);

    const envelope = await this.requester.request(
      { method: 'POST', path: 'customers', body: withNormalizedMetadata(params) },
      options,
    );

    return new Customer(envelope.data as CustomerData);
  }

  async retrieve(customerId: Id, options?: RequestOptions): Promise<Customer> {
    const envelope = await this.requester.request(
      { method: 'GET', path: `customers/${toPathId('customerId', customerId)}` },
      options,
    );

    return new Customer(envelope.data as CustomerData);
  }

  /** Replaces the customer's fields; the API expects the full set, not a partial patch. */
  async update(
    customerId: Id,
    params: CustomerUpdateParams,
    options?: RequestOptions,
  ): Promise<Customer> {
    assertParams('params', params);

    const envelope = await this.requester.request(
      {
        method: 'POST',
        path: `customers/${toPathId('customerId', customerId)}`,
        body: withNormalizedMetadata(params),
      },
      options,
    );

    return new Customer(envelope.data as CustomerData);
  }

  async search(
    params: CustomerSearchParams = {},
    options?: RequestOptions,
  ): Promise<CustomerSearchResult> {
    assertParams('params', params);

    const envelope = await this.requester.request(
      { method: 'GET', path: 'customers/search', query: params },
      options,
    );
    const data = toRecord<CustomerSearchData>(envelope.data);
    const customers = Array.isArray(data.customers) ? data.customers : [];

    return { meta: data.meta, customers: customers.map((customer) => new Customer(customer)) };
  }

  async delete(customerId: Id, options?: RequestOptions): Promise<void> {
    await this.requester.request(
      { method: 'DELETE', path: `customers/${toPathId('customerId', customerId)}` },
      options,
    );
  }
}
