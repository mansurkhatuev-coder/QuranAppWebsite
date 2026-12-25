import test from 'node:test';
import { strict as assert } from 'node:assert';
import { dates, report, periodFor } from './reports.mjs';

function reports(fetch) {
  return {dates, report: (name, period, token) => report(name, period, token, undefined, fetch)};
}

test('date range includes today in Moscow, spans the year and covers the tag installation', () => {
  const { dates } = reports();
  const now = new Date('2026-12-31T21:05:00Z');
  assert.equal(dates(1, now).date1, '2027-01-01');
  assert.equal(dates(7, now).date1, '2026-12-26');
  assert.equal(dates(0, now).date1, '2026-06-01');
});

test('the file report takes unique visitors from Yandex totals instead of adding rows', async () => {
  const api = reports(async (url, opts) => {
    assert.equal(url.origin, 'https://api-metrika.yandex.net');
    assert.equal(url.searchParams.get('ids'), '110287110');
    assert.equal(url.searchParams.get('filters'), "ym:dl:downloadURL=@'/developers/files/'");
    assert.equal(opts.credentials, 'omit');
    assert.equal(opts.cache, 'no-store');
    return Response.json({totals: [8,3], data: ['azkar.json','waydean.zip'].map(name =>
      ({dimensions:[{name: 'https://waydean.ru/developers/files/' + name}], metrics:[4,3]}))});
  });
  const result = await api.report('files', api.dates(7), '');
  assert.equal(result.totals[1], 3);
  assert.equal(result.rows[0][0], 'azkar.json');
  assert.equal(result.rows.length, 2);
});

test('actions retain only named library parameters', async () => {
  const api = reports(async () => Response.json({totals:[10,5], data:
    [['library','reader'], ['library','copy_prompt'], ['other','reader'], ['library','unrecognized']]
      .map(row => ({dimensions:row.map(name=>({name})),metrics:[2,1]}))}));
  const result = await api.report('actions', api.dates(30), '');
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0][0], 'Открыли цветные азкары');
  assert.equal(result.rows[1][0], 'Скопировали промпт');
});

test('errors and absent metrics never produce zeros', async () => {
  for (const status of [401,403,429,503]) {
    const api = reports(async () => new Response(null, {status}));
    await assert.rejects(api.report('totals', {}, ''), new RegExp(String(status)));
  }
  await assert.rejects(reports(async () => Response.json({})).report('totals', {}, ''), /format/);
});

test('source report uses its own totals and only the visit column per traffic source', async () => {
  const api = reports(async url => {
    assert.equal(url.searchParams.get('attribution'), 'cross_device_last_significant');
    assert.equal(url.searchParams.get('include_undefined'), 'false');
    return Response.json({totals:[16,19,30,42.33], data:[
      {dimensions:[{name:'Прямые заходы'}], metrics:[10,13,16,50]},
      {dimensions:[{name:'Поиск'}], metrics:[6,6,14,30]},
    ]});
  });
  const result = await api.report('sources', api.dates(7), '');
  assert.equal(result.totals[1], 19);
  assert.equal(result.rows[0][1], 13);
  assert.equal(result.rows[0].length, 2);
});

test('site-wide downloads include store links without exposing query parameters', async () => {
  const api = reports(async url => {
    assert.equal(url.searchParams.has('filters'), false);
    return Response.json({totals:[1,1],data:[{
      dimensions:[{name:'https://example.com/releases/v1/app.apk?query=ignored'}], metrics:[1,1],
    }]});
  });
  const result = await api.report('downloads', api.dates(7), '');
  assert.equal(result.rows[0][0], 'v1/app.apk');
});

test('custom periods reject out-of-range dates and arbitrary query parameters', () => {
  const select = input => periodFor(input, '2026-06-30', new Date('2026-12-25T10:00:00Z'));
  const span = { date1: '2026-11-01', date2: '2026-11-30' };
  const query = {days:'custom',...span};
  assert.deepEqual(select({...query,ids:999,filters:'ignore'}),span);
  for (const change of [{days:800},{date1:'2026-11-31'},{date1:'2026-06-29'},{date2:'2026-10-28'},{date2:'2026-12-26'}]) {
    assert.equal(select({...query,...change}), null);
  }
  assert.equal(select({days:0}).date1,'2026-06-30');
});
test('date breakdown preserves deduplicated visitor totals and finds the first nonempty day', async () => {
  const api = reports(async () => Response.json({totals:[2,4,9,25],data:[
    {dimensions:[{name:'2026-06-30'}],metrics:[0,0,0,null]},
    {dimensions:[{name:'2026-07-01'}],metrics:[2,2,4,50]},
    {dimensions:[{name:'2026-07-02'}],metrics:[2,2,5,0]},
  ]}));
  const value = await api.report('totals', {}, '');
  assert.equal(value.firstVisit,'2026-07-01');
  assert.equal(value.totals[0],2);
});

test('download timeline returns timestamp, filename and count without query strings', async () => {
  const api = reports(async url => {
    assert.equal(url.searchParams.get('sort'), '-ym:dl:dateTime');
    return Response.json({totals:[2],data:[{
      dimensions:[{name:'2026-11-03 14:15:16'},{name:'https://example.com/v3/a.apk?query=ignored'}], metrics:[2],
    }]});
  });
  const result = await api.report('timeline', api.dates(7), '');
  assert.deepEqual(result.rows[0],['2026-11-03 14:15:16','v3/a.apk',2]);
});
