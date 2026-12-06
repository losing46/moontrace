import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline/promises';

const SOURCE = path.dirname(fileURLToPath(import.meta.url));
const readJson = (file, fallback = null) => {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
};
function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(value, null, 2));
  fs.renameSync(file + '.tmp', file);
}
export function normalizeServer(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) throw new Error('服务器必须使用 HTTPS');
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error('请填写服务器根地址');
  return url.origin;
}
export function assertBinding(existing, server, user) {
  if (!existing) return;
  if (normalizeServer(existing.server) !== server || (existing.cloudUserId ? existing.cloudUserId !== user.id : existing.account !== user.username)) {
    throw new Error('这台安装已绑定另一个账号。为防止上传旧账号数据，请使用另一 Windows 用户，或先备份并卸载原安装；不能直接覆盖换绑。');
  }
}
async function json(url, options = {}) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(20000) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}: ${new URL(url).pathname}`);
  return { res, body };
}
const post = (url, body, headers = {}) => json(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

export async function install({ source = SOURCE, target, server, username, password }) {
  server = normalizeServer(server);
  const capabilities = await json(server + '/api/agent/capabilities');
  if (capabilities.body.protocol !== 2) throw new Error('云端尚未升级到账号版协议 2，请先更新云端服务后再安装。');
  const login = await post(server + '/api/login', { name: username, password });
  const cloudUser = login.body.user;
  if (!cloudUser?.id) throw new Error('云端没有返回账号身份');
  const cookie = login.res.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  if (!cookie) throw new Error('云端没有返回登录会话');
  target = path.resolve(target);
  const app = path.join(target, 'app');
  const previous = readJson(path.join(target, 'install-info.json'));
  assertBinding(previous, server, cloudUser);
  const users = readJson(path.join(app, 'data', 'users.json'), []);
  if (users.length && (!previous || (users.find(u => u.role === 'owner') || {}).username !== username)) {
    throw new Error('本机已有未匹配的账号数据，已停止安装；没有修改原数据。');
  }
  const token = (await json(server + '/api/agent/token', { headers: { cookie } })).body.token;
  if (!token) throw new Error('没有取得当前账号的设备令牌');
  const oldConfig = readJson(path.join(app, 'config.json'), {});
  const oldSync = readJson(path.join(app, 'cloud-sync-config.json'), {});
  const deviceId = oldSync.deviceId || crypto.randomUUID();
  // Check the intended cloud account before altering or stopping an installation.
  const registration = await post(server + '/api/agent/device', { device: { id: deviceId, name: os.hostname() } }, { 'x-norma-upload-token': token });
  if (registration.body.user?.id !== cloudUser.id) throw new Error('设备身份验证不一致');

  if (process.platform === 'win32' && fs.existsSync(app)) {
    execFileSync('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command',
      '$root=[IO.Path]::GetFullPath($env:NORMA_INSTALL_TARGET).TrimEnd("\\") + "\\"; Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne [int]$env:NORMA_INSTALL_PID -and $_.CommandLine -and $_.CommandLine.Contains($root) -and $_.Name -in @("node.exe","python.exe","pythonw.exe") } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop }'],
      { windowsHide: true, env: { ...process.env, NORMA_INSTALL_TARGET: target, NORMA_INSTALL_PID: String(process.pid) } });
  }
  fs.mkdirSync(target, { recursive: true });
  for (const name of ['app', 'runtime']) {
    if (path.resolve(source, name) !== path.resolve(target, name)) fs.cpSync(path.join(source, name), path.join(target, name), { recursive: true });
  }
  for (const name of ['install.mjs', 'install.cmd', 'start.mjs', 'start.cmd', 'stop.cmd', 'diagnose.mjs', 'diagnose.cmd', 'board-login.cmd', 'shortcut.ps1', 'README.md']) {
    if (path.resolve(source, name) !== path.resolve(target, name)) fs.copyFileSync(path.join(source, name), path.join(target, name));
  }
  const config = { ...oldConfig, bridgeToken: oldConfig.bridgeToken || crypto.randomBytes(24).toString('hex'),
    agentMode: true, cloudServer: server, cloudUserId: cloudUser.id, ownerName: username };
  writeJson(path.join(app, 'config.json'), config);
  writeJson(path.join(app, 'cloud-sync-config.json'), { ...oldSync, url: server + '/api/cloud/ingest', token,
    cloudUserId: cloudUser.id, deviceId, intervalMs: 15000 });
  writeJson(path.join(target, 'install-info.json'), { server, cloudUserId: cloudUser.id, account: username, installedAt: new Date().toISOString(), protocol: 2 });
  const node = path.join(target, 'runtime', 'node', 'node.exe');
  const log = fs.openSync(path.join(app, 'agent-start.log'), 'a');
  const launch = (exe, args) => {
    const child = spawn(exe, args, { cwd: app, detached: true, stdio: ['ignore', log, log], windowsHide: true });
    child.on('error', error => console.error(error.message));
    child.unref();
  };
  // Refuse to reuse an unrelated service already occupying the fixed local port.
  try {
    await json('http://127.0.0.1:8787/api/health');
    throw new Error('端口 8787 已被其他月痕进程占用，请先退出它再重试。');
  } catch (error) {
    if (error.message.includes('占用')) throw error;
  }
  launch(node, ['server.mjs']);
  let ready = false;
  for (let i = 0; i < 30; i++) {
    try { await json('http://127.0.0.1:8787/api/health'); ready = true; break; } catch {}
    await new Promise(r => setTimeout(r, 500));
  }
  if (!ready) throw new Error('本机服务未启动，请检查 app/agent-start.log');
  if (!users.length) await post('http://127.0.0.1:8787/api/setup', { name: username, password: crypto.randomBytes(32).toString('hex') });
  launch(path.join(target, 'runtime', 'python', 'python.exe'), [path.join(app, 'wechat-db-sidecar.py'), '--port', '8791']);
  launch(node, ['cloud-sync.mjs']);
  fs.closeSync(log);
  if (process.platform === 'win32') execFileSync('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', path.join(target, 'shortcut.ps1'), '-Target', target], { windowsHide: true });
  console.log('安装完成。请打开 ' + server + '，登录同一个账号。微信与公文通状态会在电脑接通后更新。');
  return { server, target, cloudUserId: cloudUser.id };
}

async function passwordPrompt(rl) {
  if (!process.stdin.isTTY) return rl.question('密码: ');
  rl.close();
  process.stdout.write('密码（不显示）: ');
  process.stdin.setRawMode(true); process.stdin.resume();
  return new Promise((resolve, reject) => {
    let value = '';
    const onData = chunk => {
      for (const ch of chunk.toString()) {
        if (ch === '\r' || ch === '\n' || ch === '\u0003') {
          process.stdin.off('data', onData); process.stdin.setRawMode(false); process.stdin.pause(); process.stdout.write('\n');
          return ch === '\u0003' ? reject(new Error('已取消')) : resolve(value);
        }
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1); else value += ch;
      }
    };
    process.stdin.on('data', onData);
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const server = (await rl.question('服务器 [https://norma.fanyiwww.com]: ')).trim() || 'https://norma.fanyiwww.com';
    const username = (await rl.question('云端账号: ')).trim();
    const password = await passwordPrompt(rl); rl.close();
    await install({ target: path.join(process.env.LOCALAPPDATA, 'NormaAgent'), server, username, password });
  } catch (error) { rl.close(); console.error('安装未完成：' + error.message); process.exitCode = 1; }
}
