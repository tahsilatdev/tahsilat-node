import { RequestOptions } from '../http/api-requester';
import { Token } from '../resources/token';
import { Service } from './service';

export class TokenService extends Service {
  /**
   * Mints a new access token. The client manages its own token automatically; call this only to
   * read the account's capability flags.
   */
  async create(options?: RequestOptions): Promise<Token> {
    return new Token(await this.requester.createToken(options));
  }
}
