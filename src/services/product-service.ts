import { RequestOptions } from '../http/api-requester';
import { MetadataInput, normalizeMetadata } from '../metadata';
import { Id, SearchMeta } from '../resources/common';
import {
  Product,
  ProductCategoryGroup,
  ProductCreateParams,
  ProductData,
  ProductSearchParams,
  ProductSearchResult,
  ProductUpdateParams,
} from '../resources/product';
import { assertParams, Service, toRecord, toPathId, withNormalizedMetadata } from './service';

interface ProductSearchData {
  meta: SearchMeta;
  products?: ProductData[] | null;
}

export class ProductService extends Service {
  async create(params: ProductCreateParams, options?: RequestOptions): Promise<Product> {
    assertParams('params', params);

    const envelope = await this.requester.request(
      { method: 'POST', path: 'products', body: withNormalizedMetadata(params) },
      options,
    );

    return new Product(envelope.data as ProductData);
  }

  async retrieve(productId: Id, options?: RequestOptions): Promise<Product> {
    const envelope = await this.requester.request(
      { method: 'GET', path: `products/${toPathId('productId', productId)}` },
      options,
    );

    return new Product(envelope.data as ProductData);
  }

  /** Replaces the product's fields; the API expects the full set, not a partial patch. */
  async update(
    productId: Id,
    params: ProductUpdateParams,
    options?: RequestOptions,
  ): Promise<Product> {
    assertParams('params', params);

    const envelope = await this.requester.request(
      {
        method: 'POST',
        path: `products/${toPathId('productId', productId)}`,
        body: withNormalizedMetadata(params),
      },
      options,
    );

    return new Product(envelope.data as ProductData);
  }

  /** Replaces the product's metadata without touching its other fields. */
  async updateMetadata(
    productId: Id,
    metadata: MetadataInput,
    options?: RequestOptions,
  ): Promise<Product> {
    const envelope = await this.requester.request(
      {
        method: 'POST',
        path: `products/update-metadata/${toPathId('productId', productId)}`,
        body: { metadata: normalizeMetadata(metadata) },
      },
      options,
    );

    return new Product(envelope.data as ProductData);
  }

  async search(
    params: ProductSearchParams = {},
    options?: RequestOptions,
  ): Promise<ProductSearchResult> {
    assertParams('params', params);

    const envelope = await this.requester.request(
      { method: 'GET', path: 'products/search', query: params },
      options,
    );
    const data = toRecord<ProductSearchData>(envelope.data);
    const products = Array.isArray(data.products) ? data.products : [];

    return { meta: data.meta, products: products.map((product) => new Product(product)) };
  }

  /** Lists the product categories, grouped. Use a category's `id` as `category_id`. */
  async listCategories(options?: RequestOptions): Promise<ProductCategoryGroup[]> {
    const envelope = await this.requester.request(
      { method: 'GET', path: 'products/categories' },
      options,
    );

    return Array.isArray(envelope.data) ? (envelope.data as ProductCategoryGroup[]) : [];
  }

  async delete(productId: Id, options?: RequestOptions): Promise<void> {
    await this.requester.request(
      { method: 'DELETE', path: `products/${toPathId('productId', productId)}` },
      options,
    );
  }
}
