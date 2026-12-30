import {
  argon2,
  randomBytes,
  timingSafeEqual,
  type Argon2Parameters,
} from 'crypto';
import { promisify } from 'util';

const argon2Async = promisify(argon2);

// OWASP's recommended minimum for Argon2id: 19 MiB, 2 passes, 1 lane
const MEMORY_KIB = 19_456;
const PASSES = 2;
const PARALLELISM = 1;
const SALT_BYTES = 16;
const TAG_BYTES = 32;

const PHC_PATTERN =
  /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

const toBase64 = (bytes: Buffer) => bytes.toString('base64').replace(/=+$/, '');

function derive(
  password: string,
  options: Omit<Argon2Parameters, 'message'>,
): Promise<Buffer> {
  // The same password can be typed as different Unicode sequences
  return argon2Async('argon2id', {
    ...options,
    message: password.normalize('NFKC'),
  });
}

/** Hashes with Argon2id, in the standard PHC text format (settings included). */
export async function hashPassword(password: string): Promise<string> {
  const nonce = randomBytes(SALT_BYTES);
  const tag = await derive(password, {
    nonce,
    memory: MEMORY_KIB,
    passes: PASSES,
    parallelism: PARALLELISM,
    tagLength: TAG_BYTES,
  });
  return `$argon2id$v=19$m=${MEMORY_KIB},t=${PASSES},p=${PARALLELISM}$${toBase64(nonce)}$${toBase64(tag)}`;
}

// Same settings as a real hash, and no password matches it
const DUMMY_HASH = `$argon2id$v=19$m=${MEMORY_KIB},t=${PASSES},p=${PARALLELISM}$${toBase64(randomBytes(SALT_BYTES))}$${toBase64(randomBytes(TAG_BYTES))}`;

/**
 * Checks a password. Without a stored hash it does the same work and returns
 * false, so the answer takes equally long for an unknown account.
 */
export async function verifyPassword(
  password: string,
  storedHash: string | null | undefined,
): Promise<boolean> {
  const match = PHC_PATTERN.exec(storedHash ?? DUMMY_HASH);
  if (!match) {
    throw new Error('Stored password hash has an unknown format');
  }
  const [, memory, passes, parallelism, salt, tag] = match;
  const expected = Buffer.from(tag!, 'base64');
  const actual = await derive(password, {
    nonce: Buffer.from(salt!, 'base64'),
    memory: Number(memory),
    passes: Number(passes),
    parallelism: Number(parallelism),
    tagLength: expected.length,
  });
  return timingSafeEqual(actual, expected);
}
