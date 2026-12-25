(function (global) {
  'use strict';
  const COUNTER = '110287110';
  const traffic = 'ym:s:users,ym:s:visits,ym:s:pageviews,ym:s:bounceRate';
  const formats = {
    totals: { metrics: traffic },
    // Match the default Overview widget: last significant source across devices.
    sources: {
      dimensions: 'ym:s:<attribution>TrafficSource', attribution: 'cross_device_last_significant',
      metrics: traffic, sort: '-ym:s:visits', include_undefined: 'false',
    },
    downloads: {
      dimensions: 'ym:dl:downloadURL', metrics: 'ym:dl:downloads,ym:dl:users', sort: '-ym:dl:downloads',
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

  function dates(days, now = new Date()) {
    // The tag was installed in June 2026. Include the first month in full.
    const today = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(now);
    const start = new Date(today + 'T00:00:00Z');
    start.setUTCDate(start.getUTCDate() - days + 1);
    return { date1: days ? start.toISOString().slice(0, 10) : '2026-06-01', date2: today };
  }

  function table(name, json) {
    const size = formats[name].metrics.split(',').length;
    const valid = row => Array.isArray(row) && row.length === size &&
      row.every(value => value === null || Number.isFinite(value));
    if (!Array.isArray(json.data) || !valid(json.totals)) throw Error('format');
    const rows = [];
    for (const row of json.data) {
      if (!valid(row.metrics)) throw Error('format');
      const [first, second] = (row.dimensions || []).map(x => x?.name);
      let label = first || 'Без источника';
      if (name === 'actions') {
        if (first !== 'library' || !labels.has(second)) continue;
        label = labels.get(second);
      }
      if (name === 'sources') {
        rows.push([label, row.metrics[1]]);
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
    return { rows, totals: json.totals, sampled: json.sampled === true,
      partial: json.total_rows > json.data.length };
  }

  async function report(name, period, token, signal) {
    const url = new URL('https://api-metrika.yandex.net/stat/v1/data');
    url.search = new URLSearchParams({
      ids: COUNTER, ...period, lang: 'ru', accuracy: 'full', limit: '100', ...formats[name],
    });
    const res = await fetch(url, {
      signal, headers: { Authorization: 'OAuth ' + token },
      credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
    });
    if (!res.ok) throw Error(String(res.status));
    return table(name, await res.json());
  }

  global.WaydeanReports = Object.freeze({ dates, report, names: Object.keys(formats) });
})(window);
