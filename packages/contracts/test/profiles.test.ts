const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const {
  onboardingCompleteRequestSchema,
  profileUpdateRequestSchema,
  timezoneSchema,
} = require('../dist/index.js');

const complete = {
  dateOfBirth: '1998-01-10',
  jobTitle: 'Designer',
  goals: ['Read more'],
  stressLevel: 4,
  sleepHours: 7.25,
  timezone: 'Asia/Beirut',
  bio: 'A short bio',
};

describe('profile contracts', () => {
  it('requires complete onboarding data and trims text without losing fractional sleep', () => {
    const parsed = onboardingCompleteRequestSchema.parse({
      ...complete,
      jobTitle: '  Designer  ',
      goals: ['  Read more  '],
    });
    assert.equal(parsed.jobTitle, 'Designer');
    assert.deepEqual(parsed.goals, ['Read more']);
    assert.equal(parsed.sleepHours, 7.25);
    assert.equal(
      onboardingCompleteRequestSchema.safeParse({ bio: 'Only a bio' }).success,
      false,
    );
    assert.equal(
      onboardingCompleteRequestSchema.safeParse({ ...complete, sleepHours: 0 })
        .success,
      true,
    );
  });

  it('accepts partial updates and explicit clearing, but rejects empty or overposted bodies', () => {
    assert.deepEqual(
      profileUpdateRequestSchema.parse({ bio: null, phoneNumber: null }),
      { bio: null, phoneNumber: null },
    );
    for (const body of [
      {},
      { userId: 'other' },
      { organizationId: 'other', bio: 'edited' },
      { onboardingCompleted: true },
    ]) {
      assert.equal(profileUpdateRequestSchema.safeParse(body).success, false);
    }
  });

  it('rejects invalid ranges, calendar dates, future birthdays, and excessive text', () => {
    for (const change of [
      { goals: [] },
      { goals: [' '] },
      { goals: Array(11).fill('Goal') },
      { jobTitle: ' ' },
      { jobTitle: 'x'.repeat(121) },
      { stressLevel: 0 },
      { stressLevel: 11 },
      { stressLevel: 4.5 },
      { sleepHours: -1 },
      { sleepHours: 25 },
      { sleepHours: 7.123 },
      { dateOfBirth: '2026-02-29' },
      { dateOfBirth: '2999-01-01' },
      { dateOfBirth: '1998-01-10T00:00:00Z' },
      { bio: 'x'.repeat(2001) },
    ])
      assert.equal(
        onboardingCompleteRequestSchema.safeParse({ ...complete, ...change })
          .success,
        false,
      );
    assert.equal(
      onboardingCompleteRequestSchema.safeParse({
        ...complete,
        goals: Array(10).fill('Goal'),
      }).success,
      true,
    );
  });

  it('accepts IANA zones and UTC while rejecting fixed offsets and invented zones', () => {
    for (const zone of ['UTC', 'Asia/Beirut', 'America/New_York', 'Etc/GMT+2'])
      assert.equal(timezoneSchema.safeParse(zone).success, true);
    for (const zone of ['', '+02:00', '-04:00', 'Asia/Not_A_Zone'])
      assert.equal(timezoneSchema.safeParse(zone).success, false);
  });
});
