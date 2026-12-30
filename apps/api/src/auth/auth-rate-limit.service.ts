import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import Redis from 'ioredis';
import { hashToken } from '../common';
import { isDemoEmail } from '../common/demo-email';

interface Limit {
  readonly name: string;
  readonly max: number;
  readonly windowSeconds: number;
}

const LOGIN_PER_EMAIL: Limit = {
  name: 'login-email',
  max: 5,
  windowSeconds: 15 * 60,
};
const LOGIN_PER_NETWORK: Limit = {
  name: 'login-network',
  max: 20,
  windowSeconds: 15 * 60,
};
const EMAILS_PER_ADDRESS: Limit = {
  name: 'email-address',
  max: 3,
  windowSeconds: 60 * 60,
};

// A plain DECR would create an expired counter again, without an end
const DECREMENT_IF_PRESENT =
  "if redis.call('EXISTS', KEYS[1]) == 1 then return redis.call('DECR', KEYS[1]) end return 0";

/** Counts sign-in tries and sent emails in Redis, shared by every API process. */
@Injectable()
export class AuthRateLimitService {
  private readonly logger = new Logger(AuthRateLimitService.name);

  constructor(@Inject('REDIS_CLIENT') private readonly redis: Redis) {}

  /**
   * Counts a password try before the password is checked, so many tries sent
   * at once cannot slip past the limit. Give it back with
   * {@link clearPasswordTry} when the password was right.
   */
  async countPasswordTry(email: string, network: string): Promise<void> {
    await this.consume(LOGIN_PER_NETWORK, network);
    await this.consume(LOGIN_PER_EMAIL, email);
  }

  /** A right password: forget this email's wrong tries, and this one try. */
  async clearPasswordTry(email: string, network: string): Promise<void> {
    await Promise.all([
      this.redis.del(this.key(LOGIN_PER_EMAIL, email)),
      this.redis.eval(
        DECREMENT_IF_PRESENT,
        1,
        this.key(LOGIN_PER_NETWORK, network),
      ),
    ]);
  }

  /**
   * Counts one sign-in, confirm or reset email. Call it before looking the
   * account up, so the answer is the same for an unknown address. Demo
   * addresses only reach Mailpit, so they are not limited outside production.
   */
  async countEmail(email: string): Promise<void> {
    if (process.env.NODE_ENV !== 'production' && isDemoEmail(email)) {
      return;
    }
    await this.consume(EMAILS_PER_ADDRESS, email);
  }

  private async consume(limit: Limit, subject: string): Promise<void> {
    const key = this.key(limit, subject);
    // NX keeps the window of the first try; both run as one step, so a
    // counter can never be left without an end
    const results = await this.redis
      .multi()
      .set(key, 0, 'EX', limit.windowSeconds, 'NX')
      .incr(key)
      .exec();
    const count = Number(results?.[1]?.[1]);

    if (count > limit.max) {
      this.logger.warn(`Limit reached: ${limit.name}`);
      throw new HttpException(
        'Too many tries. Please wait a little and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** Hashed, so Redis holds no email or network addresses. */
  private key(limit: Limit, subject: string): string {
    return `auth-limit:${limit.name}:${hashToken(subject)}`;
  }
}
