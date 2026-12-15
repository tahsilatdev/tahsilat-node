import { TahsilatApiError } from '../errors';
import { defineHiddenProperty } from '../hidden-property';
import { TokenData } from '../resources/token';

const TOKEN_LIFETIME_MS = 10 * 60 * 1000;
const FALLBACK_LIFETIME_MS = 9 * 60 * 1000;
const EXPIRY_MARGIN_MS = 60 * 1000;

export type TokenFetcher = () => Promise<TokenData>;

export class TokenManager {
  private accessToken!: string | null;
  private expiresAt = 0;
  private pending: Promise<string> | null = null;

  constructor(
    private readonly fetchToken: TokenFetcher,
    private readonly now: () => number = Date.now,
  ) {
    defineHiddenProperty(this, 'accessToken', null);
  }

  getToken(): Promise<string> {
    if (this.accessToken !== null && this.expiresAt - EXPIRY_MARGIN_MS > this.now()) {
      return Promise.resolve(this.accessToken);
    }

    return this.mint();
  }

  refresh(rejectedToken: string): Promise<string> {
    if (this.accessToken !== null && this.accessToken !== rejectedToken) {
      return this.getToken();
    }

    this.accessToken = null;

    return this.mint();
  }

  private mint(): Promise<string> {
    if (this.pending !== null) {
      return this.pending;
    }

    const pending = this.fetchToken().then(
      (token) => {
        this.pending = null;
        return this.store(token);
      },
      (error: unknown) => {
        this.pending = null;
        throw error;
      },
    );

    this.pending = pending;

    return pending;
  }

  private store(token: TokenData): string {
    if (!token || typeof token.access_token !== 'string' || token.access_token === '') {
      throw new TahsilatApiError('The Tahsilat API did not return an access token.', {
        httpStatus: 200,
      });
    }

    const now = this.now();
    const reportedExpiry =
      typeof token.expires_at === 'string' ? Date.parse(token.expires_at) : NaN;
    const isPlausible = reportedExpiry > now && reportedExpiry <= now + TOKEN_LIFETIME_MS;

    this.accessToken = token.access_token;
    this.expiresAt = isPlausible ? reportedExpiry : now + FALLBACK_LIFETIME_MS;

    return token.access_token;
  }
}
