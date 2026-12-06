import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { assertBinding, normalizeServer } from '../installer/install.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
async function service(t, agentMode = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'norma-account-e2e-'));
  const configFile = path.join(dir, 'config.json');
  fs.writeFileSync(configFile, JSON.stringify({ bridgeToken: 'SYNTHETIC_LOCAL_SECRET', agentMode,
    cloudServer: 'https://example.invalid', cloudUserId: 'synthetic-cloud-user' }));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const child = spawn(process.execPath, ['server.mjs'], { cwd: root, windowsHide: true,
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', NORMA_BACKGROUND: '0', NORMA_LOG: '0',
      NORMA_DATA_DIR: path.join(dir, 'data'), NORMA_CONFIG: configFile, NORMA_CALDAV_DIR: path.join(dir, 'owner-calendar') },
    stdio: ['ignore', 'pipe', 'pipe'] });
  let output = ''; child.stderr.on('data', b => { output += b; });
  child.stdout.resume();
  t.after(async () => {
    if (child.exitCode === null) { const done = once(child, 'exit'); child.kill(); await done; }
    // Only the verified temporary test directory is removed.
    if (path.dirname(dir) === os.tmpdir() && path.basename(dir).startsWith('norma-account-e2e-')) fs.rmSync(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i++) {
    if (child.exitCode !== null) throw new Error(output || 'server exited');
    try { if ((await fetch(base + '/api/health')).ok) break; } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  async function api(route, { cookie = '', token = '', method = 'GET', body, headers = {} } = {}) {
    const res = await fetch(base + route, { method, headers: { 'content-type': 'application/json', cookie,
      ...(token ? { 'x-norma-upload-token': token } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data, cookie: res.headers.getSetCookie().map(c => c.split(';')[0]).join('; ') };
  }
  const owner = await api('/api/setup', { method: 'POST', body: { name: 'owner', password: 'synthetic-password' } });
  assert.equal(owner.status, 200, JSON.stringify(owner.data));
  return { api, base, owner, dir };
}

test('real HTTP: new accounts own calendars, habits, tasks, uploads, and device commands', async t => {
  const { api, owner, dir } = await service(t);
  assert.equal((await api('/api/agent/capabilities')).data.protocol, 2);
  const a = await api('/api/register', { method: 'POST', body: { name: 'account-a', password: 'password-a' } });
  const b = await api('/api/register', { method: 'POST', body: { name: 'account-b', password: 'password-b' } });
  assert.equal(a.status, 200); assert.equal(b.status, 200);
  const request = (account, route, method = 'GET', body) => api(route, { cookie: account.cookie, method, body });
  const event = await request(a, '/api/calendar/events', 'POST', { title: 'A private event', start: '2026-12-03T10:00', end: '2026-12-03T11:00' });
  assert.equal(event.status, 200, JSON.stringify(event.data));
  assert.equal((await request(a, '/api/calendar/events')).data.events[0].title, 'A private event');
  assert.deepEqual((await request(b, '/api/calendar/events')).data.events, []);
  assert.deepEqual((await request(owner, '/api/calendar/events')).data.events, []);
  assert.equal((await request(b, '/api/calendar/events?id=' + event.data.event.id, 'PATCH', { title: 'stolen' })).status, 404);
  assert.equal((await request(b, '/api/calendar/events?id=' + event.data.event.id, 'DELETE')).data.removed, 0);
  const subscription = (await request(a, '/api/calendar/subscribe')).data.url;
  const ics = await api(new URL(subscription).pathname + new URL(subscription).search);
  assert.equal(ics.status, 200); assert.match(ics.data, /A private event/);
  const habit = await request(a, '/api/habits', 'POST', { name: 'A habit' });
  assert.equal(habit.status, 200);
  assert.equal((await request(b, '/api/habits')).data.habits.length, 0);
  await request(a, '/api/tasks', 'POST', { title: 'A task' });
  assert.equal((await request(b, '/api/tasks')).data.tasks.length, 0);
  const tokenA = (await request(a, '/api/agent/token')).data.token;
  const tokenB = (await request(b, '/api/agent/token')).data.token;
  const reg = await api('/api/agent/device', { method: 'POST', token: tokenA, body: { device: { id: 'a-pc', name: 'A computer' } } });
  assert.equal(reg.data.user.id, a.data.user.id);
  const queued = await request(a, '/api/presence/board/open', 'POST', {});
  assert.equal(queued.status, 202);
  assert.equal((await api('/api/agent/commands', { token: tokenB })).data.commands.length, 0);
  const commands = (await api('/api/agent/commands', { token: tokenA })).data.commands;
  assert.equal(commands[0].type, 'board-open');
  assert.equal((await api('/api/agent/commands', { method: 'POST', token: tokenB, body: { id: commands[0].id, ok: true } })).status, 404);
  assert.equal((await api('/api/agent/commands', { method: 'POST', token: tokenA, body: { id: commands[0].id, ok: true } })).status, 200);
  const ingest = await api('/api/cloud/ingest', { method: 'POST', token: tokenA, body: {
    userId: b.data.user.id, device: { id: 'a-pc', wechat: { ok: true }, board: { ok: true, browserRunning: true } },
    chats: [{ name: 'A friend', preview: 'private A' }],
    events: [{ msgId: 'wx-test-a', id: 'synthetic', contact: 'A friend', content: 'Private A message', source: 'full' }],
  } });
  assert.equal(ingest.status, 200, JSON.stringify(ingest.data));
  const bridgeA = await request(a, '/api/bridge/status');
  assert.equal(bridgeA.data.inbox[0].content, 'Private A message');
  assert.equal(bridgeA.data.connected, true);
  assert.equal((await request(b, '/api/bridge/status')).data.inbox.length, 0);
  const presenceB = await request(b, '/api/presence');
  assert.equal(presenceB.data.adapters.find(x => x.key === 'wechat').status, 'offline');
  assert.ok(!JSON.stringify(presenceB.data).includes('A friend'));
  assert.equal((await request(a, '/api/bridge/db/sync', 'POST', {})).status, 202);
  assert.equal((await request(a, '/api/contacts/scan', 'POST', {})).status, 202);
  assert.equal((await request(a, '/api/bridge/select', 'POST', { chatId: bridgeA.data.chats[0].id })).status, 200);
  await request(a, '/api/calendar/events?id=' + event.data.event.id, 'DELETE');
  assert.equal((await request(a, '/api/calendar/events')).data.events.length, 0);
  assert.ok(fs.existsSync(path.join(dir, 'data', 'users', a.data.user.id, 'calendar')));
});

test('local Agent requires its own credential and redirects personal UI to the cloud', async t => {
  const { api, base } = await service(t, true);
  assert.equal((await api('/api/agent/local', { method: 'POST', body: { type: 'health' } })).status, 401);
  assert.equal((await api('/api/agent/local', { method: 'POST', headers: { 'x-bridge-token': 'SYNTHETIC_LOCAL_SECRET' }, body: { type: 'health' } })).status, 200);
  const page = await fetch(base, { redirect: 'manual' });
  assert.equal(page.status, 302);
  assert.equal(page.headers.get('location'), 'https://example.invalid/');
});

test('installer rejects account/server switches but permits the same bound account', () => {
  const old = { server: 'https://cloud.example', account: 'a', cloudUserId: 'id-a' };
  assert.doesNotThrow(() => assertBinding(old, 'https://cloud.example', { id: 'id-a', username: 'renamed-a' }));
  assert.throws(() => assertBinding(old, 'https://cloud.example', { id: 'id-b', username: 'b' }));
  assert.throws(() => assertBinding(old, 'https://other.example', { id: 'id-a', username: 'a' }));
  assert.throws(() => normalizeServer('http://public.example'));
  assert.equal(normalizeServer('http://127.0.0.1:19000/'), 'http://127.0.0.1:19000');
});
