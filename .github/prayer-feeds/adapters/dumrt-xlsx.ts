import { discoverWorkbook } from '../discovery.ts';
import XLSX from 'xlsx';
import type { FeedDayClocks, PlaceBuildSpec, PrayerYearFeed } from '../types.ts';
import {
  clocksValidPrayerDay,
  dateKeysForYear,
  makeYearFeed,
  normalizeClock,
  validateYearFeed,
} from '../validate.ts';

function cellStr(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'number') {
    if (value >= 0 && value < 1) {
      const total = Math.round(value * 24 * 60);
      const h = Math.floor(total / 60) % 24;
      const m = total % 60;
      return `${h}:${String(m).padStart(2, '0')}`;
    }
    return String(value);
  }
  return String(value).trim();
}

/** Excel serial date → YYYY-MM-DD (UTC day from 1899-12-30 epoch). */
function excelSerialToYmd(serial: number): string {
  const utc = Date.UTC(1899, 11, 30) + Math.round(serial) * 86400000;
  return new Date(utc).toISOString().slice(0, 10);
}

function excelDateToKey(value: unknown): string | null {
  if (typeof value === 'number' && value > 20000) {
    return excelSerialToYmd(value);
  }
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  return null;
}

/**
 * ДУМ РТ 2026 workbook: one sheet with cities as rows.
 * Columns: city, date, suhur-end/fajr, mosque, sunrise, zenith, dhuhr, asr, maghrib, isha.
 * Fajr = завершение сухура (col 2).
 */
export function parseDumrtWorkbook(
  buffer: ArrayBuffer,
  year: number,
  cityHint = 'Казань'
): Record<string, FeedDayClocks> {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: false });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) throw new Error('dumrt: no sheets');
  const matrix = XLSX.utils.sheet_to_json(wb.Sheets[sheetName]!, {
    header: 1,
    defval: null,
    raw: true,
  }) as unknown[][];

  const hint = cityHint.toLowerCase();
  const days: Record<string, FeedDayClocks> = {};

  for (const row of matrix) {
    const city = cellStr(row[0]).toLowerCase();
    if (!city || city !== hint) continue;
    const dateKey = excelDateToKey(row[1]);
    if (!dateKey || !dateKey.startsWith(`${year}-`)) continue;

    const sunrise = normalizeClock(cellStr(row[4]));
    const dhuhr = normalizeClock(cellStr(row[6]));
    const asr = normalizeClock(cellStr(row[7]));
    const maghrib = normalizeClock(cellStr(row[8]));
    const isha = normalizeClock(cellStr(row[9]));
    const suhurFajr = normalizeClock(cellStr(row[2]));
    if (!sunrise || !dhuhr || !asr || !maghrib || !isha) continue;

    // The mosque congregation column is not the start of Fajr.
    const candidate = (f: string | null): FeedDayClocks | null => {
      if (!f) return null;
      const rowClocks = { fajr: f, sunrise, dhuhr, asr, maghrib, isha };
      return clocksValidPrayerDay(rowClocks) ? rowClocks : null;
    };
    const picked = candidate(suhurFajr);
    if (!picked) continue;
    if (days[dateKey]) throw new Error('Duplicate Kazan date ' + dateKey);
    days[dateKey] = picked;
  }

  const expected = dateKeysForYear(year);
  const missing = expected.filter((k) => !days[k]);
  if (missing.length) {
    throw new Error(`dumrt missing ${missing.length} days e.g. ${missing.slice(0, 5).join(',')}`);
  }
  return days;
}

export async function buildDumrtYear(spec: PlaceBuildSpec, year: number): Promise<PrayerYearFeed> {
  const url = await discoverWorkbook(year);
  const res = await fetch(url, { signal: AbortSignal.timeout(25000), redirect: 'error' });
  if (!res.ok) throw new Error(`dumrt HTTP ${res.status}`);
  const buffer = await res.arrayBuffer();
  const days = parseDumrtWorkbook(buffer, year, String(spec.params.sheetHint ?? 'Казань'));
  const feed = makeYearFeed({
    placeId: spec.placeId,
    sourceId: spec.sourceId,
    authority: spec.authority,
    timezone: spec.timezone,
    year,
    latitude: spec.latitude,
    longitude: spec.longitude,
    days,
  });
  const errors = validateYearFeed(feed);
  if (errors.length) throw new Error(`dumrt validate: ${errors.slice(0, 8).join('; ')}`);
  return feed;
}
