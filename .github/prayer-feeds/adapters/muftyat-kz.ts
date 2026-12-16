import type { FeedDayClocks, PlaceBuildSpec, PrayerYearFeed } from '../types.ts';
import { makeYearFeed, normalizeClock, validateYearFeed } from '../validate.ts';

type KzRow = {
  date?: string;
  Date?: string;
  Fajr?: string;
  fajr?: string;
  Sunrise?: string;
  sunrise?: string;
  Dhuhr?: string;
  dhuhr?: string;
  Asr?: string;
  asr?: string;
  Maghrib?: string;
  maghrib?: string;
  Isha?: string;
  isha?: string;
};

function parseKzDate(raw: string, year: number): string | null {
  const iso = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso.startsWith(year + '-') ? iso : null;
  const m = iso.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (m) {
    const day = m[1];
    const month = m[2];
    const y = Number(m[3]);
    if (y !== year) return null;
    return `${y}-${month}-${day}`;
  }
  return null;
}

export async function buildMuftyatKzYear(spec: PlaceBuildSpec, year: number): Promise<PrayerYearFeed> {
  const lat = spec.latitude;
  const lon = spec.longitude;
  const urls = [
    `https://namaz.muftyat.kz/api/times/${year}/${lat}/${lon}`,
    `https://api.muftyat.kz/prayer-times/${year}/${lat}/${lon}`,
  ];

  let rows: KzRow[] | null = null;
  let lastErr = 'empty';
  for (const url of urls) {
    const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!res.ok) {
      lastErr = `HTTP ${res.status}`;
      continue;
    }
    const body = (await res.json()) as { success?: boolean; result?: KzRow[] };
    if (!Array.isArray(body.result) || body.result.length === 0) {
      lastErr = `empty result ${url}`;
      continue;
    }
    if (body.success === false) {
      lastErr = `success=false ${url}`;
      continue;
    }
    rows = body.result;
    break;
  }
  if (!rows) throw new Error(`muftyat-kz failed for ${spec.placeId}: ${lastErr}`);

  const days: Record<string, FeedDayClocks> = {};
  for (const row of rows) {
    const rawDate = row.date ?? row.Date;
    if (!rawDate) throw new Error('kz row missing date');
    const dateKey = parseKzDate(rawDate, year);
    if (!dateKey || days[dateKey]) throw new Error(`kz bad date ${rawDate}`);
    const fajr = normalizeClock(String(row.Fajr ?? row.fajr ?? ''));
    const sunrise = normalizeClock(String(row.Sunrise ?? row.sunrise ?? ''));
    const dhuhr = normalizeClock(String(row.Dhuhr ?? row.dhuhr ?? ''));
    const asr = normalizeClock(String(row.Asr ?? row.asr ?? ''));
    const maghrib = normalizeClock(String(row.Maghrib ?? row.maghrib ?? ''));
    const isha = normalizeClock(String(row.Isha ?? row.isha ?? ''));
    if (!fajr || !sunrise || !dhuhr || !asr || !maghrib || !isha) {
      throw new Error(`kz bad clocks ${dateKey}`);
    }
    days[dateKey] = { fajr, sunrise, dhuhr, asr, maghrib, isha };
  }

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
  if (errors.length) throw new Error(`muftyat validate ${spec.placeId}: ${errors.slice(0, 8).join('; ')}`);
  return feed;
}
