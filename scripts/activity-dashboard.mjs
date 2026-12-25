import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(file, 'utf8').replaceAll('\r','');
const op = process.env.OPERATION;
async function query(sql) {
  const response = await fetch('https://api.supabase.com/v1/projects/rivjkiksknnesahrvamf/database/query', {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(105000),
    headers:{ 'Content-Type':'application/json','User-Agent':'Mozilla/5.0 (compatible; WaydeanDashboard/1.0; +https://waydean.ru)',
      Authorization:'Bearer ' + process.env.SUPABASE_ACCESS_TOKEN },
    body:JSON.stringify({query:sql}),
  });
  const result = await response.json().catch(()=>null);
  if (!response.ok || !Array.isArray(result)) {
    const msg = String(result?.message || '');
    const code = msg.match(/(?:ERROR:|SQLSTATE)\s*([0-9A-Z]{5})\b/)?.[1] || '';
    const kind = msg.match(/statement timeout|permission denied|lock timeout|mismatch [a-z_]+|unexpected dashboard|syntax error|ambiguous|does not exist|not supported/i)?.[0] || '';
    throw Error('Database operation failed: HTTP '+response.status+' '+code+' '+kind);
  }
  return result;
}

// Never emit row data, SQL bodies, upstream errors or tokens in public Actions logs.
const [meta] = await query(`select prosrc,prosecdef,provolatile,
  (select count(*) from pg_indexes where schemaname='public' and tablename='analytics_events') as indexes,
  exists(select from pg_trigger where tgrelid='public.analytics_events'::regclass
    and tgname='analytics_events_upsert_installation_trg' and tgenabled in ('O','A')) as registry_trigger,
  (select case when reltuples<100000 then 'small' when reltuples<1000000 then 'medium'
    when reltuples<5000000 then 'large' else 'xl' end from pg_class where oid='public.analytics_events'::regclass) as volume,
  (select count(*) from public.analytics_daily where day>=current_date-29) as recent_buckets,
  (select count(*) from pg_extension where extname='pg_cron') as cron
from pg_proc where oid='public.analytics_dashboard(integer)'::regprocedure`);
const {prosrc,...flags} = meta;
const normalize = sql => sql.replaceAll('\r','').trim();
const matches = file => normalize(read(file).split('as $$')[1].split('$$;')[0]) === normalize(prosrc);
const previous = matches('admin/supabase-migration-analytics-full-history.sql');
console.log('Dashboard metadata', JSON.stringify({...flags,previous,coverage:prosrc.includes('series_coverage'),
  refresh:prosrc.includes('refresh_analytics_daily'),eventScans:prosrc.split('analytics_events').length-1,
  details:prosrc.includes('course_funnel'),hasMonthly:prosrc.includes('month')}));
if (op === 'inspect') process.exit(0);
if (!['migrate','verify'].includes(op) || flags.prosecdef) throw Error('Unexpected dashboard');
const file = 'scripts/activity-dashboard.sql';
if (op === 'migrate' && !matches(file)) {
  const groupedVersion = createHash('sha256').update(normalize(prosrc)).digest('hex') === '0d27d68eea01fe5cd2664f912cab498580e78f4fc883f480b4bda0c8a86fbf88';
  const cachedVersion = createHash('sha256').update(normalize(prosrc)).digest('hex') === 'd7932759b0e80cf3a6f1e381eb6984e6840f2234cf2f6747dd48c9801ed3c98f';
  if (!previous && !groupedVersion && !cachedVersion) throw Error('Unexpected dashboard revision');
  const migration = read(file);
  const marker = 'create or replace function public.analytics_dashboard(';
  if (!migration.includes(marker)) throw Error('Missing dashboard definition');
  await query(cachedVersion ? "begin; set local lock_timeout='2s';\n" + migration.slice(migration.indexOf(marker)) : migration);
}
if (!matches(file) && op === 'verify') throw Error('Unexpected dashboard revision');
for (const days of [7,30,0]) {
  const start = Date.now();
  const result = await query(read('scripts/activity-dashboard-verify.sql').replaceAll('/*DAYS*/',String(days)));
  if (result[0]?.verified !== true) throw Error('Dashboard totals mismatch for '+days);
  console.log('Verified period',days,'RPC ms',Number(result[0].rpc_ms),'incl. reference ms',Date.now()-start);
}
