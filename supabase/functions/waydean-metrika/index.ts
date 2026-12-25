import postgres from 'npm:postgres@3.4.7';
import { names, periodFor, report } from './reports.mjs';

const origin = 'https://waydean.ru';
const clientId = '5f76d1b8ea8a482c817bec74f88324d5';
const headers = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'private, no-store',
};
const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, {
  prepare: false, max: 1, idle_timeout: 10, connect_timeout: 8, onnotice: () => {},
});
const reply = (status: number, value: object) => Response.json(value, {status, headers});
type Grant = { token: string; first: string; expires: number };

async function owner(req: Request) {
  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer ')) return null;
  const r = await fetch(Deno.env.get('SUPABASE_URL') + '/auth/v1/user', {
    headers: { Authorization: auth, apikey: Deno.env.get('SUPABASE_ANON_KEY')! },
    redirect: 'error', signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) return null;
  const user = await r.json();
  if (user.is_anonymous || user.role !== 'authenticated' || !user.id) return null;
  // A connection belongs only to the authenticated user. Never accept a UID from the request.
  return 'waydean:metrika:110287110:' + user.id;
}

async function store(key: string, grant: Grant) {
  const value = JSON.stringify(grant);
  await sql.begin(async db => {
    await db`select pg_advisory_xact_lock(hashtext(${key}))`;
    const [existing] = await db`select id from vault.secrets where name=${key}`;
    if (existing) await db`select vault.update_secret(${existing.id}::uuid, ${value}::text)`;
    else await db`select vault.create_secret(${value}::text, ${key}::text)`;
  });
}

async function exchange(code: string, verifier: string) {
  const result = await fetch('https://oauth.yandex.ru/token', {
    method: 'POST', signal: AbortSignal.timeout(15000), redirect: 'error',
    body: new URLSearchParams({grant_type:'authorization_code', client_id:clientId,
      code, code_verifier:verifier}),
  });
  if (!result.ok) return null;
  const data = await result.json();
  if (!data.access_token || (data.scope && data.scope.trim() !== 'metrika:read')) return null;
  // Check access to this specific counter before replacing a working connection.
  const info = await fetch('https://api-metrika.yandex.net/management/v1/counter/110287110', {
    headers: { Authorization: 'OAuth ' + data.access_token },
    redirect: 'error', signal: AbortSignal.timeout(12000),
  });
  if (!info.ok) return null;
  const { counter } = await info.json();
  if (String(counter?.id) !== '110287110') return null;
  const date = String(counter.create_time || '').slice(0,10);
  return {
    token: data.access_token,
    expires: data.expires_in ? Date.now() + Number(data.expires_in) * 1000 : 0,
    first: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '2026-06-01',
  };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, {headers, status:204});
  if (req.method !== 'POST' || req.headers.get('origin') !== origin) return reply(403,{error:'origin'});
  let stage = 'auth';
  try {
    const key = await owner(req);
    if (!key) return reply(401, {error:'signin'});
    const input = await req.json();
    if (input?.action === 'connect') {
      if (typeof input.code !== 'string' || !input.code || input.code.length > 1024 ||
        typeof input.verifier !== 'string' || !/^[\w-]{43}$/.test(input.verifier)) return reply(400,{error:'code'});
      stage = 'exchange';
      const grant = await exchange(input.code, input.verifier);
      if (!grant) return reply(200,{error:'denied'});
      stage = 'save';
      await store(key, grant);
      return reply(200,{connected:true});
    }
    stage = 'vault';
    if (input?.action === 'disconnect') {
      await sql`delete from vault.secrets where name=${key}`;
      return reply(200,{connected:false});
    }
    if (input?.action !== 'read') return reply(400,{error:'action'});
    const [row] = await sql`select decrypted_secret from vault.decrypted_secrets where name=${key}`;
    if (!row) return reply(200,{connected:false});
    const grant: Grant = JSON.parse(row.decrypted_secret);
    if (grant.expires && Date.now() >= grant.expires) return reply(200,{connected:false,error:'expired'});
    const period = periodFor(input, grant.first);
    if (!period) return reply(200,{error:'period',first:grant.first});
    const reports: Record<string,unknown> = {};
    let failed = false;
    stage = 'reports';
    for (const name of input.summary === true ? ['apk'] : names) {
      try {
        reports[name] = await report(name, period, grant.token, AbortSignal.timeout(12000));
      } catch (e) {
        const status = (e as Error).message;
        if (status === '401' || (name === 'totals' && status === '403')) {
          return reply(200,{connected:false,error:'expired'});
        }
        failed = true;
        if (status === '429') break;
      }
    }
    return reply(200,{connected:true, period, first:grant.first, reports, failed});
  } catch {
    // Never return or log upstream messages, codes, authorization headers or database errors.
    return reply(503,{error:stage});
  }
});
