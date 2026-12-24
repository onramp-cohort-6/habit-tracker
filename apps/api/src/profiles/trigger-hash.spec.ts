import { computeTriggerHash } from './trigger-hash';

describe('computeTriggerHash', () => {
  const profile = {
    jobTitle: 'Product Designer',
    goals: ['Read more', 'Stay active'],
    stressLevel: 4,
  };

  it('is deterministic SHA256 with stable goal ordering, case, and whitespace', () => {
    const hash = computeTriggerHash(profile);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(
      computeTriggerHash({
        jobTitle: '  PRODUCT\t designer  ',
        goals: [' stay   ACTIVE ', ' READ MORE '],
        stressLevel: 4,
      }),
    ).toBe(hash);
  });

  it.each([
    { ...profile, jobTitle: 'Engineer' },
    { ...profile, goals: ['Read more', 'Learn French'] },
    { ...profile, stressLevel: 5 },
  ])('changes when a coaching trigger changes', (changed) => {
    expect(computeTriggerHash(changed)).not.toBe(computeTriggerHash(profile));
  });

  it('ignores bio, sleep, phone, birthday, and timezone', () => {
    const unrelated = {
      ...profile,
      bio: 'Updated',
      sleepHours: 0,
      phoneNumber: '+961123456',
      dateOfBirth: '1998-01-10',
      timezone: 'Asia/Beirut',
    };
    expect(computeTriggerHash(unrelated)).toBe(computeTriggerHash(profile));
  });

  it('preserves field and goal boundaries instead of concatenating ambiguous text', () => {
    expect(computeTriggerHash({ ...profile, goals: ['ab', 'c'] })).not.toBe(
      computeTriggerHash({ ...profile, goals: ['a', 'bc'] }),
    );
  });
});
