const COUNTER = '110287110';
const traffic = 'ym:s:users,ym:s:visits,ym:s:pageviews,ym:s:bounceRate';
const formats = {
  totals: { metrics: traffic, dimensions: 'ym:s:date', sort: 'ym:s:date', limit: '10000' },
  // Match the default Overview widget: last significant source across devices.
  sources: {
    dimensions: 'ym:s:<attribution>TrafficSource', attribution: 'cross_device_last_significant',
    metrics: traffic, sort: '-ym:s:visits', include_undefined: 'false',
  },
  downloads: {
    dimensions: 'ym:dl:downloadURL', metrics: 'ym:dl:downloads,ym:dl:users', sort: '-ym:dl:downloads',
  },
  apk: {
    metrics: 'ym:dl:downloads,ym:dl:users', filters: "ym:dl:downloadURL=@'.apk'",
  },
  timeline: {
    dimensions: 'ym:dl:dateTime,ym:dl:downloadURL', metrics: 'ym:dl:downloads', sort: '-ym:dl:dateTime',
  },
  files: {
    dimensions: 'ym:dl:downloadURL', metrics: 'ym:dl:downloads,ym:dl:users',
    filters: "ym:dl:downloadURL=@'/developers/files/'", sort: '-ym:dl:downloads',
  },
  actions: {
    dimensions: 'ym:s:paramsLevel1,ym:s:paramsLevel2', metrics: 'ym:s:visits,ym:s:users',
    filters: "ym:s:paramsLevel1=='library'", sort: '-ym:s:visits',
  },
};
const labels = new Map(Object.entries({
  open: 'Открыли раздел', download: 'Нажали «Скачать»', reader: 'Открыли цветные азкары',
  explain: 'Открыли пояснения', code: 'Открыли код', copy_code: 'Скопировали код',
  copy_prompt: 'Скопировали промпт', copy_example: 'Скопировали пример',
  copy_manual: 'Перешли к ручному копированию', guide: 'Перешли к инструкции',
  version_unavailable: 'Не удалось проверить версию', version_mismatch: 'Версии разошлись',
}));

export function dates(days, now = new Date(), first = "2026-06-01") {
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  const start = new Date(today + 'T00:00:00Z');
  start.setUTCDate(start.getUTCDate() - days + 1);
  return { date1: days ? start.toISOString().slice(0, 10) : first, date2: today };
}

function table(name, json) {
  const size = formats[name].metrics.split(',').length;
  const valid = row => Array.isArray(row) && row.length === size &&
    row.every(value => value === null || Number.isFinite(value));
  if (!Array.isArray(json.data) || !valid(json.totals)) throw Error('format');
  const rows = [];
  let firstVisit = null;
  for (const row of json.data) {
    if (!valid(row.metrics)) throw Error('format');
    const [first, second] = (row.dimensions || []).map(x => x?.name);
    if (name === 'totals' && !firstVisit && row.metrics[1] > 0 && /^\d{4}-\d{2}-\d{2}$/.test(first)) firstVisit = first;
    let label = first || 'Без источника';
    if (name === 'actions') {
      if (first !== 'library' || !labels.has(second)) continue;
      label = labels.get(second);
    }
    if (name === 'sources') {
      rows.push([label, row.metrics[1]]);
      continue;
    }
    if (name === 'timeline') {
      const path = new URL(second, 'https://waydean.ru').pathname;
      const file = path.split('/').slice(-2).join('/') || 'Файл';
      rows.push([first, file, row.metrics[0]]);
      continue;
    }
    if (name === 'downloads') {
      const path = new URL(first, 'https://waydean.ru').pathname;
      label = path.split('/').slice(-2).join('/') || 'Файл';
    }
    if (name === 'files') {
      const path = new URL(first, 'https://waydean.ru').pathname;
      if (!path.startsWith('/developers/files/')) continue;
      label = path.slice('/developers/files/'.length);
    }
    if (name !== 'totals') rows.push([label, ...row.metrics]);
  }
  return { rows, firstVisit, totals: json.totals, sampled: json.sampled === true,
    partial: json.total_rows > json.data.length };
}

export async function report(name, period, token, signal, request = fetch) {
  const url = new URL('https://api-metrika.yandex.net/stat/v1/data');
  url.search = new URLSearchParams({
    ids: COUNTER, ...period, lang: 'ru', accuracy: 'full', limit: '100', ...formats[name],
  });
  const res = await request(url, {
    signal, headers: { Authorization: 'OAuth ' + token },
    credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
  });
  if (!res.ok) throw Error(String(res.status));
  return table(name, await res.json());
}

export const names = Object.keys(formats);
export function periodFor(input, first, now = new Date()) {
  const full = dates(0, now, first);
  if (input.days === 'custom') {
    const { date1, date2 } = input;
    const valid = date => typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date) &&
      Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
    if (!valid(date1) || !valid(date2) || date1 > date2 || date2 > full.date2 || date1 < first) return null;
    return { date1, date2 };
  }
  if (![0, 1, 7, 30, 90, 365].includes(input.days)) return null;
  const period = dates(input.days, now, first);
  if (period.date1 < first) period.date1 = first;
  return period;
}
