import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.join(__dirname, 'cloud-sync-config.json');
// 每个实例只认自己 data/users.json 里的 owner，不再写死某个用户 id。
function resolveBridgePath() {
  try {
    const users = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'users.json'), 'utf8'));
    const list = Array.isArray(users) ? users : [];
    const owner = list.find((user) => user.role === 'owner') || list[0];
    return owner?.id ? path.join(__dirname, 'data', 'users', String(owner.id), 'bridge.json') : null;
  } catch {
    return null;
  }
}
// Resolve on every tick: first installation may initialize after the sync process starts.
const STATE_PATH = path.join(__dirname, 'cloud-sync-state.json');
const LOG_PATH = path.join(__dirname, 'cloud-sync.log');
const LOCK_PATH = path.join(__dirname, 'cloud-sync.lock');
const COLLECTOR_BAT = path.join(__dirname, 'wecom', 'run_collect.bat');
const BOARD_STATUS_PATH = path.join(__dirname, 'wecom', 'board_status.json');
function readJsonFile(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

const MAX_BATCH = 20;
const EDGE_EXE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(p => fs.existsSync(p)) || 'msedge.exe';
const EDGE_PROFILE = path.join(__dirname, 'wecom', 'edge-profile');
const EDGE_URL = 'https://www1.szu.edu.cn/board/';
const CLOUD_BASE = new URL(String(readJsonFile(CONFIG_PATH, {})?.url || 'https://norma.fanyiwww.com/api/cloud/ingest')).origin;
const COLLECT_INTERVAL_MS = 12 * 60 * 60 * 1000;
const LOCAL_BASE = String(process.env.NORMA_LOCAL_BASE || 'http://127.0.0.1:8787').replace(/\/$/, '');
const LOCAL_HEALTH_URL = `${LOCAL_BASE}/api/health`;
const LOCAL_CATCHUP_URL = `${LOCAL_BASE}/api/cloud/catchup`;

let lastCollectAt = 0;
let collectRunning = false;
let lastServerStartAt = 0;
let lastCatchupAttemptAt = 0;
let catchupPending = true;

// ---------- 月镜 · 文件传输助手自动上板（常驻看门狗） ----------
// python 常驻，每分钟查一次库；有新消息就打印一行 JSON，等这里回 ok 才推进进度。
// 好处：不用每分钟重启 python（省 CPU/内存），而且上传失败不会丢消息。
const FILEHELPER_SCRIPT = path.join(__dirname, 'scripts', 'wechat-filehelper.py');
const FILEHELPER_STATE = path.join(__dirname, 'data', 'filehelper-state.json');
const FILEHELPER_PY = path.join(__dirname, '.venv-wechatauto', 'Scripts', 'python.exe');
const FILEHELPER_INTERVAL = 60;

let fhChild = null;
let fhRestartTimer = null;
let fhStopping = false;
let fhBuffer = '';

function pythonBin() {
  return fs.existsSync(FILEHELPER_PY) ? FILEHELPER_PY : 'python';
}

async function handleFilehelperLine(child, config, line) {
  let data;
  try {
    data = JSON.parse(line);
  } catch {
    return;
  }
  if (data.error) {
    log(`看门狗报错：${String(data.error).slice(0, 200)}`);
    try { child.stdin.write('retry\n'); } catch {}
    return;
  }
  if (data.baseline) {
    log(`文件传输助手基线已设为 ${data.baseline}`);
    return;
  }
  const items = Array.isArray(data.items) ? data.items : [];
  if (!items.length) {
    try { child.stdin.write('retry\n'); } catch {}
    return;
  }
  try {
    const response = await fetch(`${CLOUD_BASE}/api/moonmirror/ingest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-norma-upload-token': config.token },
      body: JSON.stringify({ items }),
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) {
      log(`月镜上板失败 HTTP ${response.status}（进度未推进，稍后自动重试）`);
      try { child.stdin.write('retry\n'); } catch {}
      return;
    }
    const body = await response.json().catch(() => ({}));
    try { child.stdin.write('ok\n'); } catch {}
    if (body.added) log(`文件传输助手 → 月镜：新增 ${body.added} 条`);
  } catch (error) {
    log(`月镜上板异常：${error.message}（进度未推进，稍后自动重试）`);
    try { child.stdin.write('retry\n'); } catch {}
  }
}

function startFilehelperWatcher(config) {
  if (fhChild || fhStopping) return;
  if (!fs.existsSync(FILEHELPER_SCRIPT)) return;
  let child;
  try {
    child = spawn(pythonBin(), [FILEHELPER_SCRIPT, '--state', FILEHELPER_STATE, '--watch', '--interval', String(FILEHELPER_INTERVAL)], {
      cwd: __dirname,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  } catch (error) {
    log(`文件传输助手看门狗启动失败：${error.message}`);
    return;
  }
  fhChild = child;
  log('文件传输助手看门狗已启动（常驻，每分钟查一次）');
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    fhBuffer += chunk;
    let index = fhBuffer.indexOf('\n');
    while (index >= 0) {
      const line = fhBuffer.slice(0, index).trim();
      fhBuffer = fhBuffer.slice(index + 1);
      if (line) handleFilehelperLine(child, config, line).catch((error) => log(`上板处理异常：${error.message}`));
      index = fhBuffer.indexOf('\n');
    }
  });
  child.stderr.on('data', (chunk) => {
    const text = String(chunk).trim();
    if (text) log(`看门狗 stderr：${text.slice(-200)}`);
  });
  child.on('error', (error) => {
    log(`看门狗进程错误：${error.message}`);
  });
  child.on('exit', (code) => {
    fhChild = null;
    if (fhStopping) return;
    log(`看门狗退出（code=${code}），60 秒后自动重启`);
    fhRestartTimer = setTimeout(() => startFilehelperWatcher(config), 60000);
  });
}

function stopFilehelperWatcher() {
  fhStopping = true;
  if (fhRestartTimer) clearTimeout(fhRestartTimer);
  try { fhChild?.kill(); } catch {}
  fhChild = null;
}

function acquireLock() {
  try {
    const old = Number(fs.readFileSync(LOCK_PATH, 'utf8').trim());
    if (old && old !== process.pid) {
      try {
        process.kill(old, 0);
        log(`已有云同步进程在跑（PID ${old}），本进程退出`);
        process.exit(0);
      } catch {
        // 旧 PID 不在了，继续接管
      }
    }
  } catch {}
  fs.writeFileSync(LOCK_PATH, String(process.pid));
  process.on('exit', () => {
  stopFilehelperWatcher();
    try {
      if (fs.readFileSync(LOCK_PATH, 'utf8').trim() === String(process.pid)) fs.unlinkSync(LOCK_PATH);
    } catch {}
  });
}

function maybeCollect(state) {
  if (collectRunning) return;
  if (Date.now() - lastCollectAt < COLLECT_INTERVAL_MS) return;
  runCollector(state);
}

function runCollector(state) {
  if (collectRunning) return;
  if (!fs.existsSync(COLLECTOR_BAT)) {
    log('找不到 wecom/run_collect.bat，跳过自动采集');
    return;
  }
  collectRunning = true;
  lastCollectAt = Date.now();
  // 记进状态文件：否则每次重启云同步都当成"从没采集过"，立刻白跑一次
  if (state) {
    state.lastCollectAt = lastCollectAt;
    try { writeJson(STATE_PATH, state); } catch {}
  }
  log('开始自动采集公文通/企业微信');
  const child = spawn('cmd.exe', ['/c', COLLECTOR_BAT], {
    cwd: __dirname,
    windowsHide: true,
    stdio: 'ignore',
  });
  child.on('error', (error) => {
    collectRunning = false;
    log(`自动采集启动失败：${error?.message || error}`);
  });
  child.on('exit', (code) => {
    collectRunning = false;
    log(`自动采集结束，退出码 ${code}`);
  });
}

function log(message) {
  const line = `[${new Date().toISOString()}] ${message}\n`;
  try { fs.appendFileSync(LOG_PATH, line); } catch {}
  process.stdout.write(line);
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJson(file, value) {
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(value, null, 2));
  fs.renameSync(temp, file);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function localHealthy() {
  try {
    const res = await fetch(LOCAL_HEALTH_URL, { signal: AbortSignal.timeout(2500) });
    return res.ok;
  } catch {
    return false;
  }
}

async function ensureLocalServer() {
  if (await localHealthy()) return true;
  if (Date.now() - lastServerStartAt < 2 * 60 * 1000) return false;
  lastServerStartAt = Date.now();
  log('本地月痕没有响应，自动启动 server.mjs');
  try {
    const child = spawn(process.execPath, ['server.mjs'], {
      cwd: __dirname,
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();
  } catch (error) {
    log(`自动启动本地月痕失败：${error?.message || error}`);
    return false;
  }
  for (let i = 0; i < 10; i += 1) {
    await sleep(1000);
    if (await localHealthy()) return true;
  }
  return false;
}

async function triggerLocalCatchup(config) {
  if (!config?.token) return false;
  const local = readJson(path.join(__dirname, 'config.json'), {});
  if (local.agentMode) {
    await localCommand({ type: 'wechat-sync', payload: {} });
    return true;
  }
  const res = await fetch(LOCAL_CATCHUP_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-norma-upload-token': config.token,
    },
    body: JSON.stringify({}),
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(`本地补读 HTTP ${res.status}`);
  const result = await res.json().catch(() => ({}));
  log(`本地补读完成：收件箱 ${result.inbox ?? '?'} 条，新增 ${result.full?.lastCount ?? '?'} 条`);
  return true;
}

async function maybeCatchup(config) {
  if (!catchupPending) return;
  if (Date.now() - lastCatchupAttemptAt < 60 * 1000) return;
  lastCatchupAttemptAt = Date.now();
  try {
    if (!(await ensureLocalServer())) {
      log('本地月痕还没起来，稍后重试补读');
      return;
    }
    if (await triggerLocalCatchup(config)) catchupPending = false;
  } catch (error) {
    log(`补读失败：${error?.message || error}`);
  }
}


let lastReportedBrowser = null;

async function browserReady(timeoutMs = 1500) {
  try {
    const res = await fetch('http://127.0.0.1:9222/json/list', { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return false;
    const pages = await res.json();
    return pages.some((p) => p.type === 'page'
      && String(p.url || '').includes('szu.edu.cn/board')
      && String(p.title || '').trim().length > 0);
  } catch {
    return false;
  }
}

// 打开浏览器之后顺手催一次采集：以前“接入”只开窗口不抓，用户点完还是旧数据。
async function triggerBoardCollect() {
  try {
    const res = await localCommand({ type: 'board-collect', payload: {} });
    return Boolean(res && res.started !== false);
  } catch {
    return false;
  }
}

async function openBoardBrowser() {
  if (await browserReady()) {
    const started = await triggerBoardCollect();
    return { ok: true, browserRunning: true, detail: started ? '浏览器已在运行，已让它马上采集一次' : '浏览器已在运行，采集没启动起来' };
  }
  try {
    spawn(EDGE_EXE, [
      `--user-data-dir=${EDGE_PROFILE}`,
      '--remote-debugging-port=9222',
      '--no-first-run', '--no-default-browser-check',
      '--disable-session-crashed-bubble', '--hide-crash-restore-bubble',
      EDGE_URL], { detached: true, stdio: 'ignore' }).unref();
  } catch (error) {
    return { ok: false, browserRunning: false, detail: `打不开浏览器：${error?.message || error}` };
  }
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    await sleep(1500);
    if (await browserReady()) {
      const started = await triggerBoardCollect();
      return { ok: true, browserRunning: true, detail: started ? '浏览器已打开，已开始采集' : '浏览器已打开，采集没启动起来' };
    }
  }
  return { ok: false, browserRunning: false, detail: '浏览器开了但公文通页面没加载出来，请在电脑上双击 2-登录公文通 手动打开一次' };
}

async function reportBoardOpen(config, payload) {
  try {
    const res = await fetch(`${CLOUD_BASE}/api/bridge/board-open`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-norma-upload-token': config.token },
      body: JSON.stringify(payload),
    });
    if (res.ok) lastReportedBrowser = Boolean(payload.browserRunning);
  } catch {}
}

async function maybeBoardOpen(config) {
  let pending = false;
  try {
    const res = await fetch(`${CLOUD_BASE}/api/bridge/board-open`, {
      headers: { 'x-norma-upload-token': config.token },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return;
    const data = await res.json();
    pending = Boolean(data.pending);
  } catch {
    return;
  }
  if (pending) {
    log('收到「接入」请求，正在打开采集浏览器');
    const result = await openBoardBrowser();
    await reportBoardOpen(config, result);
    log(`接入结果：${result.detail}`);
    return;
  }
  const running = await browserReady();
  if (lastReportedBrowser === null || running !== lastReportedBrowser) {
    await reportBoardOpen(config, { ok: true, browserRunning: running, detail: running ? '浏览器运行中' : '浏览器未开' });
  }
}

async function localCommand(command) {
  const local = readJson(path.join(__dirname, 'config.json'), {});
  const response = await fetch(`${LOCAL_BASE}/api/agent/local`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-bridge-token': local.bridgeToken || '' },
    body: JSON.stringify(command), signal: AbortSignal.timeout(120000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.error) throw new Error(result.error || `本机操作 HTTP ${response.status}`);
  return result;
}

async function deviceTelemetry(config) {
  let wechat = { ok: false, error: '微信数据桥未启动' };
  try {
    const response = await fetch('http://127.0.0.1:8791/health', { signal: AbortSignal.timeout(4000) });
    const data = await response.json();
    wechat = { ok: response.ok && data.ok !== false, error: String(data.error || '') };
  } catch {}
  const board = readJson(BOARD_STATUS_PATH, {});
  return { id: config.deviceId || os.hostname(), name: os.hostname(), wechat,
    board: { ok: board.ok === true, error: String(board.error || ''), lastRunAt: board.at || '', browserRunning: await browserReady() } };
}

async function processCommands(config, state) {
  const endpoint = `${CLOUD_BASE}/api/agent/commands`;
  const headers = { 'content-type': 'application/json', 'x-norma-upload-token': config.token };
  const response = await fetch(endpoint, { headers, signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`设备操作队列 HTTP ${response.status}，请确认云端已更新`);
  const { commands = [] } = await response.json();
  state.commandsDone ||= {};
  for (const command of commands.slice(0, 10)) {
    let result = state.commandsDone[command.id];
    if (!result) {
      try {
        const data = command.type === 'board-open' ? await openBoardBrowser() : await localCommand(command);
        result = { id: command.id, ok: data.ok !== false && !data.error, detail: data.detail || data.error || '电脑已执行', at: Date.now() };
      } catch (error) {
        result = { id: command.id, ok: false, detail: error.message, at: Date.now() };
      }
      state.commandsDone[command.id] = result;
      writeJson(STATE_PATH, state);
    }
    const ack = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(result), signal: AbortSignal.timeout(10000) });
    if (!ack.ok) throw new Error(`操作回执 HTTP ${ack.status}`);
  }
  for (const [key, value] of Object.entries(state.commandsDone)) if (Date.now() - value.at > 86400000) delete state.commandsDone[key];
}

// 云端新版把「接入」写成设备指令（/api/agent/commands）。本机没开 agentMode 时
// 只取 board-open 这一种，其他类型留给 agentMode 模式，避免误执行。
async function processBoardOpenCommands(config, state) {
  const endpoint = `${CLOUD_BASE}/api/agent/commands`;
  const headers = { 'content-type': 'application/json', 'x-norma-upload-token': config.token };
  let commands = [];
  try {
    const response = await fetch(endpoint, { headers, signal: AbortSignal.timeout(10000) });
    if (!response.ok) return;
    ({ commands = [] } = await response.json());
  } catch {
    return;
  }
  const board = (commands || []).filter((command) => command?.type === 'board-open');
  if (!board.length) return;
  state.commandsDone ||= {};
  for (const command of board.slice(0, 5)) {
    let result = state.commandsDone[command.id];
    if (!result) {
      try {
        const data = await openBoardBrowser();
        result = { id: command.id, ok: data.ok !== false && !data.error, detail: data.detail || '电脑已执行', at: Date.now() };
      } catch (error) {
        result = { id: command.id, ok: false, detail: error?.message || String(error), at: Date.now() };
      }
      state.commandsDone[command.id] = result;
      writeJson(STATE_PATH, state);
      log(`执行云端「接入」指令：${result.detail}`);
    }
    try {
      await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(result), signal: AbortSignal.timeout(10000) });
    } catch {}
  }
  for (const [key, value] of Object.entries(state.commandsDone)) if (Date.now() - value.at > 86400000) delete state.commandsDone[key];
}

async function syncContacts(config, state, bridgePath) {
  if (!bridgePath) return;
  const contacts = readJson(path.join(path.dirname(bridgePath), 'contacts.json'), null);
  if (!contacts?.items?.length || contacts.at === state.contactsAt) return;
  const response = await fetch(`${CLOUD_BASE}/api/cloud/contacts`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-norma-upload-token': config.token },
    body: JSON.stringify(contacts), signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`通讯录上传 HTTP ${response.status}`);
  state.contactsAt = contacts.at;
  writeJson(STATE_PATH, state);
}

async function main() {
  const config = readJson(CONFIG_PATH, null);
  if (!config?.url || !config?.token) {
    log('缺少 cloud-sync-config.json，停止');
    process.exit(1);
  }
  acquireLock();
  if (!resolveBridgePath()) log('还没有初始化用户，云同步先等待');
  const state = readJson(STATE_PATH, { uploaded: {} });
  if (!state.uploaded || typeof state.uploaded !== 'object') state.uploaded = {};
  lastCollectAt = Number(state.lastCollectAt) || 0;

  let running = false;
  async function tick() {
    if (running) return;
    running = true;
    try {
      maybeCollect(state);
      const localConfig = readJson(path.join(__dirname, 'config.json'), {});
      // 设备指令（立即采集 / 扫通讯录 / 补读微信）不管是不是 agentMode 都要有人执行，
      // 否则云端点了“立即采集”只会一直躺在队列里。
      try {
        await processCommands(config, state);
      } catch (error) {
        log(`设备指令处理失败：${error?.message || error}`);
      }
      if (!localConfig.agentMode) {
        await maybeBoardOpen(config);
        await processBoardOpenCommands(config, state);
      }
      await maybeCatchup(config);
      const bridgePath = resolveBridgePath();
      const bridge = bridgePath ? readJson(bridgePath, null) : null;
      if (!bridge || !Array.isArray(bridge.inbox)) return;
      const outgoing = Array.isArray(bridge.outgoing) ? bridge.outgoing : [];
      const pending = [
        ...bridge.inbox
          .filter((event) => {
            if (!event || !['full', 'watch', 'board'].includes(event.source)) return false;
            const key = `${event.contact || ''}\u0000${event.msgId || event.id || ''}`;
            return key && !state.uploaded[key];
          })
          .map((event) => ({ ...event, direction: 'in' })),
        // 你自己发出去的消息也上传，云端才知道“这条已经回过了”。
        // 但云端必须先升级到能识别 direction 的版本，否则会被当成“别人发来的”，
        // 所以在 cloud-sync-config.json 里加 "uploadOutgoing": true 之后才开。
        ...(config.uploadOutgoing === true
          ? outgoing
              .filter((event) => {
                if (!event || String(event.direction) !== 'out') return false;
                const key = `${event.contact || ''}\u0000${event.msgId || event.id || ''}`;
                return key && !state.uploaded[key];
              })
              .slice(0, 100)
              .map((event) => ({ ...event, direction: 'out' }))
          : []),
      ];
      let boardLastDataAt = '';
      for (const event of bridge.inbox) {
        if (event?.source !== 'board') continue;
        const at = String(event.timestamp || event.receivedAt || '');
        if (at && at > boardLastDataAt) boardLastDataAt = at;
      }
      const boardStatus = readJson(BOARD_STATUS_PATH, null);
      const boardLastRunAt = boardStatus?.at || '';

      const device = await deviceTelemetry(config);
      const chats = (bridge.chats || []).slice(0, 500);
      await syncContacts(config, state, bridgePath);
      if (!pending.length) {
        const res = await fetch(config.url, {
          method: 'POST',
          signal: AbortSignal.timeout(20000),
          headers: {
            'content-type': 'application/json',
            'x-norma-upload-token': config.token,
          },
          body: JSON.stringify({ heartbeat: true, boardLastDataAt, boardLastRunAt, device, chats }),
        });
        if (!res.ok) throw new Error(`heartbeat HTTP ${res.status}`);
        return;
      }

      for (let i = 0; i < pending.length; i += MAX_BATCH) {
        const batch = pending.slice(i, i + MAX_BATCH);
        const events = batch.map((event) => ({
          id: event.id,
          contact: event.contact,
          contactType: event.contactType,
          content: event.content,
          msgId: event.msgId || event.id,
          timestamp: event.timestamp,
          receivedAt: event.receivedAt,
          source: event.source,
          direction: event.direction,
        }));
        const res = await fetch(config.url, {
          method: 'POST',
          signal: AbortSignal.timeout(20000),
          headers: {
            'content-type': 'application/json',
            'x-norma-upload-token': config.token,
          },
          body: JSON.stringify({ events, heartbeat: true, boardLastDataAt, boardLastRunAt, device, chats }),
        });
        if (!res.ok) throw new Error(`upload HTTP ${res.status}`);
        const result = await res.json().catch(() => ({}));
        for (const event of batch) {
          const key = `${event.contact || ''}\u0000${event.msgId || event.id || ''}`;
          if (key) state.uploaded[key] = new Date().toISOString();
        }
        writeJson(STATE_PATH, state);
        log(`上传 ${batch.length} 条，云端接收 ${result.accepted ?? '?'}（回话 ${result.acceptedOut ?? 0}），跳过 ${result.skipped ?? '?'}`);
      }
    } catch (error) {
      log(`同步失败：${error?.message || error}`);
    } finally {
      running = false;
    }
  }

  await tick();
  setInterval(tick, Math.max(10000, Number(config.intervalMs) || 30000));
  startFilehelperWatcher(config);
  log('云同步已启动');
}

main().catch((error) => {
  log(`启动失败：${error?.message || error}`);
  process.exit(1);
});
