import { SubscriptionStatus, SubscriptionStatusValue } from '../constants';
import { ApiResource } from './api-resource';

export interface SubscriptionCancellationData {
  subscription_id: number;
  status: SubscriptionStatusValue;
  status_text?: string;
  cancelled_at?: string | null;
}

export interface SubscriptionCancellation extends SubscriptionCancellationData {}

export class SubscriptionCancellation extends ApiResource<SubscriptionCancellationData> {
  isCancelled(): boolean {
    return Number(this.status) === SubscriptionStatus.CANCELLED;
  }
}
