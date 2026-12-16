import type { FeedDayClocks, PlaceBuildSpec, PrayerYearFeed } from '../types.ts';
import { dateKeysForYear, makeYearFeed, normalizeClock, validateYearFeed } from '../validate.ts';

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * CDUM year pages contain 365/366 sequential rows:
 * "1 Чт. 6:37 8:57 12:35 14:21 16:09 18:22"
 * Mapped to calendar dates in order from Jan 1.
 * Reject pages that do not mention the requested year (stale scrape guard).
 */
export function parseCdumYearHtml(html: string, year: number, verifyWeekdays = false): Record<string, FeedDayClocks> {
  if (!html.includes(String(year))) {
    throw new Error(`cdum html missing year ${year}`);
  }
  const keys = dateKeysForYear(year);
  const trs = [...html.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((m) => m[0]);
  const rows: FeedDayClocks[] = [];

  for (const tr of trs) {
    const text = stripTags(tr);
    const times = [...text.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g)].map((m) => m[0]);
    if (times.length < 6) continue;
    if (!/^\d{1,2}\s/.test(text)) continue;
    if (verifyWeekdays) {
      const expected = ['Вс.', 'Пн.', 'Вт.', 'Ср.', 'Чт.', 'Пт.', 'Сб.'][
        new Date(Date.UTC(year, 0, rows.length + 1)).getUTCDay()
      ];
      if (text.split(' ')[1] !== expected) throw new Error('CDUM weekday mismatch at ' + keys[rows.length]);
    }
    const dayMatch = text.match(/^(\d{1,2})\s/);
    const clocks = times.slice(0, 6).map((t) => normalizeClock(t));
    if (clocks.some((c) => !c)) continue;
    rows.push({
      fajr: clocks[0]!,
      sunrise: clocks[1]!,
      dhuhr: clocks[2]!,
      asr: clocks[3]!,
      maghrib: clocks[4]!,
      isha: clocks[5]!,
      ...(dayMatch ? { _dom: Number(dayMatch[1]) } : {}),
    } as FeedDayClocks & { _dom?: number });
  }

  if (rows.length !== keys.length) {
    throw new Error(`cdum row count ${rows.length} != ${keys.length}`);
  }

  // Spot-check day-of-month vs assigned dateKey (catches shifted tables).
  for (let i = 0; i < keys.length; i += 1) {
    const assigned = Number(keys[i]!.slice(8, 10));
    const marked = (rows[i] as FeedDayClocks & { _dom?: number })._dom;
    if (marked != null && marked !== assigned) {
      throw new Error(`cdum day mismatch at ${keys[i]}: html=${marked} assigned=${assigned}`);
    }
  }

  const days: Record<string, FeedDayClocks> = {};
  for (let i = 0; i < keys.length; i += 1) {
    const { fajr, sunrise, dhuhr, asr, maghrib, isha } = rows[i]!;
    days[keys[i]!] = { fajr, sunrise, dhuhr, asr, maghrib, isha };
  }
  return days;
}

export async function buildCdumYear(spec: PlaceBuildSpec, year: number): Promise<PrayerYearFeed> {
  const url = String(spec.params.url);
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`cdum HTTP ${res.status} ${url}`);
  const html = await res.text();
  const city = spec.placeId === 'moscow_ru' ? 'Москва' : 'Санкт-Петербург';
  const label = new RegExp('>\\s*' + city + '\\s+' + year + '\\s*</a>', 'i');
  if (!label.test(html) || !html.includes('<title>' + city)) throw new Error('CDUM city/year not confirmed');
  const days = parseCdumYearHtml(html, year, true);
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
  if (errors.length) throw new Error(`cdum validate ${spec.placeId}: ${errors.slice(0, 8).join('; ')}`);
  return feed;
}
