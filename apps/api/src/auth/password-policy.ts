import { createHash } from 'crypto';
import { COMMON_PASSWORD_HASHES } from './common-password-hashes';

const HASH_PREFIX_LENGTH = 10;

const commonPasswords = new Set(
  COMMON_PASSWORD_HASHES.match(new RegExp(`.{${HASH_PREFIX_LENGTH}}`, 'g')),
);

/** One short piece typed again and again: "aaaaaaa…", "passwordpassword". */
const REPEATED_PIECE = /^(.{1,16}?)\1+$/;

/**
 * True for passwords an attacker tries first. The length rules live in the
 * shared contract; this needs the word list, so it stays on the server.
 */
export function isCommonPassword(password: string, email: string): boolean {
  const lower = password.normalize('NFKC').toLowerCase();
  const prefix = createHash('sha256')
    .update(lower)
    .digest('hex')
    .slice(0, HASH_PREFIX_LENGTH);

  return (
    commonPasswords.has(prefix) ||
    REPEATED_PIECE.test(lower) ||
    lower === email.toLowerCase()
  );
}
