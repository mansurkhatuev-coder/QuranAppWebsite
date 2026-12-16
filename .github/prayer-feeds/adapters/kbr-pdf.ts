import { createHash } from 'node:crypto';
import { fetchKbrPdf } from '../discovery.ts';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { FeedDayClocks, PlaceBuildSpec, PrayerYearFeed } from '../types.ts';
import { dateKeysForYear, makeYearFeed, normalizeClock, validateYearFeed } from '../validate.ts';


const MONTH_DAYS_NON_LEAP = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MONTH_DAYS_LEAP = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const ROW_RE =
  /(\d{1,2})\s+\S+\s+(\d{2}:\d{2})\s+(\d{2}:\d{2})\s+(\d{2}:\d{2})\s+(\d{2}:\d{2})\s+(\d{2}:\d{2})\s+(\d{2}:\d{2})/g;

function expectedDaysInMonth(year: number, month: number): number {
  const table = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? MONTH_DAYS_LEAP : MONTH_DAYS_NON_LEAP;
  return table[month - 1]!;
}

export async function extractPdfText(buffer: Uint8Array): Promise<string[]> {
  const doc = await getDocument({ data: buffer, useSystemFonts: true, isEvalSupported: false }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i += 1) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const text = content.items.map((item) => ('str' in item ? item.str : '')).join(' ');
    pages.push(text);
  }
  return pages;
}

/**
 * ДУМ КБР year PDF: one month per page, rows:
 * "4   Пт   04:03   05:33   12:15   15:51   18:38   20:22"
 * = fajr, shuruq, dhuhr, asr, maghrib, isha
 */
export function parseKbrPdfPages(pages: string[], year: number): Record<string, FeedDayClocks> {
  if (pages.length !== 12) {
    throw new Error(`kbr-pdf expected 12 pages, got ${pages.length}`);
  }
  if (!pages.some((p) => p.includes(String(year)))) {
    throw new Error(`kbr-pdf missing year ${year}`);
  }

  const days: Record<string, FeedDayClocks> = {};

  for (let month = 1; month <= 12; month += 1) {
    const text = pages[month - 1]!;
    const expected = expectedDaysInMonth(year, month);
    const matches = [...text.matchAll(ROW_RE)];
    if (matches.length !== expected) {
      throw new Error(`kbr-pdf month ${month}: got ${matches.length} rows, expected ${expected}`);
    }

    const seen = new Set<number>();
    for (const m of matches) {
      const day = Number(m[1]);
      if (!Number.isInteger(day) || day < 1 || day > expected || seen.has(day)) {
        throw new Error(`kbr-pdf month ${month}: bad day ${m[1]}`);
      }
      seen.add(day);
      const fajr = normalizeClock(m[2]!);
      const sunrise = normalizeClock(m[3]!);
      const dhuhr = normalizeClock(m[4]!);
      const asr = normalizeClock(m[5]!);
      const maghrib = normalizeClock(m[6]!);
      const isha = normalizeClock(m[7]!);
      if (!fajr || !sunrise || !dhuhr || !asr || !maghrib || !isha) {
        throw new Error(`kbr-pdf bad clocks ${year}-${month}-${day}`);
      }
      const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      days[dateKey] = { fajr, sunrise, dhuhr, asr, maghrib, isha };
    }
  }

  const missing = dateKeysForYear(year).filter((k) => !days[k]);
  if (missing.length) {
    throw new Error(`kbr-pdf missing ${missing.length} days e.g. ${missing.slice(0, 3).join(',')}`);
  }
  return days;
}

// The publisher's 2027 PDF uses a Type 3 font without Unicode mappings.
// Only the visually verified file may use this glyph map (normal and Friday bold).
export function decodeKbr2027(pages: string[]) {
  const glyphs = [38,59,37,62,63,85,60,39,64,61,24, 68,74,65,73,75,81,69,72,76,71,70];
  return pages.map((page, index) => {
    const digits = Array.from(page, c =>
      '0123456789:0123456789:'[glyphs.indexOf(c.charCodeAt(0))] ?? '').join('');
    if (!digits.startsWith(':2027')) throw new Error('Unrecognized KBR heading');
    let body = digits.slice(5);
    const lines = ['2027'];
    for (let d = 1; d <= expectedDaysInMonth(2027, index + 1); d++) {
      if (!body.startsWith(String(d))) throw new Error('Invalid KBR day sequence');
      body = body.slice(String(d).length);
      const clocks = body.slice(0, 30).match(/.{5}/g);
      if (clocks?.length !== 6) throw new Error('Incomplete KBR row');
      lines.push(d + ' | ' + clocks.join(' '));
      body = body.slice(30);
    }
    if (body) throw new Error('Extra KBR cells');
    return lines.join('\n');
  });
}

export async function buildKbrPdfYear(spec: PlaceBuildSpec, year: number): Promise<PrayerYearFeed> {
  const buffer = await fetchKbrPdf(year);
  const digest = createHash('sha256').update(buffer).digest('hex');
  const pages = await extractPdfText(buffer);
  const reviewed = year === 2027 && digest === '5ab83955a79b5c5777a3b4af83e38c93bfef5b24a46d1337259d7ed3b13f379d';
  const days = parseKbrPdfPages(reviewed ? decodeKbr2027(pages) : pages, year);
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
  if (errors.length) throw new Error(`kbr-pdf validate: ${errors.slice(0, 8).join('; ')}`);
  return feed;
}
