// 生成 README / 文档用的演示截图（全部是模拟数据，不使用任何真实账号或聊天）
// 用法：node tools/demo-shots.mjs
// 依赖：Windows + Microsoft Edge（无头）；会在系统临时目录里建实例，跑完自动清理。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs', 'images');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'moontrace-demo-'));
const DATA = path.join(TMP, 'data');
const CONFIG = path.join(TMP, 'config.json');
const PORT = 8813;
const MOCK_PORT = 8799;
const CDP_PORT = 9345;
const EDGE = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(DATA, { recursive: true });
fs.writeFileSync(CONFIG, JSON.stringify({
  deepseekApiKey: 'demo-key-not-real',
  deepseekBaseUrl: `http://127.0.0.1:${MOCK_PORT}`,
  model: 'demo-model',
  bridgeToken: 'demo-bridge-token',
  ownerName: '',
  university: '示例大学',
  campus: '示例校区',
  priceInputPerM: 0,
  priceOutputPerM: 0,
  usageCurrency: 'CNY',
}, null, 2));

// 假的模型服务：只在截图时充数，不发任何请求到外部
const mock = http.createServer((req, res) => {
  req.on('data', () => {});
  req.on('end', () => setTimeout(() => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      choices: [{ message: { role: 'assistant', content: '收到。' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
    }));
  }, 100));
});

const server = spawn(process.execPath, [path.join(ROOT, 'server.mjs')], {
  cwd: ROOT,
  env: {
    ...process.env,
    PORT: String(PORT),
    NORMA_DATA_DIR: DATA,
    NORMA_CONFIG: CONFIG,
    NORMA_BACKGROUND: '0',
    NORMA_LOG: '0',
    NORMA_AUTO_START_WECHAT: '0',
    NORMA_TTS: '0',
  },
  stdio: 'ignore',
});

let ws;
let nextId = 1;
const pending = new Map();
const cdp = (method, params = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
  setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('CDP 超时 ' + method)); } }, 20000);
});
const evaluate = async (expression) => {
  const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
  return r.result?.value;
};
const waitFor = async (expression, timeout = 15000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { try { if (await evaluate(expression)) return true; } catch {} await sleep(200); }
  return false;
};

let cookie = '';
async function api(pathname, opts = {}) {
  const res = await fetch(`${BASE}${pathname}`, {
    method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  const text = await res.text();
  try { return JSON.parse(text); } catch { return {}; }
}

const pad = (n) => String(n).padStart(2, '0');
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return dateKey(d); };
const daysAhead = (n, hh = 9, mm = 0) => {
  const d = new Date(); d.setDate(d.getDate() + n); d.setHours(hh, mm, 0, 0);
  return `${dateKey(d)}T${pad(hh)}:${pad(mm)}`;
};
const todayAt = (hh, mm = 0) => { const d = new Date(); d.setHours(hh, mm, 0, 0); return `${dateKey(d)}T${pad(hh)}:${pad(mm)}`; };

async function seed() {
  await api('/api/setup', { method: 'POST', body: { name: '小月', password: 'demo-2026' } });
  await api('/api/profile', { method: 'PUT', body: { university: '示例大学', campus: '示例校区', major: '数字媒体', year: '大三' } });

  const uid = fs.readdirSync(path.join(DATA, 'users'))[0];
  const userDir = path.join(DATA, 'users', uid);
  const now = new Date().toISOString();

  fs.writeFileSync(path.join(userDir, 'tasks.json'), JSON.stringify([
    { id: 't1', title: '交《数字媒体》课程作业', detail: '还差最后一页分镜表', due: todayAt(23, 0), priority: 'high', done: false, createdAt: now, completedAt: null },
    { id: 't2', title: '给导师回邮件', detail: '确认下周的拍摄场地', due: daysAhead(1, 10, 0), priority: 'normal', done: false, createdAt: now, completedAt: null },
    { id: 't3', title: '整理这周的拍摄素材', detail: '按场景重命名，选 5 张做参考', due: daysAhead(2, 20, 0), priority: 'normal', done: false, createdAt: now, completedAt: null },
    { id: 't4', title: '买拍立得相纸', detail: '', due: daysAhead(3, 18, 0), priority: 'low', done: false, createdAt: now, completedAt: null },
    { id: 't5', title: '背单词 30 个', detail: '', due: '', priority: 'normal', done: true, createdAt: now, completedAt: now },
  ], null, 2));

  fs.writeFileSync(path.join(userDir, 'habits.json'), JSON.stringify({ habits: [
    { id: 'hb1', name: '背英语单词', createdAt: now, days: [1, 2, 3, 4, 5, 6].map(daysAgo) },
    { id: 'hb2', name: '夜跑 3 公里', createdAt: now, days: [1, 3, 4].map(daysAgo) },
  ] }, null, 2));

  await api('/api/calendar/events', { method: 'POST', body: { title: '数字媒体课', start: todayAt(14, 0), end: todayAt(15, 40), place: '南区教学楼 B203' } });
  await api('/api/calendar/events', { method: 'POST', body: { title: '小组选题会', start: daysAhead(1, 19, 30), end: daysAhead(1, 20, 30), place: '线上' } });
  await api('/api/calendar/events', { method: 'POST', body: { title: '拍毕业照', start: daysAhead(3, 9, 0), end: daysAhead(3, 11, 0), place: '图书馆前' } });

  fs.writeFileSync(path.join(userDir, 'memory.json'), JSON.stringify([
    { id: 'm1', text: '做东西喜欢在晚上，白天课多', source: 'chat', createdAt: now, pinned: true, pinnedAt: now, importance: 4 },
    { id: 'm2', text: '拍视频习惯用 35mm 定焦', source: 'chat', createdAt: now, pinned: false, pinnedAt: null, importance: 3 },
  ], null, 2));

  // 主对话：完全虚构的几轮
  fs.writeFileSync(path.join(userDir, 'messages.json'), JSON.stringify([
    { id: 'msg1', role: 'assistant', content: '晚上好，小月。今天有三件事：下午的课、明天的小组会，还有那份作业。要我先说哪一件？', createdAt: new Date(Date.now() - 32 * 60000).toISOString(), meta: { mode: 'online' } },
    { id: 'msg2', role: 'user', content: '先说说作业。', createdAt: new Date(Date.now() - 30 * 60000).toISOString() },
    { id: 'msg3', role: 'assistant', content: '《数字媒体》作业还差一页分镜表，截止今晚 23:00。现在写，还能留半小时检查。', createdAt: new Date(Date.now() - 29 * 60000).toISOString(), meta: { mode: 'online' } },
    { id: 'msg4', role: 'user', content: '好。另外记一下，周末要拍点东西。', createdAt: new Date(Date.now() - 12 * 60000).toISOString() },
    { id: 'msg5', role: 'assistant', content: '已记到月镜：周末拍摄清单——反光板、备用电池、35mm 定焦。要我再加一条“提前一天充电”吗？', createdAt: new Date(Date.now() - 11 * 60000).toISOString(), meta: { mode: 'online' } },
    { id: 'msg6', role: 'user', content: '加吧，谢了。', createdAt: new Date(Date.now() - 3 * 60000).toISOString() },
    { id: 'msg7', role: 'assistant', content: '加好了。写完作业再拍。', createdAt: new Date(Date.now() - 2 * 60000).toISOString(), meta: { mode: 'online' } },
  ], null, 2));

  // 月镜：文件 + 便签 + 链接
  const mirrorDir = path.join(userDir, 'moonmirror');
  const filesDir = path.join(mirrorDir, 'files');
  fs.mkdirSync(filesDir, { recursive: true });
  const demoImage = path.join(ROOT, 'assets', 'design', 'src-moon.png');
  fs.copyFileSync(demoImage, path.join(filesDir, 'mi_file1.png'));
  fs.writeFileSync(path.join(mirrorDir, 'items.json'), JSON.stringify([
    { id: 'mi_file1', kind: 'file', name: '月亮参考.png', size: fs.statSync(demoImage).size, mime: 'image/png', stored: 'mi_file1.png', preview: '', at: now },
    { id: 'mi_note1', kind: 'note', text: '周末拍摄清单：反光板、备用电池、35mm 定焦。提前一天充电。', title: '周末拍摄清单', at: now },
    { id: 'mi_note2', kind: 'note', text: '导师说：先把脚本写完，再约拍摄。', title: '导师说', at: now },
    { id: 'mi_link1', kind: 'link', url: 'https://www.zhihu.com/question/000000', host: 'zhihu.com', title: '怎么把分镜写得能拍出来？', desc: '先定场景，再定镜头，最后补细节。', at: now },
  ], null, 2));

  // 月鸣：一个虚构项目
  const proj = await api('/api/moonring/projects', { method: 'POST', body: { title: '把毕业短片的分镜写出来', goal: '两周内完成 3 分钟短片的脚本和分镜' } });
  const pid = proj.project.id;
  const projectsFile = path.join(userDir, 'moonring', 'projects.json');
  const list = JSON.parse(fs.readFileSync(projectsFile, 'utf8'));
  list[0].stage = '拆第一版分镜';
  list[0].createdAt = new Date(Date.now() - 2 * 86400000).toISOString();
  list[0].lastMessageAt = now;
  list[0].summary = '## 项目目标\n把毕业短片的分镜写出来，两周内完成 3 分钟短片的脚本和分镜。\n\n## 当前进度\n剧本初稿已完成，正在把第一场拆成 6 个镜头。\n\n## 已经确定的方法\n先固定机位和景别，再补运动镜头；每个镜头只解决一个信息点。\n\n## 卡住的地方\n图书馆那场的自然光时间不确定，需要先踩点。';
  list[0].sources = [
    { title: '分镜入门：镜头语言怎么排', url: 'https://www.zhihu.com/question/1', author: '示例作者', votes: 320, at: now },
    { title: '学生短片拍摄流程', url: 'https://www.zhihu.com/question/2', author: '示例作者', votes: 210, at: now },
    { title: '自然光拍摄的时间选择', url: 'https://www.zhihu.com/question/3', author: '示例作者', votes: 180, at: now },
  ];
  list[0].stages = [{ id: 'stg1', title: '阶段 1 · 剧本初稿', at: now, article: '# 复盘\n\n先把故事说清楚，再谈镜头。', sources: list[0].sources.slice(0, 1) }];
  fs.writeFileSync(projectsFile, JSON.stringify(list, null, 2));

  const T = (min) => new Date(Date.now() - min * 60000).toISOString();
  fs.writeFileSync(path.join(userDir, 'moonring', `${pid}.messages.json`), JSON.stringify([
    { id: 'pm1', role: 'assistant', content: '这个项目先只做一件事：把第一场拆成 6 个镜头。剧本已经有了，别再改故事。', createdAt: T(40) },
    { id: 'pm2', role: 'user', content: '图书馆那场怎么拆？', createdAt: T(38) },
    { id: 'pm3', role: 'assistant', content: '六个镜头：进门全景、书架侧移、坐下中景、翻书特写、窗外空镜、起身离开。先把这些写进分镜表，不用想运镜。', createdAt: T(36) },
    { id: 'pm4', role: 'user', content: '好，我先写下来。', createdAt: T(10) },
    { id: 'pm5', role: 'assistant', content: '写完发我，我按“信息点是否清楚”帮你挑一遍。', createdAt: T(9) },
  ], null, 2));

  fs.writeFileSync(path.join(userDir, 'moonring', `${pid}.items.json`), JSON.stringify([
    { id: 'pmi1', kind: 'note', title: '图书馆机位', text: '靠窗第三排，下午 4 点侧光；先踩点再定拍摄日。', at: now },
    { id: 'pmi2', kind: 'link', url: 'https://www.zhihu.com/question/2', host: 'zhihu.com', title: '学生短片拍摄流程', desc: '从剧本到分镜的顺序。', at: now },
  ], null, 2));

  return { uid, pid };
}

const shots = [];
async function shot(name) {
  await sleep(900);
  const r = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(OUT, name), Buffer.from(r.data, 'base64'));
  shots.push(name);
  console.log('OK ' + name);
}

try {
  await new Promise((r) => mock.listen(MOCK_PORT, '127.0.0.1', r));
  let up = false;
  for (let i = 0; i < 80; i += 1) { try { await fetch(`${BASE}/api/health`); up = true; break; } catch { await sleep(250); } }
  if (!up) throw new Error('server.mjs 没起来');

  fs.mkdirSync(path.join(TMP, 'edge'), { recursive: true });
  const edge = spawn(EDGE, [
    '--headless=new', `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${path.join(TMP, 'edge')}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--disable-extensions',
    '--window-size=1440,900', 'about:blank',
  ], { stdio: 'ignore' });

  let target = null;
  for (let i = 0; i < 100; i += 1) {
    try { const l = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json(); target = l.find((x) => x.type === 'page'); if (target) break; } catch {}
    await sleep(300);
  }
  if (!target) throw new Error('无头 Edge 起不来');

  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
    }
  };

  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Network.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  // 1. 首次打开的“建立档案”页
  await cdp('Page.navigate', { url: `${BASE}/` });
  await waitFor("!!document.querySelector('form, #app')", 15000);
  await sleep(1500);
  await shot('01-setup.png');

  // 造数据 + 登录
  const { pid } = await seed();
  const token = cookie.replace('norma_session=', '');
  await cdp('Network.setCookie', { name: 'norma_session', value: token, url: `${BASE}/`, path: '/' });

  // 每次都带一个不同的 query，强制整页重新加载（只改 # 片段浏览器不会重载）
  const go = async (view) => {
    await cdp('Page.navigate', { url: `${BASE}/?view=${view}&t=${Date.now()}#/${view}` });
    await waitFor("!!document.querySelector('.shell')", 20000);
    await evaluate("(() => { const b = document.querySelector('[data-action=\"ob-skip\"]'); if (b) b.click(); return true; })()");
    await sleep(1200);
  };

  await go('dashboard');
  await shot('02-dashboard.png');

  await go('chat');
  await waitFor("!!document.querySelector('#chat-form')", 10000);
  await shot('03-chat.png');

  await go('moonmirror');
  await waitFor("!!document.querySelector('.mirror-card')", 10000);
  await shot('04-moonmirror.png');

  await go('moonring');
  await waitFor("!!document.querySelector('.moon-card')", 10000);
  await evaluate("document.querySelector('[data-action=\"moon-open\"]')?.click()");
  await waitFor("!!document.querySelector('.moon-room')", 10000);
  await evaluate("document.querySelector('[data-action=\"moon-tab\"][data-tab=\"items\"]')?.click()");
  await sleep(1000);
  await shot('05-moonring.png');

  await go('agenda');
  await sleep(1500);
  await shot('06-agenda.png');

  await go('settings');
  await evaluate("(() => { const h = [...document.querySelectorAll('h2')].find((x) => x.textContent.includes('DeepSeek')); if (h) h.scrollIntoView({ block: 'start' }); return true; })()");
  await sleep(1200);
  await shot('07-settings.png');

  // 手机
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await go('dashboard');
  await shot('08-mobile-dashboard.png');

  await go('moonmirror');
  await waitFor("!!document.querySelector('.mirror-card')", 10000);
  await shot('09-mobile-moonmirror.png');

  try { edge.kill(); } catch {}
  console.log(`\n生成 ${shots.length} 张到 docs/images/`);
  console.log(`临时数据目录（已可删除）：${TMP}`);
} finally {
  try { ws?.close(); } catch {}
  try { server.kill('SIGKILL'); } catch {}
  try { mock.close(); } catch {}
  setTimeout(() => process.exit(0), 500);
}
