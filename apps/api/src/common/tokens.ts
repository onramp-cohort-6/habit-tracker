import { createHash, randomBytes } from 'crypto';

/**
 * Hashes a secret token (e.g. an invite token) for storage. Only the hash is
 * kept in the database, so a DB leak does not expose usable links.
 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** "Acme Health Co." → "acme-health-co-3f9a1c" (suffix keeps slugs unique) */
export function uniqueSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return `${base || 'workspace'}-${randomBytes(3).toString('hex')}`;
}
