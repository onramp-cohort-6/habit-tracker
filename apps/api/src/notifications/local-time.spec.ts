import { isQuietTime, localMinutes, minutesSince } from './local-time';

const at = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours! * 60 + minutes!;
};

describe('local time', () => {
  it('reads the clock of the time zone, also with a 45-minute offset', () => {
    const instant = new Date('2026-12-30T22:10:00Z');
    expect(localMinutes(instant, 'UTC')).toBe(at('22:10'));
    expect(localMinutes(instant, 'Asia/Beirut')).toBe(at('00:10'));
    expect(localMinutes(instant, 'Asia/Kathmandu')).toBe(at('03:55'));
  });

  it('counts from the last time the clock showed it, over midnight', () => {
    expect(minutesSince('19:00', at('19:15'))).toBe(15);
    expect(minutesSince('23:50', at('00:05'))).toBe(15);
    expect(minutesSince('19:00', at('18:59'))).toBe(24 * 60 - 1);
  });

  it.each([
    ['20:59', false],
    ['21:00', true],
    ['23:59', true],
    ['00:00', true],
    ['07:59', true],
    ['08:00', false],
    ['12:00', false],
  ])('quiet from 21:00 until 08:00: %s is %s', (time, expected) => {
    expect(isQuietTime(at(time), '21:00', '08:00')).toBe(expected);
  });

  it('works within one day, and is off without both times', () => {
    expect(isQuietTime(at('13:30'), '13:00', '14:00')).toBe(true);
    expect(isQuietTime(at('14:00'), '13:00', '14:00')).toBe(false);
    expect(isQuietTime(at('13:30'), null, null)).toBe(false);
    expect(isQuietTime(at('13:00'), '13:00', '13:00')).toBe(false);
  });
});
