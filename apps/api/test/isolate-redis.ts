import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { parseEnv } from 'util';

/**
 * Gives every Jest worker its own Redis database. The queues live in Redis, so
 * with a shared one the workers of another test file, or of `npm run dev`,
 * take jobs that a test is waiting for. Runs before the app reads its settings.
 */
const LAST_DATABASE = 15; // Redis has 0 to 15, and 0 belongs to the dev server

const envFile = join(__dirname, '../.env');
const redisUrl =
  process.env.REDIS_URL ??
  (existsSync(envFile)
    ? parseEnv(readFileSync(envFile, 'utf8')).REDIS_URL
    : undefined);

if (redisUrl) {
  const url = new URL(redisUrl);
  // A URL that already names a database was chosen on purpose
  if (url.pathname === '' || url.pathname === '/') {
    // eslint-disable-next-line turbo/no-undeclared-env-vars -- set by Jest, not a project setting
    const worker = Number(process.env.JEST_WORKER_ID ?? 1);
    url.pathname = `/${((worker - 1) % LAST_DATABASE) + 1}`;
    process.env.REDIS_URL = url.toString();
  }
}
