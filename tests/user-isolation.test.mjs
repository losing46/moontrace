import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Execute production handlers against synthetic dependencies. Never start the
// server, read private data, contact a provider, or touch the live data directory.
const source = fs.readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');
function section(start, end) {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, `Missing source boundary: ${start}`);
  return source.slice(a, b);
}
const handler = section('async function handleApi(', '// ---------- 本地语音合成');
const toolPolicy = section('function chatToolAllowed(', 'async function handleApi(');
const serializer = section('function presencePublic(', 'function buildPresencePrompt(');
const uploader = section('async function uploadContactsToCloud(', 'function ownerAccount(');
const owner = { id: 'owner-test', role: 'owner', profile: {} };
const member = { id: 'member-test', role: 'member', profile: {} };

function context(actor = member, extra = {}) {
  const effects = [];
  const ctx = vm.createContext({
    accountDevices: { handle: async () => false, remote: () => false, telemetry: () => {}, presence: (_user, p) => p },
    requireUser: (_req, res) => {
      if (!actor) res.status = 401;
      return actor;
    },
    getSessionUser: () => actor,
    getUsers: () => [owner, member],
    uploadUser: () => actor,
    config: { priceOutputPeakPerM: 8 },
    sendJson: (_res, status, body) => ({ status, body }),
    sendError: (_res, status, error) => ({ status, error }),
    jsonBody: async req => req.body || {},
    wechatDbJson: async () => {
      effects.push('device-read');
      return { sessions: [{ name: 'OWNER_PRIVATE_CHAT', summary: 'PRIVATE' }] };
    },
    normalizeContactType: () => 'private',
    applyScannedChats: (user, chats) => ({ user: user.id, chats }),
    loadContacts: () => ({ items: [] }),
    scanContacts: async () => { effects.push('scan'); return {}; },
    saveContacts: () => effects.push('save-contacts'),
    loadBoardOpen: () => ({}),
    saveBoardOpen: () => effects.push('board-open'),
    startBoardCollect: () => { effects.push('collect'); return { started: true }; },
    ackPresenceResume: () => effects.push('ack'),
    localDateKey: () => '2026-12-02',
    nowIso: () => '2026-12-02T00:00:00Z',
    publicUser: u => u,
    loadModelSettings: () => ({}),
    saveModelSettings: () => effects.push('save-model'),
    modelKeyFor: () => '',
    saveConfig: () => effects.push('save-config'),
    billingPeriod: () => 'peak',
    ...extra,
  });
  vm.runInContext(toolPolicy + handler, ctx);
  return { ctx, effects };
}
async function request(ctx, pathname, method = 'POST', body = {}) {
  return ctx.handleApi({ method, headers: {}, body }, {}, pathname, new URL(`http://test${pathname}`));
}

for (const route of [
  '/api/bridge/db/sync', '/api/bridge/db/read', '/api/bridge/summarize',
  '/api/bridge/full', '/api/bridge/radar/scan', '/api/contacts/scan',
  '/api/presence/board/open', '/api/presence/board/collect',
  '/api/presence/resume/ack', '/api/cloud/catchup',
]) {
  test(`member cannot invoke owner capability: ${route}`, async () => {
    const { ctx, effects } = context();
    assert.equal((await request(ctx, route)).status, 403);
    assert.deepEqual(effects, []);
  });
}

test('owner can still sync the local WeChat session list', async () => {
  const { ctx, effects } = context(owner);
  const result = await request(ctx, '/api/bridge/db/sync');
  assert.equal(result.status, 200);
  assert.equal(result.body.chats[0].name, 'OWNER_PRIVATE_CHAT');
  assert.deepEqual(effects, ['device-read']);
});

test('anonymous local-device request stops before reading the device', async () => {
  const { ctx, effects } = context(null);
  const res = {};
  await ctx.handleApi({ method: 'POST' }, res, '/api/bridge/db/read', new URL('http://test'));
  assert.equal(res.status, 401);
  assert.deepEqual(effects, []);
});

test('members cannot change global pricing; owner still can', async () => {
  for (const actor of [member, owner]) {
    const { ctx } = context(actor);
    assert.equal((await request(ctx, '/api/settings', 'PUT', { priceOutputPeakPerM: 999 })).status, 200);
    assert.equal(ctx.config.priceOutputPeakPerM, actor === owner ? 999 : 8);
  }
});

// Run the actual dispatch branch, including an unsolicited model tool call.
// 现在有两段结构相同的工具分发（月鸣项目聊天在前、主聊天在后）。
// 按内容定位含 calendar_list 的那一段，避免新增一段就把测试指到别的房间。
function sectionContaining(start, end, needle) {
  let from = 0;
  for (;;) {
    const a = source.indexOf(start, from);
    const b = a < 0 ? -1 : source.indexOf(end, a + start.length);
    if (a < 0 || b <= a) throw new Error(`Missing source section containing: ${needle}`);
    const text = source.slice(a, b);
    if (text.includes(needle)) return text;
    from = a + start.length;
  }
}
const dispatch = sectionContaining('          const fn = call.function || {};', '          convo.push({ role:', "'calendar_list'");
for (const name of ['calendar_list', 'calendar_add', 'calendar_update', 'calendar_delete']) {
  test(`calendar tool resolves member's own storage: ${name}`, async () => {
    const calls = [];
    const { ctx } = context();
    ctx.user = member;
    ctx.call = { function: { name, arguments: '{"id":"event-1","title":"Mine"}' } };
    ctx.caldavList = actor => { calls.push(actor.id); return [{ id: 'event-1', title: 'MEMBER_EVENT', start: '2026-12-03' }]; };
    ctx.calendarEventFromBody = () => ({ id: 'event-1', title: 'Mine', start: '2026-12-03' });
    ctx.caldavSave = (_event, actor) => calls.push(actor.id);
    ctx.caldavRemove = (_id, actor) => { calls.push(actor.id); return true; };
    await vm.runInContext(`(async () => { ${dispatch}\nreturn output; })()`, ctx);
    assert.ok(calls.length > 0);
    assert.ok(calls.every(id => id === member.id));
  });
}
test('owner calendar tool still reads its calendar', async () => {
  const { ctx } = context(owner);
  ctx.user = owner;
  ctx.call = { function: { name: 'calendar_list', arguments: '{}' } };
  ctx.caldavList = () => [{ id: 'event-1', title: 'OWNER_EVENT', start: '2026-12-03' }];
  const result = await vm.runInContext(`(async () => { ${dispatch}\nreturn output; })()`, ctx);
  assert.match(result, /OWNER_EVENT/);
});

test('member presence contains neither shared resume nor cached owner coordinates', () => {
  const { ctx } = context(member, {
    normalizePresence: p => p,
    emptyPresence: () => ({ adapters: {}, lastResume: null }),
    weatherLocationFor: () => ({ lat: 10, lon: 20, label: 'MEMBER_LOCATION', source: 'manual' }),
    weatherCacheKey: loc => `${loc.lat},${loc.lon}`,
    weatherCache: { key: '30,40', at: 123, text: 'OWNER_WEATHER', location: { lat: 30, lon: 40 } },
    loadBoardOpen: () => { throw new Error('must not load owner browser state'); },
    loadSearchState: () => { throw new Error('must not load owner search state'); },
    PRESENCE_APPS: [],
  });
  vm.runInContext(serializer, ctx);
  const result = ctx.presencePublic({ adapters: {}, lastResume: 'OWNER_PRIVATE_RESUME' }, member);
  assert.equal(result.weather.lat, 10);
  assert.equal(result.weather.lon, 20);
  assert.equal(result.weather.text, '');
  assert.equal(result.resume, null);
  assert.ok(!JSON.stringify(result).includes('OWNER_'));
});

test('contacts upload never sends member data with owner credentials', async () => {
  const calls = [];
  const { ctx } = context(member, {
    __dirname: '/synthetic', path: { join: (...parts) => parts.join('/') },
    readJson: () => ({ token: 'LOCAL_AGENT_TOKEN' }),
    config: { cloudUploadToken: 'LEGACY_OWNER_TOKEN' },
    cloudApiBase: () => 'https://synthetic.invalid',
    fetch: async (_url, options) => { calls.push(options); return { ok: true }; },
  });
  vm.runInContext(uploader, ctx);
  assert.equal(await ctx.uploadContactsToCloud(member, { items: [] }), false);
  assert.equal(calls.length, 0);
  assert.equal(await ctx.uploadContactsToCloud(owner, { items: [] }), true);
  assert.equal(calls[0].headers['x-norma-upload-token'], 'LOCAL_AGENT_TOKEN');
  ctx.fetch = async () => ({ ok: false });
  assert.equal(await ctx.uploadContactsToCloud(owner, { items: [] }), false);
});

test('Agent uploads use token identity, ignoring a forged owner in the body', async () => {
  const a = { ...member, id: 'a', agentToken: 'token-a' };
  const b = { ...member, id: 'b', agentToken: 'token-b' };
  const writes = [];
  const { ctx } = context(null, {
    getUsers: () => [owner, a, b],
    ownerAccount: () => owner,
    config: { cloudUploadToken: 'legacy-owner' },
    loadUserData: () => ({ inbox: [], items: [] }),
    saveUserData: (user, name, data) => writes.push({ id: user.id, name, data }),
    saveBridgeFields: (user, data) => writes.push({ id: user.id, name: 'bridge.json', data }),
    setTimeout: () => {},
  });
  vm.runInContext(section('function uploadUser(', 'function ensureFullWatch('), ctx);
  for (const [token, expected] of [['token-a', 'a'], ['token-b', 'b'], ['legacy-owner', owner.id]]) {
    for (const route of ['/api/cloud/contacts', '/api/cloud/ingest']) {
      const result = await ctx.handleApi({
        method: 'POST', headers: { 'x-norma-upload-token': token },
        body: { owner: owner.id, userId: owner.id,
          items: [{ username: 'synthetic-contact' }],
          events: [{ id: 'event', msgId: 'synthetic-message', content: 'SYNTHETIC_ONLY' }],
        },
      }, {}, route, new URL('http://test'));
      assert.equal(result.status, 200);
      assert.equal(writes.at(-1).id, expected);
    }
  }
  const count = writes.length;
  const result = await ctx.handleApi({ method: 'POST', headers: { 'x-norma-upload-token': 'invalid' } }, {}, '/api/cloud/ingest', new URL('http://test'));
  assert.equal(result.status, 401);
  assert.equal(writes.length, count);
});

test('model provider receives only the current account key; missing member key stays offline', async () => {
  const calls = [];
  const { ctx } = context(member, {
    config: { deepseekApiKey: 'OWNER_KEY' },
    loadModelSettings: user => user.id === 'with-key' ? { key: 'MEMBER_KEY' } : {},
    fetch: async (_url, options) => {
      calls.push(options.headers.Authorization);
      return { ok: true, json: async () => ({ choices: [{ message: { content: 'synthetic reply' } }] }) };
    },
  });
  vm.runInContext(section('async function callDeepSeek(', '// ---------- Token /'), ctx);
  assert.equal((await ctx.callDeepSeek([], { user: member })).mode, 'offline');
  assert.equal(calls.length, 0);
  await ctx.callDeepSeek([], { user: { ...member, id: 'with-key' } });
  await ctx.callDeepSeek([], { user: owner });
  assert.deepEqual(calls, ['Bearer MEMBER_KEY', 'Bearer OWNER_KEY']);
});
