import { RequestOptions } from '../http/api-requester';
import { Id } from '../resources/common';
import { SubscriptionCancellation, SubscriptionCancellationData } from '../resources/subscription';
import { Service, toPathId } from './service';

export class SubscriptionService extends Service {
  /** Cancels a subscription; no further charges are attempted. */
  async cancel(subscriptionId: Id, options?: RequestOptions): Promise<SubscriptionCancellation> {
    const envelope = await this.requester.request(
      {
        method: 'POST',
        path: `subscriptions/${toPathId('subscriptionId', subscriptionId)}/cancel`,
      },
      options,
    );

    return new SubscriptionCancellation(envelope.data as SubscriptionCancellationData);
  }
}
