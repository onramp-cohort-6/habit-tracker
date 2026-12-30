import type { Frequency } from '@repo/contracts';
import { checkInPoints, isBackAfterBreak, isFullWeek } from './point-rules';

const DAILY: Frequency = { frequencyType: 'DAILY' };
const WEEKDAYS: Frequency = { frequencyType: 'WEEKDAYS' };
const THREE_TIMES: Frequency = {
  frequencyType: 'X_PER_WEEK',
  frequencyConfig: { target: 3 },
};
const MONDAY = '2026-12-07';
const week = (from: number, to: number) =>
  Array.from(
    { length: to - from + 1 },
    (_, i) => `2026-12-${String(from + i).padStart(2, '0')}`,
  );

describe('checkInPoints', () => {
  it.each([
    ['FULL', 100, 5],
    ['SMALL', 100, 3],
    ['TINY', 100, 1],
    ['FULL', 30, 2],
    ['FULL', 1, 1],
    ['FULL', 99, 4],
    ['FULL', 0, 0],
  ] as const)('%s at %i%% earns %i', (size, percent, points) => {
    expect(checkInPoints(size, percent)).toBe(points);
  });
});

describe('isFullWeek', () => {
  const habit = (id: string, frequency: Frequency, createdOn = '2026-11-01') =>
    ({ id, frequency, createdOn }) as const;
  const done = (days: Record<string, string[]>) =>
    new Map(Object.entries(days).map(([id, dates]) => [id, new Set(dates)]));

  it('needs every planned day of every habit', () => {
    const habits = [habit('a', DAILY), habit('b', WEEKDAYS)];
    expect(
      isFullWeek(habits, done({ a: week(7, 13), b: week(7, 11) }), MONDAY),
    ).toBe(true);
    expect(
      isFullWeek(habits, done({ a: week(7, 12), b: week(7, 11) }), MONDAY),
    ).toBe(false);
  });

  it('needs the target of a "3 times a week" habit on any days', () => {
    const habits = [habit('a', THREE_TIMES)];
    const some = done({ a: ['2026-12-08', '2026-12-10', '2026-12-13'] });
    expect(isFullWeek(habits, some, MONDAY)).toBe(true);
    expect(isFullWeek(habits, done({ a: week(7, 8) }), MONDAY)).toBe(false);
  });

  it('leaves out habits that came after Monday', () => {
    const late = habit('late', DAILY, '2026-12-12');
    expect(isFullWeek([late], done({ late: week(12, 13) }), MONDAY)).toBe(
      false,
    );
    expect(
      isFullWeek([habit('a', DAILY), late], done({ a: week(7, 13) }), MONDAY),
    ).toBe(true);
  });
});

describe('isBackAfterBreak', () => {
  const back = (
    frequency: Frequency,
    finished: string[],
    date: string,
    today = date,
  ) => isBackAfterBreak(frequency, new Set(finished), date, today);

  it('sees missed planned days before the return', () => {
    expect(back(DAILY, ['2026-12-05'], '2026-12-09')).toBe(true);
    expect(back(DAILY, ['2026-12-08'], '2026-12-09')).toBe(false);
  });

  it('does not count yesterday, which can still be ticked', () => {
    expect(back(DAILY, ['2026-12-07'], '2026-12-09')).toBe(false);
  });

  it('is not a return when the habit was never done before', () => {
    expect(back(DAILY, [], '2026-12-09')).toBe(false);
  });

  it('follows the plan of the habit', () => {
    // Friday, then Monday: the weekend was never planned
    expect(back(WEEKDAYS, ['2026-12-11'], '2026-12-14')).toBe(false);
    expect(back(THREE_TIMES, ['2026-12-05'], '2026-12-09')).toBe(false);
    expect(back(THREE_TIMES, ['2026-12-01'], '2026-12-09')).toBe(true);
  });
});
