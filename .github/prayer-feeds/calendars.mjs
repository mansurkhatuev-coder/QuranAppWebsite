import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { PLACES } from './places.ts';
import { validateYearFeed, dateKeysForYear, clocksStrictlyIncreasing, isHhMm } from './validate.ts';

export const [year, month, day] = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date()).split('-').map(Number);
export const years = [year, year + 1];
export const file = (id, y) => 'data/prayer-feeds/' + y + '/' + id + '.json';
const clocks = ['fajr','sunrise','dhuhr','asr','maghrib','isha'];
const fields = ['placeId','authority','sourceId','timezone','latitude','longitude'];
export function validate(raw, spec, y) {
  if (!spec || raw.year !== y || fields.some(k => raw[k] !== spec[k]) ||
      raw.schemaVersion !== 1 || typeof raw.generatedAt !== 'string' ||
      !Number.isFinite(Date.parse(raw.generatedAt)) || validateYearFeed(raw).length) {
    throw Error('Wrong source, year, timezone or incomplete timetable');
  }
  // Only trusted metadata and six normalized time fields may reach Pages.
  const feed = { schemaVersion: 1, generatedAt: new Date(raw.generatedAt).toISOString(),
    ...Object.fromEntries(fields.map(k => [k,spec[k]])), year:y, days:{} };
  for (const date of dateKeysForYear(y)) {
    feed.days[date] = Object.fromEntries(clocks.map(k => [k,raw.days[date][k]]));
  }
  return feed;
}

export function candidate(raw) {
  const spec = PLACES.find(p => p.placeId === raw.placeId);
  if (!spec || spec.adapter === 'vladikavkaz-ocr' || !years.includes(raw.year)) throw Error('Outside auto-publish scope');
  const feed = validate(raw,spec,raw.year);
  if (existsSync(file(feed.placeId, feed.year))) throw Error('Refusing to overwrite an existing calendar');
  const previous = file(feed.placeId,feed.year-1);
  if (existsSync(previous)) {
    const days = JSON.parse(readFileSync(previous,'utf8')).days;
    const matched = Object.entries(feed.days).every(([date,row]) => {
      const old = days[(feed.year-1)+date.slice(4)];
      return date.endsWith('-02-29') || clocks.every(k => old?.[k] === row[k]);
    });
    if (matched) throw Error('Identical to previous year, manual verification needed');
  }
  return feed;
}

export function checkJanuary(data,y) {
  if (data?.city !== 'grozny' || data.year !== y || data.month !== 1 ||
      !Array.isArray(data.data) || data.data.length !== 31) return false;
  const dates = new Set(dateKeysForYear(y).slice(0,31));
  return data.data.every(row => {
    const times = ['fajr','sunrise','dhuha','dhuha_end','dhuhr','asr','maghrib','isha'].map(k => row[k]);
    return dates.delete(row.date) && times.every(isHhMm) && clocksStrictlyIncreasing(times);
  });
}

export function encode(feeds) {
  return gzipSync(JSON.stringify(feeds)).toString('base64');
}

export function publish(encoded) {
  const rows = JSON.parse(gunzipSync(Buffer.from(encoded,'base64'), {maxOutputLength: 1_000_000}));
  if (!Array.isArray(rows) || !rows.length || rows.length > 20) throw Error('Invalid batch');
  const validated = rows.map(candidate);
  for (const feed of validated) {
    const dest = file(feed.placeId,feed.year);
    mkdirSync(dirname(dest),{recursive:true});
    writeFileSync(dest,JSON.stringify(feed)+'\n',{flag:'wx'});
    console.log(dest);
  }
}
