// User-owned device queues. No request field may choose the destination user.
export function createAccountDevices(d) {
  const types = new Set(['board-open', 'board-collect', 'contacts-scan', 'wechat-sync', 'bridge-config']);
  const read = user => d.load(user, 'agent.json', { commands: [] });
  const save = (user, state) => d.save(user, 'agent.json', state);
  const remote = user => Boolean(user && !d.config().agentMode && (user.role !== 'owner' || read(user).registered));
  function queue(user, type, payload = {}) {
    if (!types.has(type)) throw new Error('Unsupported device command');
    const state = read(user);
    const now = Date.now();
    state.commands = (state.commands || []).filter(c => c.expiresAt > now && !c.finishedAt);
    const existing = state.commands.find(c => c.type === type && JSON.stringify(c.payload) === JSON.stringify(payload));
    if (existing) return existing;
    if (state.commands.length >= 50) throw new Error('设备待执行操作过多，请等待电脑上线');
    const command = { id: d.id('cmd'), type, payload, createdAt: d.now(), expiresAt: now + 15 * 60 * 1000 };
    state.commands.push(command);
    save(user, state);
    return command;
  }
  function telemetry(user, raw) {
    if (!raw || typeof raw !== 'object') return;
    const state = read(user);
    state.registered = true;
    state.lastSeenAt = d.now();
    state.device = {
      id: String(raw.id || '').slice(0, 100), name: String(raw.name || '我的电脑').slice(0, 100),
      wechat: { ok: raw.wechat?.ok === true, error: String(raw.wechat?.error || '').slice(0, 300) },
      board: { ok: raw.board?.ok === true, error: String(raw.board?.error || '').slice(0, 300),
        browserRunning: raw.board?.browserRunning === true, lastRunAt: String(raw.board?.lastRunAt || '').slice(0, 40) },
    };
    save(user, state);
  }
  function presence(user, base) {
    if (!remote(user)) return base;
    const state = read(user), dev = state.device || {};
    const online = Date.now() - Date.parse(state.lastSeenAt || '') < 120000;
    const pending = (state.commands || []).some(c => (c.type === 'board-open' || c.type === 'board-collect') && !c.finishedAt && c.expiresAt > Date.now());
    // 在线但没成功，不等于“要重新登录”：先看错误里有没有登录/会话的字样。
    // 采集失败（例：公文通列表页没加载出来）是异常，不是登录问题，不能再骗用户去重登。
    const adapter = (key, name, ok, detail, okNote = '') => {
      const text = String(detail || '').trim();
      const loginIssue = /登录|会话|login|cookie|ASPSESSION/i.test(text);
      const status = !online ? 'offline' : ok ? 'connected' : loginIssue ? 'needs_login' : 'error';
      const clean = text.replace(/^[A-Za-z]*Error[:：]\s*/, '').slice(0, 160);
      return {
        key,
        name,
        status,
        detail: !online
          ? '请在自己的电脑上启动月痕助手'
          : ok
            ? okNote
            : loginIssue
              ? '登录已失效，需要在那台电脑上重新登录'
              : clean
                ? `上次采集没成功：${clean}`
                : '上次采集没成功',
        lastOkAt: online && ok ? state.lastSeenAt : null,
        lastDataAt: state.lastSeenAt || null,
        lastError: online ? '' : '电脑离线',
      };
    };
    base.lastHeartbeatAt = state.lastSeenAt || null;
    base.adapters.wechat = adapter('wechat', '微信', dev.wechat?.ok, dev.wechat?.error || '', '自己的微信数据桥');
    base.adapters.board = { ...adapter('board', '公文通', dev.board?.ok, dev.board?.error || '', '定时采集，电脑在线'),
      browser: { running: online && dev.board?.browserRunning === true, pending, checkedAt: state.lastSeenAt || null } };
    base.adapters.calendar = { key: 'calendar', name: '日历', status: 'connected', detail: '自己的云端日历，电脑和手机共用', lastError: '' };
    return base;
  }
  async function handle(req, res, pathname, url) {
    const method = req.method || 'GET';
    const respond = (status, body) => { d.send(res, status, body); return true; };
    if (pathname === '/api/agent/capabilities' && method === 'GET') {
      return respond(200, { protocol: 2, personalCalendar: true, deviceCommands: true, unifiedAccount: true });
    }
    if (pathname === '/api/agent/device' || pathname === '/api/agent/commands') {
      const user = d.uploadUser(req);
      if (!user) return respond(401, { error: '设备令牌无效' });
      const state = read(user);
      if (pathname.endsWith('/device') && method === 'POST') {
        const body = await d.body(req);
        telemetry(user, body.device || {});
        return respond(200, { ok: true, user: { id: user.id, username: user.username }, protocol: 2 });
      }
      if (pathname.endsWith('/commands') && method === 'GET') {
        return respond(200, { commands: (state.commands || []).filter(c => !c.finishedAt && c.expiresAt > Date.now()) });
      }
      if (pathname.endsWith('/commands') && method === 'POST') {
        const body = await d.body(req);
        const command = (state.commands || []).find(c => c.id === body.id);
        if (!command) return respond(404, { error: '此账号没有这个操作' });
        command.finishedAt = d.now();
        command.ok = body.ok === true;
        command.detail = String(body.detail || '').slice(0, 500);
        state.lastCommand = { ...command };
        save(user, state);
        return respond(200, { ok: true });
      }
      return respond(405, { error: '不支持此方法' });
    }
    if (pathname === '/api/agent/local' && method === 'POST') {
      // 只认「本机 + 桥接 token」：这是本机云同步进程在调用，不经过网页登录。
      // 不再要求 agentMode——完整版本地服务也要能执行「立即采集」这类设备指令。
      const expected = d.config().bridgeToken;
      const token = String(req.headers['x-bridge-token'] || '');
      if (!expected || token !== expected) return respond(401, { error: '本机设备凭据无效' });
      const owner = d.owner();
      if (!owner) return respond(409, { error: '本机尚未初始化' });
      const body = await d.body(req);
      if (body.type === 'health') return respond(200, { ok: true, cloudUserId: d.config().cloudUserId });
      if (!types.has(body.type) || body.type === 'board-open') return respond(400, { error: '无效本机操作' });
      return respond(200, await d.localCommand(owner, body));
    }
    const user = d.session(req);
    if (!remote(user)) return false;
    const queuedRoutes = {
      '/api/presence/board/open': 'board-open', '/api/presence/board/collect': 'board-collect',
      '/api/contacts/scan': 'contacts-scan', '/api/bridge/db/sync': 'wechat-sync',
      '/api/bridge/db/read': 'wechat-sync', '/api/bridge/radar/scan': 'wechat-sync',
    };
    if (queuedRoutes[pathname] && method === 'POST') {
      const bridge = d.load(user, 'bridge.json', {});
      const command = queue(user, queuedRoutes[pathname], { selection: bridge.selection || null });
      return respond(202, { ok: true, queued: true, started: false, commandId: command.id,
        detail: '已排队，电脑上线后执行', chats: bridge.chats || [], selection: bridge.selection || null });
    }
    if (pathname === '/api/bridge/summarize' && method === 'POST') {
      const bridge = d.load(user, 'bridge.json', {}), selected = bridge.selection;
      if (!selected) return respond(409, { error: '请先选择自己的会话' });
      const messages = (bridge.inbox || []).filter(e => e.contact === selected.name).slice(-80);
      if (!messages.length) return respond(409, { error: '此会话还没有同步消息，请先让电脑读取' });
      const result = await d.summarize(user, messages);
      if (!result) return respond(400, { error: '请在当前账号设置中填写模型 Key' });
      const latest = d.load(user, 'bridge.json', {});
      const summary = { text: result, name: selected.name, chatId: selected.chatId, updatedAt: d.now() };
      latest.summaries = { ...(latest.summaries || {}), [selected.chatId]: summary };
      d.save(user, 'bridge.json', latest);
      return respond(200, { ok: true, summary, selection: selected });
    }
    if (['/api/bridge/full', '/api/bridge/watch', '/api/bridge/radar'].includes(pathname) && method === 'POST') {
      const body = await d.body(req), key = pathname.split('/').at(-1);
      const bridge = d.load(user, 'bridge.json', { inbox: [], outbox: [] });
      bridge[key] = { ...(bridge[key] || {}), enabled: body.enabled === true };
      d.save(user, 'bridge.json', bridge);
      const command = queue(user, 'bridge-config', { full: bridge.full?.enabled !== false,
        watch: bridge.watch?.enabled === true, selection: bridge.selection || null });
      return respond(202, { ok: true, queued: true, commandId: command.id, [key]: bridge[key] });
    }
    if (pathname === '/api/presence/resume/ack' && method === 'POST') return respond(200, d.publicPresence(user));
    return false;
  }
  return { handle, remote, queue, telemetry, presence, read };
}
