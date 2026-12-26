import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

// Run the actual handler with in-memory Supabase and GitHub responses.
function server(editor = true) {
  let handler;
  let sha = 'initial';
  let enabled = false;
  const writes = [];
  const client = {
    auth: { getUser: () => ({ data: { user: { id: 'editor' } } }) },
    from(table) {
      assert.equal(table, 'azkar_tajweed_admins');
      return this;
    },
    select() { return this; },
    eq() { return this; },
    maybeSingle: () => ({ data: editor ? { user_id: 'editor' } : null }),
  };
  const code = read('../supabase/functions/publish-content/index.ts').replace(/^import .*$/gm, '');
  runInNewContext(stripTypeScriptTypes(code), {
    Deno: { serve: fn => { handler = fn; }, env: { get: () => 'test' } },
    createClient: () => client, readPublishBody: req => req.json(),
    Response, atob, btoa, TajweedPublishError: class extends Error {},
    fetch: async (url, options) => {
      assert.ok(url.endsWith('/contents/data/ring-catalog.json'));
      if (options.method === 'PUT') {
        const body = JSON.parse(options.body);
        assert.equal(body.sha, sha);
        const config = JSON.parse(atob(body.content));
        assert.deepEqual(Object.keys(config), ['enabled']);
        enabled = config.enabled;
        writes.push(enabled);
        sha = String(writes.length);
        return Response.json({ content: { sha } });
      }
      return Response.json({ sha, content: btoa(JSON.stringify({ enabled })) });
    },
  });
  const post = body => handler(new Request('https://example.test', {
    method: 'POST', headers: { Authorization: 'test' }, body: JSON.stringify(body),
  }));
  return { post, writes };
}

function panel(api, origin = 'https://waydean.ru') {
  const status = {};
  const button = { addEventListener(name, fn) { this[name] = fn; } };
  const window = {
    AdminV2Runtime: { isProduction: true },
    AdminSupabase: { publishContent: async body => {
      const response = await api.post(body);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      return data;
    } },
  };
  runInNewContext(read('./ring-catalog.js'), {
    window, location: { origin, pathname: '/admin-v2/' },
    document: { getElementById: id => id.endsWith('toggle') ? button : status },
  });
  return { button, status, load: window.RingCatalogControl.load };
}

test('both panels load the control and the public setting is a boolean', () => {
  for (const path of ['./index.html', '../admin-v2/index.html']) {
    const html = read(path);
    assert.match(html, /id="ring-catalog-toggle"/);
    assert.match(html, /ring-catalog\.js\?/);
  }
  assert.equal(typeof JSON.parse(read('../data/ring-catalog.json')).enabled, 'boolean');
});

test('editor can switch both ways, stale tabs must reload, double click writes once', async () => {
  const api = server();
  const first = panel(api);
  const stale = panel(api);
  await Promise.all([first.load(), stale.load()]);
  assert.equal(first.status.textContent, 'Выключен');
  first.button.click();
  first.button.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(first.status.textContent, /^Включён/);
  stale.button.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(stale.button.textContent, 'Проверить ещё раз');
  stale.button.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(stale.status.textContent, 'Включён');
  first.button.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(api.writes, [true, false]);
  assert.match(first.status.textContent, /^Выключен/);
});

test('preview, missing access, invalid flags and mixed publications cannot write', async () => {
  const preview = panel({ post: assert.fail }, 'http://localhost');
  await preview.load();
  assert.equal(preview.button.disabled, true);
  const ringCatalog = { action: 'set', enabled: true, expectedSha: 'initial' };
  assert.equal((await server(false).post({ ringCatalog })).status, 403);
  const api = server();
  assert.equal((await api.post({ ringCatalog, appRelease: {} })).status, 400);
  assert.equal((await api.post({ ringCatalog: { ...ringCatalog, enabled: 'false' } })).status, 400);
  assert.deepEqual(api.writes, []);
});
