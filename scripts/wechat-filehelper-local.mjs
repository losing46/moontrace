// 本地版「文件传输助手 → 月镜」看门狗
// 不需要云端：直接把新消息贴进本机 http://127.0.0.1:8787 的月镜。
// 用法：node scripts/wechat-filehelper-local.mjs
// 依赖：Python 3.12 + .venv-wechatauto（由 启动\0-首次安装 准备）+ 本机 server.mjs 在跑。
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG_PATH = process.env.NORMA_CONFIG || path.join(ROOT, 'config.json');
const DATA_DIR = process.env.NORMA_DATA_DIR || path.join(ROOT, 'data');
const SCRIPT = path.join(ROOT, 'scripts', 'wechat-filehelper.py');
const STATE = path.join(DATA_DIR, 'filehelper-local-state.json');
const LOCK = path.join(DATA_DIR, 'filehelper-local.lock');
const LOG = path.join(ROOT, 'logs', 'filehelper-local.log');
const BASE = String(process.env.NORMA_LOCAL_BASE || 'http://127.0.0.1:8787').replace(/\/$/, '');
const INTERVAL = Number(process.env.NORMA_FILEHELPER_INTERVAL || 60);

function log(message) {
  const line = `[${new Date().toISOString()}] ${message}\n`;
  try { fs.mkdirSync(path.dirname(LOG), { recursive: true }); fs.appendFileSync(LOG, line); } catch {}
  process.stdout.write(line);
}

function readJson(file, fallback = {}) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch { return fallback; }
}

function pythonBin() {
  if (process.env.NORMA_PYTHON && fs.existsSync(process.env.NORMA_PYTHON)) return process.env.NORMA_PYTHON;
  const venv = process.platform === 'win32'
    ? path.join(ROOT, '.venv-wechatauto', 'Scripts', 'python.exe')
    : path.join(ROOT, '.venv-wechatauto', 'bin', 'python');
  return fs.existsSync(venv) ? venv : 'python';
}

function lockAlive() {
  try {
    const pid = Number(fs.readFileSync(LOCK, 'utf8').trim());
    if (!pid || pid === process.pid) return false;
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

const config = readJson(CONFIG_PATH, null);
if (!config) {
  console.error('没有找到 config.json。先双击 启动\\1-启动诺玛.cmd 启动一次，再运行本脚本。');
  process.exit(1);
}
const token = String(config.localIngestToken || config.cloudUploadToken || '').trim();
if (!token) {
  console.error('config.json 里没有 localIngestToken。先重启一次 启动\\1-启动诺玛.cmd（会自动生成），再运行本脚本。');
  process.exit(1);
}
if (!fs.existsSync(SCRIPT)) {
  console.error('缺少 scripts/wechat-filehelper.py');
  process.exit(1);
}
if (lockAlive()) {
  console.log('已经有一个本地看门狗在跑，本进程退出。');
  process.exit(0);
}
try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(LOCK, String(process.pid)); } catch {}

let child = null;
let stopping = false;
let restartTimer = null;
let buffer = '';

function stop() {
  stopping = true;
  if (restartTimer) clearTimeout(restartTimer);
  try { child?.kill(); } catch {}
  try { if (fs.readFileSync(LOCK, 'utf8').trim() === String(process.pid)) fs.unlinkSync(LOCK); } catch {}
}

async function postItems(items) {
  const response = await fetch(`${BASE}/api/moonmirror/ingest`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-norma-upload-token': token },
    body: JSON.stringify({ items }),
    signal: AbortSignal.timeout(30000),
  });
  const body = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, added: body.added };
}

async function handleLine(line) {
  let data;
  try { data = JSON.parse(line); } catch { return; }
  if (data.error) {
    log(`看门狗报错：${String(data.error).slice(0, 200)}`);
    return;
  }
  if (data.baseline) {
    log(`基线已设为 ${data.baseline}（不会把历史消息全贴上去）`);
    return;
  }
  const items = Array.isArray(data.items) ? data.items : [];
  if (!items.length) return;
  try {
    const result = await postItems(items);
    if (result.ok) {
      try { child.stdin.write('ok\n'); } catch {}
      if (result.added) log(`本地月镜：新增 ${result.added} 条`);
    } else {
      try { child.stdin.write('retry\n'); } catch {}
      log(`贴到本地月镜失败 HTTP ${result.status}（进度未推进，稍后重试）`);
    }
  } catch (error) {
    try { child.stdin.write('retry\n'); } catch {}
    log(`贴到本地月镜异常：${error.message}（进度未推进，稍后重试）`);
  }
}

function start() {
  if (stopping) return;
  const python = pythonBin();
  child = spawn(python, [SCRIPT, '--state', STATE, '--watch', '--interval', String(INTERVAL)], {
    cwd: ROOT,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  log(`本地看门狗已启动（每 ${INTERVAL} 秒查一次，目标 ${BASE}）`);
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    let index = buffer.indexOf('\n');
    while (index >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (line) handleLine(line).catch((error) => log(`处理异常：${error.message}`));
      index = buffer.indexOf('\n');
    }
  });
  child.stderr.on('data', (chunk) => {
    const text = String(chunk).trim();
    if (text) log(`stderr：${text.slice(-300)}`);
  });
  child.on('error', (error) => log(`启动失败：${error.message}`));
  child.on('exit', (code) => {
    if (stopping) return;
    log(`看门狗退出（code=${code}），60 秒后自动重启`);
    restartTimer = setTimeout(start, 60000);
  });
}

(async () => {
  try {
    const health = await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(3000) });
    if (!health.ok) log(`本地服务返回 HTTP ${health.status}，先确认 启动\\1 已经跑起来`);
  } catch {
    log(`本地服务 ${BASE} 暂时连不上；会继续重试（先双击 启动\\1-启动诺玛.cmd）`);
  }
  start();
})();

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => { stop(); process.exit(0); });
}
process.on('exit', stop);
