import { createHash } from 'node:crypto';
import type { ProfileResponse } from '@repo/contracts';

const normalize = (value: string) =>
  value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();

/** Only coaching triggers participate; serialization preserves field boundaries. */
export function computeTriggerHash(
  profile: Pick<ProfileResponse, 'jobTitle' | 'goals' | 'stressLevel'>,
): string {
  const triggers = [
    normalize(profile.jobTitle ?? ''),
    profile.goals.map(normalize).sort(),
    profile.stressLevel,
  ];
  return createHash('sha256').update(JSON.stringify(triggers)).digest('hex');
}
