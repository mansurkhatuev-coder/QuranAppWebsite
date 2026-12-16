import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { PLACES } from './places.ts';
import { checkOssetia } from './discovery.ts';
import { candidate, checkJanuary, day, encode, file, month, validate, year, years } from './calendars.mjs';

let installed = false;
function installParsers() {
  if (installed) return;
  execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm',
    ['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--fetch-retries=1'], {
      cwd: import.meta.dirname, timeout: 90000, stdio: 'ignore', shell: process.platform === 'win32',
    });
  installed = true;
}

async function load(spec,y) {
  switch (spec.adapter) {
    case 'cdum-html': return (await import('./adapters/cdum-html.ts')).buildCdumYear(spec,y);
    case 'muftyat-kz': return (await import('./adapters/muftyat-kz.ts')).buildMuftyatKzYear(spec,y);
    case 'dumrt-xlsx':
      installParsers();
      return (await import('./adapters/dumrt-xlsx.ts')).buildDumrtYear(spec,y);
    case 'kbr-pdf':
      installParsers();
      return (await import('./adapters/kbr-pdf.ts')).buildKbrPdfYear(spec,y);
    case 'vladikavkaz-ocr': return checkOssetia(spec,y);
    default: throw Error('Unsupported calendar');
  }
}

const fresh = [], missing = [], errors = [];
const deadline = month === 12 && [1,15,25,30,31].includes(day);
const checkDue = (y) => y === year || deadline;
function report(id,y,reason,critical) {
  const item = id+' '+y+' — '+reason;
  missing.push(item);
  if (critical) errors.push(item);
}

for (const y of years) {
  for (const spec of PLACES) {
    const path = file(spec.placeId,y);
    const exists = existsSync(path);
    try {
      if (exists) {
        validate(JSON.parse(readFileSync(path,'utf8')),spec,y);
        continue;
      }
      const result = await load(spec,y);
      fresh.push(candidate(validate(result,spec,y)));
    } catch (e) {
      const scan = e.message.startsWith('Scanned calendar');
      const pending = /CDUM city.year not confirmed|found 0$|dated PDF link unavailable|HTTP 404|empty result/.test(e.message);
      const reason = exists ? 'invalid stored data' : scan ? 'PDF requires manual review' :
        pending ? 'not yet available' : 'source unavailable or validation failed';
      report(spec.placeId,y,reason,exists || checkDue(y) || (scan && day % 7 === 1));
    }
  }
}

// Chechnya stays on the app's separate monthly API. Do not mirror it into annual feeds.
for (const y of month === 1 ? [year,year+1] : [year+1]) {
  try {
    const r = await fetch('https://assolat.ru/api/namaz/'+y+'/1?city=grozny',{signal:AbortSignal.timeout(12000)});
    if (!r.ok || !checkJanuary(await r.json(),y)) throw Error('missing');
  } catch {
    report('Assolat / Grozny',y,'January unavailable or invalid',checkDue(y));
  }
}
const summary = ['Annual calendars added: '+fresh.length,...fresh.map(f=>file(f.placeId,f.year)),...missing].join('\n');
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary.replaceAll('\n','  \n')+'\n');
if (process.env.GITHUB_OUTPUT) {
  const output = 'alerts='+errors.length+'\n'+(fresh.length ? 'batch='+encode(fresh)+'\n' : '');
  appendFileSync(process.env.GITHUB_OUTPUT,output);
} else if (errors.length) process.exitCode = 1;
