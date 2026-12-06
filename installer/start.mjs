import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
const app = path.join(root, 'app');
const config = JSON.parse(fs.readFileSync(path.join(app, 'config.json'), 'utf8'));
const log = fs.openSync(path.join(app, 'agent-start.log'), 'a');
const start = (exe, args) => {
  const child = spawn(exe, args, { cwd: app, detached: true, windowsHide: true, stdio: ['ignore', log, log] });
  child.on('error', error => console.error(error.message));
  child.unref();
};
async function healthy(port, route) {
  try { const res = await fetch(`http://127.0.0.1:${port}${route}`, { signal: AbortSignal.timeout(1500) }); return res.ok; } catch { return false; }
}
const node = path.join(root, 'runtime', 'node', 'node.exe');
if (!await healthy(8787, '/api/health')) start(node, ['server.mjs']);
for (let i = 0; i < 30 && !await healthy(8787, '/api/health'); i++) await new Promise(r => setTimeout(r, 500));
// A private no-op command verifies this service belongs to this installation.
const check = await fetch('http://127.0.0.1:8787/api/agent/local', {
  method: 'POST', headers: { 'content-type': 'application/json', 'x-bridge-token': config.bridgeToken },
  body: JSON.stringify({ type: 'health' }), signal: AbortSignal.timeout(3000),
}).catch(() => null);
if (!check?.ok) { console.error('8787 服务不属于此安装或启动失败，请运行 diagnose.cmd。'); process.exit(1); }
if (!await healthy(8791, '/health')) start(path.join(root, 'runtime', 'python', 'python.exe'), ['wechat-db-sidecar.py', '--port', '8791']);
start(node, ['cloud-sync.mjs']);
fs.closeSync(log);
console.log('助手已启动。个人空间：' + config.cloudServer);
