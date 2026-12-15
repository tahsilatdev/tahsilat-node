import { ApiResource } from './api-resource';

export interface TokenData {
  access_token: string;
  expires_at: string;
  supports_3d: boolean;
  supports_2d: boolean;
  supports_white_label: boolean;
  supports_installment: boolean;
}

export interface Token extends TokenData {}

export class Token extends ApiResource<TokenData> {}
