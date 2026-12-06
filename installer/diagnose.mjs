import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
const read = name => { try { return JSON.parse(fs.readFileSync(path.join(root, name), 'utf8')); } catch { return {}; } };
const info = read('install-info.json');
console.log('绑定账号:', info.account || '未安装', '\n服务器:', info.server || '未配置');
for (const [label, url] of [['本地服务', 'http://127.0.0.1:8787/api/health'], ['微信数据桥', 'http://127.0.0.1:8791/health'], ['云端协议', `${info.server}/api/agent/capabilities`]]) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    const data = await response.json();
    console.log(label, response.status, JSON.stringify(data));
  } catch (error) { console.log(label, '未连接:', error.message); }
}
const board = read('app/wecom/board_status.json');
console.log('公文通:', board.ok ? '上次采集成功' : '尚未成功采集', board.error || '', board.at || '');
console.log('日志位置:', path.join(root, 'app', 'agent-start.log'));
console.log('请勿发送 config.json 或 cloud-sync-config.json，其中包含私密设备令牌。');
