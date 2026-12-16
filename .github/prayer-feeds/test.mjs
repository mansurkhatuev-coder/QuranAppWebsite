import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { candidate, file, year, encode, publish, checkJanuary } from './calendars.mjs';
import { dateKeysForYear } from './validate.ts';
import { PLACES } from './places.ts';
import { yearLink } from './discovery.ts';

const sample = JSON.parse(readFileSync(file('kazan_ru',2027),'utf8'));
const row = sample.days['2027-01-01'];
assert.equal(row.fajr,'05:53');
assert.equal(sample.days['2027-05-05'].fajr,'00:00');
const index = 'https://dumrt.ru/ru/help-info/prayertime/';
assert.throws(()=>yearLink('<a href="https://example.org/2027.xlsx">',index,/2027[.]xlsx$/));
const january = { city:'grozny', year, month:1, data:dateKeysForYear(year).slice(0,31)
  .map(date=>({date,...row,dhuha:'08:40',dhuha_end:'11:00'})) };
assert.ok(checkJanuary(january,year));
assert.ok(!checkJanuary(january,year+1));
january.data[2].date = january.data[1].date;
assert.ok(!checkJanuary(january,year));

const root=process.cwd();
const dir=mkdtempSync(join(tmpdir(),'annual-calendars-'));
try {
  process.chdir(dir);
  const feed={...sample,year,days:Object.fromEntries(dateKeysForYear(year).map(date=>[date,row]))};
  assert.throws(()=>candidate({...feed,days:{}}));
  assert.throws(()=>candidate({...feed,year:year-1}));
  assert.throws(()=>candidate({...feed,placeId:'../invalid'}));
  assert.throws(()=>candidate({...feed,timezone:'UTC'}));
  assert.throws(()=>candidate({...feed,...PLACES.find(p=>p.placeId==='vladikavkaz_ru')}));
  const dest=file(feed.placeId,year);
  assert.throws(()=>publish(encode([feed,{...feed,authority:'wrong'}])));
  assert.ok(!existsSync(dest));
  publish(encode([feed]));
  assert.deepEqual(JSON.parse(readFileSync(dest,'utf8')).days,feed.days);
  assert.throws(()=>publish(encode([feed])));
  assert.throws(()=>candidate({...feed,year:year+1,days:Object.fromEntries(dateKeysForYear(year+1).map(d=>[d,row]))}));
} finally {
  process.chdir(root);
  rmSync(dir,{recursive:true,force:true});
}
console.log('Annual calendar validation and isolated write OK');
