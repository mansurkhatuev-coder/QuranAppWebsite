import type { FeedDayClocks, PrayerYearFeed } from './types.ts';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isHhMm(value: unknown): value is string {
  return typeof value === 'string' && HHMM.test(value);
}

export function toMinutes(clock: string): number {
  const [h, m] = clock.split(':').map(Number);
  return h * 60 + m;
}

export function clocksStrictlyIncreasing(clocks: string[]): boolean {
  for (let i = 1; i < clocks.length; i += 1) {
    if (toMinutes(clocks[i]!) <= toMinutes(clocks[i - 1]!)) return false;
  }
  return true;
}

export function normalizeClock(raw: string): string | null {
  const cleaned = raw.trim().replace('.', ':').replace(/\s+/g, '');
  const m = cleaned.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function daysInYear(year: number): number {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365;
}

export function dateKeysForYear(year: number): string[] {
  const keys: string[] = [];
  const start = new Date(Date.UTC(year, 0, 1));
  const total = daysInYear(year);
  for (let i = 0; i < total; i += 1) {
    const d = new Date(start);
    d.setUTCDate(start.getUTCDate() + i);
    keys.push(d.toISOString().slice(0, 10));
  }
  return keys;
}

/**
 * High-latitude CDUM tables can put Isha after midnight (e.g. 00:17),
 * which is still the night prayer of that calendar row.
 */
export function clocksValidPrayerDay(row: FeedDayClocks): boolean {
  const dayPart = [row.fajr, row.sunrise, row.dhuhr, row.asr, row.maghrib];
  if (!dayPart.every(isHhMm) || !isHhMm(row.isha)) return false;
  if (!clocksStrictlyIncreasing(dayPart)) return false;
  const isha = toMinutes(row.isha);
  const maghrib = toMinutes(row.maghrib);
  if (isha > maghrib) return true;
  return isha < toMinutes(row.fajr);
}

export function validateDayClocks(row: FeedDayClocks): string | null {
  if (![row.fajr, row.sunrise, row.dhuhr, row.asr, row.maghrib, row.isha].every(isHhMm)) {
    return 'clock format';
  }
  if (!clocksValidPrayerDay(row)) return 'clock order';
  if (row.dhuha || row.dhuhaEnd) {
    if (!isHhMm(row.dhuha) || !isHhMm(row.dhuhaEnd)) return 'dhuha format';
    if (!clocksStrictlyIncreasing([row.fajr, row.sunrise, row.dhuha!, row.dhuhaEnd!, row.dhuhr])) {
      return 'dhuha order';
    }
  }
  return null;
}

export function validateYearFeed(feed: PrayerYearFeed): string[] {
  const errors: string[] = [];
  if (feed.schemaVersion !== 1) errors.push('schemaVersion');
  if (!feed.placeId || !feed.sourceId || !feed.authority || !feed.timezone) errors.push('meta');
  if (!Number.isInteger(feed.year) || feed.year < 2020 || feed.year > 2100) errors.push('year');
  const expected = dateKeysForYear(feed.year);
  if (Object.keys(feed.days).length !== expected.length) {
    errors.push(`dayCount expected ${expected.length} got ${Object.keys(feed.days).length}`);
  }
  for (const key of expected) {
    const row = feed.days[key];
    if (!row) {
      errors.push(`missing ${key}`);
      continue;
    }
    const dayErr = validateDayClocks(row);
    if (dayErr) errors.push(`${key}: ${dayErr}`);
  }
  return errors;
}

export function makeYearFeed(input: Omit<PrayerYearFeed, 'schemaVersion' | 'generatedAt'> & { generatedAt?: string }): PrayerYearFeed {
  return {
    schemaVersion: 1,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    placeId: input.placeId,
    sourceId: input.sourceId,
    authority: input.authority,
    timezone: input.timezone,
    year: input.year,
    latitude: input.latitude,
    longitude: input.longitude,
    days: input.days,
  };
}
