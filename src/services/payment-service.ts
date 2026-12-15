import { RequestOptions } from '../http/api-requester';
import { Payment, PaymentCreateParams, PaymentData } from '../resources/payment';
import { assertParams, Service, withNormalizedMetadata } from './service';

export class PaymentService extends Service {
  /** Starts a 3D Secure payment and returns the hosted payment page address. */
  async create(params: PaymentCreateParams, options?: RequestOptions): Promise<Payment> {
    assertParams('params', params);

    const body = withNormalizedMetadata(params);

    if (Array.isArray(params.products)) {
      body.products = JSON.stringify(params.products);
    }

    const envelope = await this.requester.request(
      { method: 'POST', path: 'payment/3ds', body },
      options,
    );

    return new Payment(envelope.data as PaymentData);
  }
}
