import { Prisma } from '@repo/db';
import { toFrequency, toFrequencyConfigJson } from './habit-mapper';

describe('habit-mapper frequency helpers', () => {
  it('normalizes DAILY and WEEKDAYS from null, empty object, or legacy JSON', () => {
    expect(toFrequency('DAILY', null)).toEqual({ frequencyType: 'DAILY' });
    expect(toFrequency('DAILY', {})).toEqual({ frequencyType: 'DAILY' });
    expect(toFrequency('WEEKDAYS', null)).toEqual({
      frequencyType: 'WEEKDAYS',
    });
    expect(toFrequency('WEEKDAYS', {})).toEqual({
      frequencyType: 'WEEKDAYS',
    });
  });

  it('parses CUSTOM_DAYS and deduplicates/sorts legacy rows with duplicate days', () => {
    expect(toFrequency('CUSTOM_DAYS', { days: [1, 3, 5] })).toEqual({
      frequencyType: 'CUSTOM_DAYS',
      frequencyConfig: { days: [1, 3, 5] },
    });
    expect(toFrequency('CUSTOM_DAYS', { days: [5, 1, 5, 3, 99] })).toEqual({
      frequencyType: 'CUSTOM_DAYS',
      frequencyConfig: { days: [1, 3, 5] },
    });
    expect(toFrequency('CUSTOM_DAYS', null)).toEqual({
      frequencyType: 'CUSTOM_DAYS',
      frequencyConfig: { days: [1, 2, 3, 4, 5] },
    });
  });

  it('parses X_PER_WEEK with target or legacy timesPerWeek fallback', () => {
    expect(toFrequency('X_PER_WEEK', { target: 4 })).toEqual({
      frequencyType: 'X_PER_WEEK',
      frequencyConfig: { target: 4 },
    });
    expect(toFrequency('X_PER_WEEK', { timesPerWeek: 5 })).toEqual({
      frequencyType: 'X_PER_WEEK',
      frequencyConfig: { target: 5 },
    });
    expect(toFrequency('X_PER_WEEK', null)).toEqual({
      frequencyType: 'X_PER_WEEK',
      frequencyConfig: { target: 3 },
    });
  });

  it('serializes frequencies to canonical Prisma JSON values', () => {
    expect(toFrequencyConfigJson({ frequencyType: 'DAILY' })).toBe(
      Prisma.DbNull,
    );
    expect(
      toFrequencyConfigJson({ frequencyType: 'DAILY', frequencyConfig: {} }),
    ).toBe(Prisma.DbNull);
    expect(
      toFrequencyConfigJson({
        frequencyType: 'WEEKDAYS',
        frequencyConfig: null,
      }),
    ).toBe(Prisma.DbNull);
    expect(
      toFrequencyConfigJson({
        frequencyType: 'CUSTOM_DAYS',
        frequencyConfig: { days: [5, 1, 3] },
      }),
    ).toEqual({ days: [1, 3, 5] });
    expect(
      toFrequencyConfigJson({
        frequencyType: 'X_PER_WEEK',
        frequencyConfig: { target: 2 },
      }),
    ).toEqual({ target: 2 });
  });
});
