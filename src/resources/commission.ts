import { CommissionBy, CommissionByValue } from '../constants';
import { ApiResource } from './api-resource';

export interface CommissionSearchParams {
  /** First 8 digits of the card. Narrows the result to that card's bank and family. */
  bin_number?: number | string;
}

export interface CardFamilyInfo {
  name?: string | null;
  slug?: string | null;
  logo_url?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface CardSegmentTypeInfo {
  name?: string | null;
  slug?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface PosIntegrationInfo {
  integration_name?: string | null;
  bank_logo_url?: string | null;
}

export interface CompanyPosCredentialInfo {
  pos_integration?: PosIntegrationInfo | null;
}

export interface CommissionData {
  id?: number;
  merchant_id?: number;
  company_pos_credential_id?: number | null;
  pos_id?: number | null;
  pos_name?: string | null;
  installment: number;
  installment_text?: string;
  card_type?: string | null;
  is_on_us?: boolean | null;
  is_foreign?: boolean;
  commission_rate: number | string;
  commission_by: CommissionByValue;
  commission_by_text?: string;
  transaction_fee?: number | null;
  created_at?: string;
  updated_at?: string;
  card_family?: CardFamilyInfo | null;
  card_segment_type?: CardSegmentTypeInfo | null;
  company_pos_credential?: CompanyPosCredentialInfo | null;
}

export interface Commission extends CommissionData {}

export class Commission extends ApiResource<CommissionData> {
  isPaidByMerchant(): boolean {
    return this.commission_by === CommissionBy.MERCHANT;
  }

  isPaidByCustomer(): boolean {
    return this.commission_by === CommissionBy.CUSTOMER;
  }

  isForeign(): boolean {
    return this.is_foreign === true;
  }

  getBankName(): string | null {
    if (typeof this.pos_name === 'string') {
      return this.pos_name;
    }

    const posIntegration = this.getPosIntegration();

    return posIntegration !== null && typeof posIntegration.integration_name === 'string'
      ? posIntegration.integration_name
      : null;
  }

  getBankLogoUrl(): string | null {
    const posIntegration = this.getPosIntegration();

    return posIntegration !== null && typeof posIntegration.bank_logo_url === 'string'
      ? posIntegration.bank_logo_url
      : null;
  }

  private getPosIntegration(): PosIntegrationInfo | null {
    const credential = this.company_pos_credential;

    if (typeof credential !== 'object' || credential === null) {
      return null;
    }

    const posIntegration = credential.pos_integration;

    return typeof posIntegration === 'object' && posIntegration !== null ? posIntegration : null;
  }
}
