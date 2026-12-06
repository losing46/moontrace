/* MOONTRACE / 私人秘书系统 — 前端 */

const appEl = document.getElementById('app');
const bootEl = document.getElementById('boot');
const toastEl = document.getElementById('toast');
const modalRoot = document.getElementById('modal-root');

// ---------- 语音：默认值 ----------

const VOICE_STORE_KEY = 'norma.voice.v1';

const VOICE_PRESETS = {
  norma: { label: '月痕 · 冷静', rate: 0.96, pitch: 0.86 },
  colder: { label: '月痕 · 冷硬', rate: 0.9, pitch: 0.76 },
  soft: { label: '月痕 · 柔和', rate: 1.02, pitch: 0.96 },
  plain: { label: '原声', rate: 1, pitch: 1 },
};

const VOICE_DEFAULTS = {
  on: true,
  autoSpeak: true,
  handsFree: false,
  preset: 'norma',
  engine: 'browser',
  voiceURI: '',
  rate: 0.96,
  pitch: 0.86,
  chime: true,
  lang: 'zh-CN',
};

function loadVoicePrefs() {
  try {
    const raw = localStorage.getItem(VOICE_STORE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

const state = {
  user: null,
  config: {},
  settings: null,
  bridge: null,
  presence: null,
  tasks: [],
  notes: [],
  memories: [],
  messages: [],
  brief: null,
  usage: null,
  personality: null,
  onboarding: null,
  moonProjects: [],
  moonProject: null,
  moonMessages: [],
  moonCreating: false,
  moonRingIndex: 0,
  moonSending: false,
  moonItems: [],
  moonProjectItems: [],
  moonTab: 'status',
  footprint: { planned: [], visits: [], stats: {} },
  view: 'dashboard',
  chatBusy: false,
  boardCollecting: false,
    boardOpening: false,
  booted: false,
  voice: { ...VOICE_DEFAULTS, ...loadVoicePrefs() },
};

const VALID_VIEWS = ['dashboard', 'chat', 'tasks', 'footprint', 'library', 'memory', 'profile', 'presence', 'settings', 'calendar', 'agenda', 'moonring', 'moonmirror'];

let bridgePollTimer = null;
let boardCollectTimer = null;

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  chat: '<path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z"/>',
  tasks: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m8 12 3 3 5-6"/>',
  footprint: '<path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  library: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  memory: '<path d="M9.5 4.5a3 3 0 0 1 5 0 3 3 0 0 1 3.5 3.2 3 3 0 0 1 1.4 4.6 3 3 0 0 1-1.4 4.6A3 3 0 0 1 14.5 20a3 3 0 0 1-5 0 3 3 0 0 1-3.5-3.1 3 3 0 0 1-1.4-4.6 3 3 0 0 1 1.4-4.6A3 3 0 0 1 9.5 4.5z"/><path d="M12 7v10"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  usage: '<path d="M4 20V10M10 20V4M16 20v-7M22 20V8"/>',
  bridge: '<path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.2 1.2"/><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.2-1.2"/>',
  presence: '<path d="M3 12h4l2.5-7 4 14 2.5-7H21"/>',
  settings: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  spark: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z"/>',
  mic: '<path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v1a7 7 0 0 1-14 0v-1"/><path d="M12 18v4"/><path d="M8 22h8"/>',
  speaker: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>',
  mute: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="m16 9 5 6"/><path d="m21 9-5 6"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="3"/>',
  star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1Z"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  mirror: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M4.2 4.4 19.8 19.6"/><path d="M15.5 6.5h2.5v2.5"/>',
};

function icon(name, size = 18) {
  const body = ICONS[name] || ICONS.spark;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

const CONTACT_TYPE_LABELS = { private: '私聊', group: '群聊', wecom: '企业微信互通', official: '服务号' };
function contactTypeLabel(value) {
  return CONTACT_TYPE_LABELS[value] || '私聊';
}

function renderText(text) {
  const parts = String(text ?? '').split(/```/);
  return parts
    .map((part, index) => {
      if (index % 2 === 1) return `<pre><code>${esc(part.trim())}</code></pre>`;
      let html = esc(part);
      html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
      html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      html = html.replace(/^[-•]\s+(.+)$/gm, '<span class="li">• $1</span>');
      html = html.replace(/\n/g, '<br>');
      return html;
    })
    .join('');
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function tomorrowKey() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return todayKey(d);
}

function formatChineseDate(d = new Date()) {
  const week = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 · 星期${week}`;
}

function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatShortDate(iso) {
  if (!iso) return '';
  return String(iso).slice(0, 10).replace(/-/g, '.');
}

function dueInfo(due) {
  if (!due) return { label: '无截止', cls: '' };
  const date = String(due).slice(0, 10);
  const time = String(due).slice(11, 16);
  if (date < todayKey()) return { label: `已过期 · ${date.slice(5)} ${time}`, cls: 'overdue' };
  if (date === todayKey()) return { label: `今天 ${time}`, cls: 'today' };
  if (date === tomorrowKey()) return { label: `明天 ${time}`, cls: '' };
  return { label: `${date.slice(5)} ${time}`, cls: '' };
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 6) return '凌晨好';
  if (hour < 9) return '早上好';
  if (hour < 12) return '上午好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

function displayName() {
  return state.user?.profile?.addressStyle || state.user?.profile?.name || '你';
}

function firstName() {
  const name = displayName();
  return name ? name.slice(0, 1) : '梵';
}

function initiativeLabel(value) {
  const labels = {
    1: '只做我明确说的',
    2: '可以提醒我',
    3: '可以替我排顺序',
    4: '可以自己安排并执行',
    5: '可以主动推进，大事先问我',
  };
  return labels[Number(value)] || labels[3];
}

function hasKey() {
  return Boolean(state.settings?.hasKey ?? state.config?.hasKey);
}

// ---------- Token 用量 ----------

function pricingFor(period = 'offpeak') {
  const pricing = state.usage?.pricing || {};
  const peak = period === 'peak';
  return {
    cacheHit: Number(peak ? pricing.cacheHitPeakPerM : pricing.cacheHitOffPeakPerM) || 0,
    cacheMiss: Number(peak ? pricing.cacheMissPeakPerM : pricing.cacheMissOffPeakPerM) || 0,
    output: Number(peak ? pricing.outputPeakPerM : pricing.outputOffPeakPerM) || 0,
  };
}

function hasPricing() {
  const pricing = state.usage?.pricing || {};
  return ['cacheHitOffPeakPerM', 'cacheHitPeakPerM', 'cacheMissOffPeakPerM', 'cacheMissPeakPerM', 'outputOffPeakPerM', 'outputPeakPerM']
    .some((key) => Number(pricing[key] || 0) > 0);
}

function tokenText(value) {
  return Number(value || 0).toLocaleString('zh-CN');
}

function usageCostOf(usage, completionTokens, period) {
  let item;
  if (usage && typeof usage === 'object') {
    item = usage;
  } else {
    item = {
      promptTokens: Number(usage || 0),
      completionTokens: Number(completionTokens || 0),
      cacheMissTokens: Number(usage || 0),
      period: period || 'offpeak',
    };
  }
  const rates = pricingFor(item.period || 'offpeak');
  const cacheHitTokens = Number(item.cacheHitTokens || 0);
  const cacheMissTokens = Number(item.cacheMissTokens)
    || Math.max(0, Number(item.promptTokens || 0) - cacheHitTokens);
  const outputTokens = Number(item.completionTokens || 0);
  return (cacheHitTokens / 1e6) * rates.cacheHit
    + (cacheMissTokens / 1e6) * rates.cacheMiss
    + (outputTokens / 1e6) * rates.output;
}

function periodText(period) {
  return period === 'peak' ? '高峰' : '空闲';
}

function moneyText(value) {
  if (!hasPricing()) return '未设单价';
  const cost = Number(value || 0);
  if (!cost) return '¥0.0000';
  return `¥${cost.toFixed(cost < 0.01 ? 4 : 2)}`;
}

function usageSummaryLine(summary) {
  const item = summary || {};
  return `${tokenText(item.totalTokens)} tokens`;
}

// ---------- API ----------

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const raw = await response.text();
  let data = {};
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    data = { error: raw };
  }
  if (!response.ok) {
    if (response.status === 401 && state.booted && !document.querySelector('.auth')) {
      state.user = null;
      renderAuth('login', '登录已过期，请重新登录');
    }
    throw new Error(data.error || `请求失败（${response.status}）`);
  }
  return data;
}

async function loadAll() {
  const [tasks, notes, memories, messages, settings, brief, bridge, presence, usage, footprint, calendar, habits, personality, moon, mirror] = await Promise.all([
    api('/api/tasks'),
    api('/api/notes'),
    api('/api/memory'),
    api('/api/messages?limit=80'),
    api('/api/settings'),
    api('/api/brief'),
    api('/api/bridge/status'),
    api('/api/presence').catch(() => null),
    api('/api/usage'),
    api('/api/footprint').catch(() => null),
    api('/api/calendar/events').catch(() => ({ events: [] })),
    api('/api/habits').catch(() => ({ habits: [] })),
    api('/api/personality').catch(() => null),
    api('/api/moonring/projects').catch(() => ({ projects: [] })),
    api('/api/moonmirror/items').catch(() => ({ items: [] })),
  ]);
  state.tasks = tasks.tasks || [];
  state.moonProjects = moon.projects || [];
  state.moonItems = mirror.items || [];
  state.calendarEvents = calendar.events || [];
  state.habits = habits.habits || [];
  state.notes = notes.notes || [];
  state.memories = memories.memories || [];
  state.messages = messages.messages || [];
  state.settings = settings;
  state.brief = brief.brief || null;
  state.bridge = bridge;
  state.presence = presence;
  state.usage = usage;
  state.footprint = footprint || { planned: [], visits: [], stats: {} };
  state.personality = personality?.personality
    ? { ...personality.personality, needsOnboarding: Boolean(personality.needsOnboarding) }
    : null;
  state.config.hasKey = Boolean(settings.hasKey);
}

async function refreshUsage() {
  try {
    state.usage = await api('/api/usage');
  } catch {
    // 统计失败不影响主流程
  }
}

// ---------- Toast / Modal ----------

let toastTimer = null;
function toast(message, type = 'info') {
  toastEl.textContent = message;
  toastEl.className = `toast show${type === 'error' ? ' error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.className = 'toast';
  }, 2800);
}

function openModal(html) {
  modalRoot.innerHTML = `<div class="modal-backdrop" data-action="close-modal"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
  const first = modalRoot.querySelector('input, textarea, select');
  if (first) setTimeout(() => first.focus(), 60);
}

function closeModal() {
  modalRoot.innerHTML = '';
}

// ---------- Auth ----------

let authTree = null;
let authTreeLoading = false;
let authTreeUnavailable = false;

function stopAuthTree() {
  if (authTree) authTree.stop();
}

function mountAuthTree() {
  const stage = appEl.querySelector('.auth-stage');
  if (!stage) return;
  const root = appEl.querySelector('.auth');
  if (authTree) {
    stage.appendChild(authTree.canvas);
    if (root) root.classList.add('auth-has-tree');
    authTree.resize();
    authTree.start();
    return;
  }
  if (authTreeLoading || authTreeUnavailable) return;
  authTreeLoading = true;
  const canvas = document.createElement('canvas');
  canvas.className = 'auth-canvas';
  stage.appendChild(canvas);
  import('./worldtree.js')
    .then(({ createWorldTree }) => {
      authTreeLoading = false;
      const tree = createWorldTree(canvas, { initialBloom: 0 });
      if (!tree) {
        authTreeUnavailable = true;
        canvas.remove();
        return;
      }
      authTree = tree;
      // 若期间发生过重渲染，把画布重新挂到当前的 .auth-stage 上
      mountAuthTree();
    })
    .catch(() => {
      authTreeLoading = false;
      authTreeUnavailable = true;
      canvas.remove();
    });
}

function renderAuth(mode = 'login', error = '') {
  state.booted = true;
  bootEl.classList.add('hidden');
  appEl.classList.remove('hidden');
  const setup = mode === 'setup';
  const register = mode === 'register';
  const creating = setup || register;
  appEl.innerHTML = `
    <div class="landing" id="authOcean">
      <audio id="authMusic" src="/audio/moonlight-1.ogg" loop preload="auto"></audio>
      <canvas id="authFish"></canvas>
      <button class="snd-toggle mono" id="authSnd" type="button">♪ 月 光</button>
      <div class="landing-brand mono">MOONTRACE · 月痕事务所</div>
      <div class="landing-title">
        <div class="lt1">月 痕</div>
        <div class="lt2 mono">愿你重新燃起对宇宙万物的好奇</div>
      </div>
      <div class="login-card" id="authCard">
        <div class="lc-tabs mono">
          <button class="lc-tab ${!creating ? 'on' : ''}" type="button" data-auth-tab="login">登 录</button>
          <button class="lc-tab ${register ? 'on' : ''}" type="button" data-auth-tab="register">注 册</button>
        </div>
        ${setup ? '<div class="lc-note mono">第一次启动 · 建立你的档案</div>' : ''}
        <form id="${setup ? 'setup-form' : register ? 'register-form' : 'login-form'}">
          <div class="lc-field"><input name="name" autocomplete="username" placeholder="${setup ? '给自己起个名字' : '你的名字'}" required></div>
          <div class="lc-field"><input type="password" name="password" autocomplete="${creating ? 'new-password' : 'current-password'}" placeholder="密码（至少 4 位）" required></div>
          ${creating ? '<div class="lc-field"><input type="password" name="confirm" autocomplete="new-password" placeholder="再输一次密码" required></div>' : ''}
          <div class="lc-err mono">${error ? esc(error) : ''}</div>
          <button class="lc-go" type="submit">${setup ? '建 立 · 月 痕' : register ? '注 册 · 月 痕' : '登 录 · 月 痕'}</button>
        </form>
        <div class="lc-foot mono">月痕事务所 · 数据只在这台电脑</div>
        <div class="lc-links mono">
          ${setup ? '<button type="button" data-action="switch-login">已有档案？登录</button>' : '<button type="button" data-action="switch-setup">第一次启动？建立档案</button>'}
          <a href="/guide.html" target="_blank" rel="noopener">使用说明</a>
        </div>
      </div>
    </div>`;

  appEl.querySelectorAll('[data-auth-tab]').forEach((el) => {
    el.addEventListener('click', () => {
      const next = el.dataset.authTab;
      if (next === 'login' && !creating) return;
      if (next === 'register' && register) return;
      renderAuth(next);
    });
  });

  startAuthOcean();
  startAuthMusic();

  const form = document.getElementById(setup ? 'setup-form' : register ? 'register-form' : 'login-form');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const fd = new FormData(form);
    const name = String(fd.get('name') || '').trim();
    const password = String(fd.get('password') || '');
    if (creating && password !== String(fd.get('confirm') || '')) {
      renderAuth(mode, '两次密码不一致');
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    button.textContent = '连接中……';
    try {
      const endpoint = setup ? '/api/setup' : register ? '/api/register' : '/api/login';
      const response = await api(endpoint, {
        method: 'POST',
        body: JSON.stringify({ name, password }),
      });
      state.user = response.user;
      await loadAll();
      // 验证通过：让世界树盛开，再进入主界面
      await dissolveAuth();
      if (state.personality?.needsOnboarding) {
        startOnboarding(false);
        return;
      }
      state.view = 'dashboard';
      location.hash = '#/dashboard';
      renderApp();
      toast(setup ? '档案已建立。' : register ? '账号已创建。' : '已连接。');
    } catch (err) {
      if (setup && /已经初始化/.test(err.message)) {
        renderAuth('login', '月痕已经初始化过了，请用密码登录。');
        return;
      }
      if (register && /还没有初始化/.test(err.message)) {
        renderAuth('setup', '第一次使用，请先建立主人档案。');
        return;
      }
      renderAuth(mode, err.message);
    }
  });
}


// ---------- 登录层：天光鱼群（纯 canvas 仿真，无音频） ----------
let authOcean = null;

async function dissolveAuth() {
  if (!authOcean) {
    await new Promise((resolve) => setTimeout(resolve, 260));
    return;
  }
  try {
    await authOcean.enter();
  } catch {
    /* 忽略 */
  }
  try { authOcean.stop(); } catch {}
  authOcean = null;
  if (authMusic) { try { authMusic.stop(); } catch {} authMusic = null; }
}

// ---------- 登录层：月光奏鸣曲第一乐章（公有领域录音 · Musopen / Paul Pitman） ----------
let authMusic = null;

function startAuthMusic() {
  const el = document.getElementById('authMusic');
  const btn = document.getElementById('authSnd');
  if (!el || !btn) return;
  if (authMusic) { try { authMusic.stop(); } catch {} authMusic = null; }

  el.loop = true;
  el.volume = 0;
  let wanted = true;
  let fadeTimer = 0;

  const paint = () => {
    btn.textContent = wanted ? '♪ 月 光' : '✕ 静 音';
    btn.classList.toggle('muted', !wanted);
  };

  const fadeTo = (target, ms) => {
    clearInterval(fadeTimer);
    const from = el.volume;
    const t0 = performance.now();
    fadeTimer = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      el.volume = Math.max(0, Math.min(1, from + (target - from) * k));
      if (k >= 1) clearInterval(fadeTimer);
    }, 50);
  };

  const play = () => {
    const p = el.play();
    if (p && p.catch) p.catch(() => {});
    fadeTo(0.35, 2400);
  };

  const unlock = () => {
    document.removeEventListener('pointerdown', unlock, true);
    document.removeEventListener('keydown', unlock, true);
    if (wanted) play();
  };
  document.addEventListener('pointerdown', unlock, true);
  document.addEventListener('keydown', unlock, true);

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    wanted = !wanted;
    if (wanted) play();
    else {
      fadeTo(0, 700);
      setTimeout(() => { try { el.pause(); } catch {} }, 720);
    }
    paint();
  });

  play();
  paint();

  authMusic = {
    stop() {
      wanted = false;
      fadeTo(0, 700);
      setTimeout(() => { try { el.pause(); el.currentTime = 0; } catch {} }, 720);
      document.removeEventListener('pointerdown', unlock, true);
      document.removeEventListener('keydown', unlock, true);
    },
  };
}

function startAuthOcean() {
  const cv = document.getElementById('authFish');
  const wrap = document.getElementById('authOcean');
  if (!cv || !wrap) return;
  if (authOcean) { try { authOcean.stop(); } catch {} authOcean = null; }

  const ctx = cv.getContext('2d');
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const baseA = Math.PI * 0.15;

  let W = 0, H = 0, DPR = 1;
  let fish = [];
  let tick = 0, frame = 0, raf = 0, stopped = false;
  let ax = 0, ay = 0, vxC = 0, vyC = 0;
  const pulse = { t: 0, dx: 0, dy: 0, str: 0 };
  const mouse = { x: -9999, y: -9999 };

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = wrap.clientWidth || window.innerWidth;
    H = wrap.clientHeight || window.innerHeight;
    cv.width = Math.round(W * DPR);
    cv.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  function lightAt(x, y) {
    const ox = W * 0.30 + y * 0.24;
    const half = W * 0.13 + y * 0.42;
    const d = Math.abs(x - ox) / half;
    let beam = clamp01(1 - d);
    beam *= beam;
    const vert = clamp01(1 - y / (H * 1.35));
    return beam * vert;
  }

  function initFish() {
    fish = [];
    const N = Math.min(260, Math.max(160, Math.round((W * H) / 6500)));
    for (let i = 0; i < N; i += 1) {
      const gx = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
      const gy = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
      const x = W * 0.50 + gx * W * 0.32;
      const y = H * 0.46 + gy * H * 0.40;
      const a = baseA + (Math.random() - 0.5) * 1.1;
      const sp = 0.5 + Math.random() * 0.7;
      fish.push({
        x, y,
        z: Math.random(),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp * 0.6,
        len: 9 + Math.random() * 17,
        ratio: 0.26 + Math.random() * 0.22,
        fa: Math.random() * 6.28,
        fv: 0.018 + Math.random() * 0.055,
        wob: Math.random() * 6.28,
        wobSp: 0.04 + Math.random() * 0.05,
        glint: 0,
      });
    }
  }

  function startle() {
    const a = Math.random() * 6.28;
    pulse.dx = Math.cos(a);
    pulse.dy = Math.sin(a);
    pulse.str = 1.8 + Math.random() * 1.6;
    pulse.t = 1;
  }

  function step() {
    const t = tick * 0.0008;
    ax = W * (0.48 + 0.15 * Math.cos(t * 1.5));
    ay = H * (0.46 + 0.13 * Math.sin(t * 2.1));
    vxC = W * (0.52 + 0.2 * Math.cos(t * 0.9 + 1));
    vyC = H * (0.5 + 0.2 * Math.sin(t * 1.3));
    if (pulse.t > 0) pulse.t = Math.max(0, pulse.t - 0.007);

    for (let i = 0; i < fish.length; i += 1) {
      const f = fish[i];
      let sepX = 0, sepY = 0, aliX = 0, aliY = 0, cohX = 0, cohY = 0, n = 0;
      for (let j = 0; j < fish.length; j += 1) {
        if (j === i) continue;
        const o = fish[j];
        const dx = o.x - f.x, dy = o.y - f.y, d2 = dx * dx + dy * dy;
        if (d2 < 12100) {
          n += 1;
          aliX += o.vx; aliY += o.vy;
          cohX += o.x; cohY += o.y;
          if (d2 < 576 && d2 > 0) {
            const iv = 1 / d2;
            sepX -= dx * iv; sepY -= dy * iv;
          }
        }
      }
      if (n) {
        aliX /= n; aliY /= n;
        cohX = cohX / n - f.x; cohY = cohY / n - f.y;
        f.vx += (aliX - f.vx) * 0.03 + cohX * 0.0016 + sepX * 0.55;
        f.vy += (aliY - f.vy) * 0.03 + cohY * 0.0016 + sepY * 0.55;
      }
      const dxa = ax - f.x, dya = ay - f.y;
      f.vx += dxa * 0.00030; f.vy += dya * 0.00030;
      const rx = f.x - vxC, ry = f.y - vyC, rd = Math.hypot(rx, ry) + 1;
      const swirl = 0.9 / (1 + rd / 260);
      f.vx += (-ry / rd) * swirl * 0.055;
      f.vy += (rx / rd) * swirl * 0.055;
      if (pulse.t > 0) {
        f.vx += pulse.dx * pulse.str * pulse.t * 0.09;
        f.vy += pulse.dy * pulse.str * pulse.t * 0.09;
      }
      const mx = f.x - mouse.x, my = f.y - mouse.y, md2 = mx * mx + my * my;
      if (md2 < 25600 && md2 > 0) {
        f.vx += (mx / md2) * 16;
        f.vy += (my / md2) * 16;
      }
      f.vx += (Math.random() - 0.5) * 0.045;
      f.vy += (Math.random() - 0.5) * 0.03;

      const sp = Math.hypot(f.vx, f.vy) || 0.001;
      const max = 1.15 + 0.85 * f.z;
      if (sp > max) { f.vx *= max / sp; f.vy *= max / sp; }
      if (sp < 0.4) { f.vx *= 1.03; f.vy *= 1.03; }
      f.x += f.vx;
      f.y += f.vy;
      f.fa += f.fv * (1 + sp * 0.5);
      f.wob += f.wobSp * (1 + sp * 1.5);
      if (f.glint > 0) f.glint -= 0.05;
      if (f.x < -40) f.x = W + 38;
      if (f.x > W + 40) f.x = -38;
      if (f.y < -40) f.y = H + 38;
      if (f.y > H + 40) f.y = -38;
    }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#05070c';
    ctx.fillRect(0, 0, W, H);

    const fog = ctx.createRadialGradient(W * 0.5, H * 0.42, H * 0.05, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
    fog.addColorStop(0, 'rgba(28,38,54,.42)');
    fog.addColorStop(0.55, 'rgba(14,20,32,.30)');
    fog.addColorStop(1, 'rgba(5,7,12,0)');
    ctx.fillStyle = fog;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(W * 0.38, H * 0.36);
    ctx.rotate(-0.20);
    ctx.scale(1, 2.05);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, W * 0.24);
    g.addColorStop(0, 'rgba(228,241,253,.17)');
    g.addColorStop(0.42, 'rgba(204,222,240,.085)');
    g.addColorStop(1, 'rgba(196,216,236,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-W * 0.34, -H * 0.42, W * 0.68, H * 0.84);
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(W * 0.34, H * 0.30);
    ctx.rotate(-0.20);
    ctx.scale(1, 2.3);
    const g2 = ctx.createRadialGradient(0, 0, 0, 0, 0, W * 0.10);
    g2.addColorStop(0, 'rgba(240,248,255,.13)');
    g2.addColorStop(1, 'rgba(220,236,250,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(-W * 0.16, -H * 0.36, W * 0.32, H * 0.72);
    ctx.restore();

    ctx.save();
    const src = ctx.createRadialGradient(W * 0.30, -H * 0.02, 0, W * 0.30, -H * 0.02, W * 0.16);
    src.addColorStop(0, 'rgba(236,246,255,.22)');
    src.addColorStop(1, 'rgba(220,236,250,0)');
    ctx.fillStyle = src;
    ctx.fillRect(0, 0, W * 0.6, H * 0.28);
    ctx.restore();

    fish.sort((a, b) => a.z - b.z);
    for (let i = 0; i < fish.length; i += 1) {
      const f = fish[i];
      const beam = lightAt(f.x, f.y);
      const face = Math.abs(Math.cos(f.fa));
      const spec = face * face;
      const lum = clamp01(0.10 + beam * (0.20 + 1.15 * spec) * (0.55 + 0.45 * f.z));
      const sc = 0.42 + 0.9 * f.z;
      const len = f.len * sc;
      const wid = len * f.ratio * (0.10 + 0.90 * face) + 0.45;
      const headA = Math.atan2(f.vy, f.vx) + Math.sin(f.wob) * 0.18;
      const alpha = clamp01(0.14 + lum * 1.45);
      const r = Math.round(96 + lum * 155);
      const gg = Math.round(110 + lum * 143);
      const b = Math.round(126 + lum * 129);
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(headA);
      ctx.fillStyle = `rgba(${r},${gg},${b},${alpha})`;
      const wig = Math.sin(f.wob) * len * 0.1;
      ctx.beginPath();
      ctx.moveTo(len * 0.5, 0);
      ctx.lineTo(wig, -wid);
      ctx.lineTo(-len * 0.5, 0);
      ctx.lineTo(wig, wid);
      ctx.closePath();
      ctx.fill();
      if (face > 0.35) {
        ctx.strokeStyle = `rgba(240,248,255,${alpha * face * 0.8})`;
        ctx.lineWidth = 0.6 * sc;
        ctx.beginPath();
        ctx.moveTo(len * 0.42, 0);
        ctx.lineTo(-len * 0.42, 0);
        ctx.stroke();
      }
      if (Math.random() < 0.0025 && lum > 0.65) f.glint = 1;
      if (f.glint > 0.01) {
        const gs = (3 + f.glint * 7) * sc;
        ctx.strokeStyle = `rgba(244,250,255,${f.glint * 0.8})`;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(-gs, 0); ctx.lineTo(gs, 0);
        ctx.moveTo(0, -gs); ctx.lineTo(0, gs);
        ctx.stroke();
      }
      ctx.restore();
    }

    const vig = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.35, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(2,3,6,.72)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
  }

  function loop() {
    if (stopped) return;
    raf = requestAnimationFrame(loop);
    frame += 1;
    if ((frame & 1) === 0) return;
    tick += 1;
    step();
    draw();
  }

  const onResize = () => { resize(); };
  const onMove = (e) => {
    const rect = cv.getBoundingClientRect();
    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;
  };
  window.addEventListener('resize', onResize);
  cv.addEventListener('mousemove', onMove);

  resize();
  initFish();
  if (!reduce) loop();
  else draw();

  const startleTimer = setInterval(() => { if (!stopped) startle(); }, 6000 + Math.random() * 3000);

  authOcean = {
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      clearInterval(startleTimer);
      window.removeEventListener('resize', onResize);
      cv.removeEventListener('mousemove', onMove);
    },
    enter() {
      return new Promise((resolve) => {
        const a = Math.random() < 0.5 ? 0 : Math.PI;
        for (let i = 0; i < fish.length; i += 1) {
          fish[i].vx += Math.cos(a) * 3.2;
          fish[i].vy += Math.sin(a) * 2.0 + 1.2;
        }
        wrap.classList.add('leaving');
        setTimeout(resolve, 760);
      });
    },
  };
}

// 世界树盛开：动画 + 白闪过渡；无 WebGL 时退化为一次短闪
function playAuthBloom() {
  const auth = appEl.querySelector('.auth');
  const status = appEl.querySelector('.auth-tree-status');
  const card = appEl.querySelector('.auth-card');
  if (auth) auth.classList.add('auth-blooming');
  if (card) card.classList.add('auth-card-leaving');
  if (status) status.textContent = 'YGGDRASIL · BLOSSOMING';

  const run = async () => {
    if (authTree) {
      try {
        await authTree.bloom(2400);
      } catch {
        /* 忽略 */
      }
    } else {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    if (status) status.textContent = 'YGGDRASIL · IN BLOOM';
    if (auth) auth.classList.add('auth-flash');
    await new Promise((resolve) => setTimeout(resolve, 420));
    if (auth) auth.classList.remove('auth-flash');
  };
  return run();
}

// ---------- 人格问卷（首次登录 / 设置里重做） ----------

const MBTI_TYPES = ['INTJ', 'INTP', 'ENTJ', 'ENTP', 'INFJ', 'INFP', 'ENFJ', 'ENFP', 'ISTJ', 'ISFJ', 'ESTJ', 'ESFJ', 'ISTP', 'ISFP', 'ESTP', 'ESFP'];
const MBTI_QUESTIONS = [
  { dim: 'EI', a: ['E', '热闹完更有精神'], b: ['I', '热闹完想独处回血'] },
  { dim: 'EI', a: ['E', '边说边想'], b: ['I', '先想清楚再开口'] },
  { dim: 'SN', a: ['S', '更信具体事实'], b: ['N', '更信直觉和可能'] },
  { dim: 'SN', a: ['S', '喜欢明确的步骤'], b: ['N', '喜欢先看大方向'] },
  { dim: 'TF', a: ['T', '先判断对错'], b: ['F', '先看对方感受'] },
  { dim: 'TF', a: ['T', '被逻辑说服'], b: ['F', '被共情说服'] },
  { dim: 'JP', a: ['J', '喜欢提前定好'], b: ['P', '喜欢留点余地'] },
  { dim: 'JP', a: ['J', '清单勾完才安心'], b: ['P', '临时改计划也没事'] },
];
const ATTITUDE_OPTIONS = {
  procrastination: ['拆台', '温和提醒', '不管'],
  mistake: ['直说', '委婉'],
  comfort: ['先听我说', '给具体建议', '说点冷的'],
};
const TOPIC_OPTIONS = ['家庭', '身材', '恋爱', '宗教', '政治', '金钱'];

function onboardingSkipKey() {
  return `norma-ob-skip-${state.user?.id || 'anon'}`;
}

function onboardingSkipped() {
  try {
    return Boolean(localStorage.getItem(onboardingSkipKey()));
  } catch {
    return false;
  }
}

function startOnboarding(fromSettings = false) {
  const base = state.personality?.answers || {};
  const profile = state.user?.profile || {};
  const style = { directness: 3, length: 3, humor: 3, initiative: 3, ...(base.style || {}) };
  const attitudes = { procrastination: '温和提醒', mistake: '委婉', comfort: '先听我说', topicsOff: [], notes: '', ...(base.attitudes || {}) };
  state.onboarding = {
    step: 1,
    fromSettings,
    testMode: false,
    card: '',
    basic: {
      name: profile.name || state.user?.username || '',
      university: profile.university || '',
      campus: profile.campus || '',
      major: profile.major || '',
      year: profile.year || '',
    },
    answers: {
      address: base.address || profile.addressStyle || profile.name || '',
      mbti: base.mbti || '',
      mbtiSource: base.mbtiSource || '',
      style,
      attitudes,
    },
  };
  state.booted = true;
  bootEl.classList.add('hidden');
  appEl.classList.remove('hidden');
  stopAuthTree();
  renderOnboarding();
}

function collectOnboarding() {
  if (!state.onboarding) return;
  const { answers: a, basic } = state.onboarding;
  document.querySelectorAll('[data-ob]').forEach((el) => {
    const key = el.dataset.ob;
    if (key === 'topics') {
      const list = a.attitudes.topicsOff;
      if (el.checked) {
        if (!list.includes(el.value)) list.push(el.value);
      } else {
        a.attitudes.topicsOff = list.filter((x) => x !== el.value);
      }
      return;
    }
    const [group, field] = key.split('.');
    if (group === 'basic') basic[field] = el.value;
    else if (group === 'style') a.style[field] = Number(el.value) || 3;
    else if (group === 'attitudes') a.attitudes[field] = el.value;
    else a[key] = el.value;
  });
  if (a.mbti) a.mbtiSource = a.mbtiSource || 'self';
}

function obField(label, key, value, placeholder = '') {
  return `<div class="field"><label>${label}</label><input class="input" data-ob="${key}" value="${esc(String(value || ''))}" placeholder="${esc(placeholder)}"></div>`;
}

function obSlider(label, key, value) {
  return `<div class="field">
    <label>${label}</label>
    <input type="range" min="1" max="5" step="1" value="${Number(value) || 3}" data-ob="${key}" style="width:100%;accent-color:var(--gold)">
  </div>`;
}

function renderOnboarding() {
  const ob = state.onboarding;
  if (!ob) return;
  const a = ob.answers;
  const progress = [1, 2, 3, 4].map((n) => `<span style="flex:1;height:3px;border-radius:2px;background:${n <= ob.step ? 'var(--gold)' : 'var(--line)'}"></span>`).join('');
  const head = `
    <div class="eyebrow">PERSONALITY / 人格设置</div>
    <h1 style="margin:6px 0 6px;font-family:var(--serif);font-weight:500;font-size:26px">让月痕认识你</h1>
    <p style="color:var(--muted);font-size:12px;line-height:1.8;margin:0 0 16px">这只是决定她怎么跟你说话，不决定她是谁。${ob.fromSettings ? '改完随时生效。' : '大约 2 分钟，可以稍后再填。'}</p>
    <div style="display:flex;gap:6px;margin-bottom:18px">${progress}</div>`;

  let body = '';
  if (ob.step === 1) {
    body = `
      <div class="form-row">
        ${obField('她怎么称呼你', 'address', a.address, '例如：阿明')}
        ${obField('名字', 'basic.name', ob.basic.name, '你的名字')}
      </div>
      <div class="form-row">
        ${obField('学校', 'basic.university', ob.basic.university, '学校名')}
        ${obField('校区', 'basic.campus', ob.basic.campus, '可选')}
      </div>
      <div class="form-row">
        ${obField('专业', 'basic.major', ob.basic.major, '可选')}
        ${obField('年级', 'basic.year', ob.basic.year, '例如：大一')}
      </div>`;
  } else if (ob.step === 2) {
    body = `
      <p style="color:var(--faint);font-size:11px;margin:0 0 12px">1 偏左，5 偏右；中间是平衡。</p>
      <div class="form-row">
        ${obSlider('给建议时：先照顾情绪 ←→ 先给结论', 'style.directness', a.style.directness)}
        ${obSlider('回复长度：一句话 ←→ 可以展开', 'style.length', a.style.length)}
      </div>
      <div class="form-row">
        ${obSlider('幽默：保持正经 ←→ 可以损我', 'style.humor', a.style.humor)}
        ${obSlider('主动性：别打扰 ←→ 该提醒就提醒', 'style.initiative', a.style.initiative)}
      </div>`;
  } else if (ob.step === 3) {
    const mbtiOptions = MBTI_TYPES.map((t) => `<option value="${t}" ${a.mbti === t ? 'selected' : ''}>${t}</option>`).join('');
    const testHtml = ob.testMode ? `
      <div style="margin-top:10px;display:flex;flex-direction:column;gap:8px">
        ${MBTI_QUESTIONS.map((q, i) => `<div style="display:flex;gap:14px;font-size:12px;color:var(--muted)">
          <label style="display:flex;gap:6px;align-items:center"><input type="radio" name="mbtiq-${i}" value="${q.a[0]}"> ${esc(q.a[1])}</label>
          <label style="display:flex;gap:6px;align-items:center"><input type="radio" name="mbtiq-${i}" value="${q.b[0]}"> ${esc(q.b[1])}</label>
        </div>`).join('')}
        <div><button class="btn btn-ghost btn-sm" data-action="ob-mbti-calc">算一下</button></div>
      </div>` : '';
    body = `
      <div class="form-row">
        <div class="field"><label>MBTI（知道就选，不知道可以跳过）</label>
          <select class="input" data-ob="mbti">
            <option value="">不填</option>
            ${mbtiOptions}
          </select>
        </div>
        <div class="field"><label>&nbsp;</label>
          <button class="btn btn-ghost btn-sm" data-action="ob-mbti-test">${ob.testMode ? '收起简测' : '不知道？做 8 题简测'}</button>
        </div>
      </div>
      ${testHtml}
      <div class="form-row">
        <div class="field"><label>你拖延或熬夜时，她应该</label>
          <select class="input" data-ob="attitudes.procrastination">${ATTITUDE_OPTIONS.procrastination.map((x) => `<option ${a.attitudes.procrastination === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
        </div>
        <div class="field"><label>她指出你错了时，你希望她</label>
          <select class="input" data-ob="attitudes.mistake">${ATTITUDE_OPTIONS.mistake.map((x) => `<option ${a.attitudes.mistake === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
        </div>
      </div>
      <div class="field"><label>你难过时，她应该</label>
        <select class="input" data-ob="attitudes.comfort">${ATTITUDE_OPTIONS.comfort.map((x) => `<option ${a.attitudes.comfort === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
      </div>
      <div class="field"><label>不要主动提的话题</label>
        <div style="display:flex;flex-wrap:wrap;gap:12px;font-size:12px;color:var(--muted)">
          ${TOPIC_OPTIONS.map((t) => `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-ob="topics" value="${t}" ${a.attitudes.topicsOff.includes(t) ? 'checked' : ''}> ${t}</label>`).join('')}
        </div>
      </div>
      <div class="field"><label>还有什么想让她记住的</label>
        <textarea class="input" data-ob="attitudes.notes" rows="3" placeholder="可选，例如：别在早上跟我讲大道理">${esc(a.attitudes.notes || '')}</textarea>
      </div>`;
  } else {
    body = `
      <p style="color:var(--muted);font-size:12px;line-height:1.8;margin:0 0 10px">这是她以后看你的方式。可以直接改，改完保存。</p>
      <textarea id="ob-card" class="input" rows="14" style="width:100%;font-family:var(--mono);font-size:11px;line-height:1.7">${esc(ob.card || '')}</textarea>`;
  }

  const buttons = [];
  if (ob.fromSettings) buttons.push('<button class="btn btn-ghost" data-action="ob-skip">取消</button>');
  else buttons.push('<button class="btn btn-ghost" data-action="ob-skip">稍后再说</button>');
  if (ob.step > 1) buttons.push('<button class="btn btn-ghost" data-action="ob-prev">上一步</button>');
  if (ob.step === 3) buttons.push('<button class="btn btn-primary" data-action="ob-generate">生成适配卡</button>');
  else if (ob.step === 4) buttons.push('<button class="btn btn-ghost" data-action="ob-regenerate">重新生成</button><button class="btn btn-primary" data-action="ob-save">保存并开始</button>');
  else buttons.push('<button class="btn btn-primary" data-action="ob-next">下一步</button>');

  appEl.innerHTML = `
    <div style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:28px 16px">
      <section class="card" style="width:100%;max-width:720px;padding:26px 26px 22px">
        ${head}
        <div>${body}</div>
        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;flex-wrap:wrap">${buttons.join('')}</div>
      </section>
    </div>`;
}

function finishOnboarding() {
  const fromSettings = state.onboarding?.fromSettings;
  state.onboarding = null;
  state.view = fromSettings ? 'settings' : 'dashboard';
  location.hash = `#/${state.view}`;
  renderApp();
}

async function saveOnboarding() {
  if (!state.onboarding) return;
  collectOnboarding();
  const cardEl = document.getElementById('ob-card');
  const card = cardEl ? cardEl.value : state.onboarding.card;
  const button = document.querySelector('[data-action="ob-save"]');
  if (button) button.disabled = true;
  try {
    await api('/api/profile', { method: 'PUT', body: JSON.stringify(state.onboarding.basic) });
    const res = await api('/api/personality', { method: 'PUT', body: JSON.stringify({ answers: state.onboarding.answers, card }) });
    state.personality = res.personality;
    if (state.user) state.user.profile = { ...(state.user.profile || {}), ...state.onboarding.basic };
    toast('人格设置已保存');
    finishOnboarding();
  } catch (error) {
    toast(error.message, 'error');
    if (button) button.disabled = false;
  }
}

// ---------- Shell ----------

function navItems() {
  const openTasks = state.tasks.filter((t) => !t.done).length;
  const pendingHabits = (state.habits || []).filter((h) => !h.doneToday).length;
  return [
    { view: 'dashboard', label: '总览', icon: 'dashboard' },
    { view: 'chat', label: '与月痕对话', icon: 'chat' },
    { view: 'agenda', label: '日程', icon: 'tasks', count: openTasks + pendingHabits },
    { view: 'moonring', label: '月鸣', icon: 'moon' },
    { view: 'moonmirror', label: '月镜', icon: 'mirror' },
    { view: 'footprint', label: '足迹', icon: 'footprint' },
    { view: 'library', label: '资料库', icon: 'library' },
    { view: 'memory', label: '她记得', icon: 'memory' },
    { view: 'profile', label: '学员卡', icon: 'profile' },
    { view: 'presence', label: '接入状态', icon: 'presence', badge: (() => {
      const adapters = state.presence?.adapters || [];
      const online = adapters.filter((a) => a.status === 'connected').length;
      return online ? `${online} 已连` : '待接入';
    })() },
    { view: 'settings', label: '设置', icon: 'settings' },
  ];
}

function renderApp() {
  stopAuthTree();
  const viewFromHash = (location.hash.replace(/^#\//, '') || 'dashboard');
  state.view = VALID_VIEWS.includes(viewFromHash) ? viewFromHash : 'dashboard';
  const name = displayName();
  const openTasks = state.tasks.filter((t) => !t.done).length;
  appEl.innerHTML = `
    <div class="shell">
      <aside class="sidebar" id="sidebar">
        <div class="brand">
          <div class="brand-emblem"><img src="/brand-emblem.png" alt="月痕" /></div>
          <div>
            <div class="brand-name">MOONTRACE</div>
            <div class="brand-sub">PERSONAL SECRETARY / v0.1</div>
          </div>
        </div>
        <div class="nav-label">MAIN / 主导航</div>
        <nav class="nav">
          ${navItems().map((item) => `
            ${item.href ? `<a class="nav-item" href="${item.href}" target="_blank" rel="noopener">` : `<button class="nav-item" data-action="nav" data-view="${item.view}">`}
              ${icon(item.icon, 17)}
              <span>${item.label}</span>
              ${item.count ? `<span class="nav-count">${item.count}</span>` : ''}
              ${item.badge ? `<span class="nav-badge">${item.badge}</span>` : ''}
            ${item.href ? '</a>' : '</button>'}`).join('')}
        </nav>
        <div class="sidebar-foot">
          <div class="system-card">
            <div class="system-line"><span>STATUS</span><strong><span class="status-dot ${hasKey() ? '' : 'offline'}"></span> ${hasKey() ? 'ONLINE' : 'OFFLINE'}</strong></div>
            <div class="system-line"><span>OWNER</span><strong>${esc(name)}</strong></div>
            <div class="system-line"><span>ACCESS</span><strong>OWNER</strong></div>
          </div>
          <div class="sidebar-version">MOONTRACE · 私人秘书系统</div>
        </div>
      </aside>
      <div class="main">
        <header class="topbar">
          <button class="icon-btn mobile-toggle" data-action="mobile-menu" aria-label="菜单">${icon('menu')}</button>
          <div class="breadcrumb"><b>${esc(name)}</b><span class="sep">/</span><b>月痕</b></div>
          <div class="topbar-right">
            <span class="status-pill ${hasKey() ? 'online' : 'offline'}"><span class="status-dot ${hasKey() ? '' : 'offline'}"></span>${hasKey() ? 'DEEPSEEK 在线' : '离线模式'}</span>
            <div class="user-chip">
              <div class="user-avatar">${esc(firstName())}</div>
              <div><div class="user-name">${esc(name)}</div><div class="user-role">OWNER</div></div>
            </div>
            <button class="icon-btn" data-action="logout" title="退出登录" aria-label="退出登录">${icon('logout', 15)}</button>
          </div>
        </header>
        <main class="content" id="view"></main>
      </div>
    </div>`;
  setActiveNav();
  renderView();
}

function setActiveNav() {
  document.querySelectorAll('.nav-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.view === state.view);
  });
}

// 打卡/任务变化后，侧栏的数字角标跟着重算（不重建整个页面）
function refreshNavCounts() {
  const items = navItems();
  document.querySelectorAll('.nav-item').forEach((el) => {
    const item = items.find((i) => i.view === el.dataset.view);
    if (!item) return;
    let countEl = el.querySelector('.nav-count');
    if (item.count) {
      if (!countEl) {
        countEl = document.createElement('span');
        countEl.className = 'nav-count';
        el.appendChild(countEl);
      }
      countEl.textContent = item.count;
    } else if (countEl) {
      countEl.remove();
    }
  });
}

function navigate(view) {
  if (!VALID_VIEWS.includes(view)) return;
  state.view = view;
  document.getElementById('sidebar')?.classList.remove('open');
  if (location.hash !== `#/${view}`) {
    location.hash = `#/${view}`;
  } else {
    renderView();
  }
}

function renderView() {
  const viewEl = document.getElementById('view');
  if (!viewEl) return;
  const renderers = {
    dashboard: renderDashboard,
    chat: renderChat,
    tasks: renderTasks,
    footprint: renderFootprint,
    library: renderLibrary,
    memory: renderMemory,
    profile: renderProfile,
    agenda: renderAgenda,
    moonring: renderMoonring,
    moonmirror: renderMoonmirror,
    calendar: renderCalendar,
    presence: renderPresence,
    bridge: renderBridge,
    settings: renderSettings,
  };
  if (window.__moonStage && typeof window.__moonStage.destroy === 'function') {
    try { window.__moonStage.destroy(); } catch {}
    window.__moonStage = null;
  }
  viewEl.innerHTML = (renderers[state.view] || renderDashboard)();
  setActiveNav();
  if (!['chat', 'presence'].includes(state.view)) stopBridgePolling();
  bindView(state.view);
  if (['chat', 'presence'].includes(state.view)) startBridgePolling();
  if (state.view !== 'chat') {
    // 离开聊天页就别再占着麦克风或继续说
    stopListening();
    stopSpeaking();
  }
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function bindView(view) {
  if (view === 'dashboard') bindDashboard();
  if (view === 'chat') bindChat();
  if (view === 'profile') bindProfile();
  if (view === 'settings') bindSettings();
  if (view === 'memory') bindMemory();
  if (view === 'presence') bindPresence();
  if (view === 'agenda') bindAgenda();
  if (view === 'moonring') bindMoonring();
  if (view === 'moonmirror') bindMoonmirror();
  if (view === 'bridge') bindBridge();
}

// ---------- Dashboard ----------

// 总览里的打卡按钮
function bindDashboard() {
  document.querySelectorAll('[data-action="habit-checkin"]').forEach((el) => {
    el.addEventListener('click', async () => {
      if (el.disabled) return;
      el.disabled = true;
      const undo = el.dataset.undo === '1';
      try {
        await api('/api/habits/checkin', { method: 'POST', body: JSON.stringify({ id: el.dataset.id, undo }) });
        const res = await api('/api/habits').catch(() => ({ habits: [] }));
        state.habits = res.habits || [];
        renderView();
        refreshNavCounts();
        toast(undo ? '已撤销今天的打卡' : '打卡完成');
      } catch (error) {
        el.disabled = false;
        toast(error?.message || '打卡失败', 'error');
      }
    });
  });
}

function miniTaskRow(task) {
  const due = dueInfo(task.due);
  return `<div class="mini-row">
    <button class="check" data-action="toggle-task" data-id="${esc(task.id)}" aria-label="完成任务">${icon('check', 11)}</button>
    <div class="mini-main">
      <div class="mini-title">${esc(task.title)}</div>
      <div class="mini-meta">${task.priority === 'high' ? '重要 · ' : ''}${esc(due.label)}</div>
    </div>
  </div>`;
}

function miniEventRow(ev) {
  const time = ev.allDay ? '全天' : String(ev.start || '').slice(11, 16) || '—';
  return `<div class="mini-row">
    <span class="mini-time">${esc(time)}</span>
    <div class="mini-main">
      <div class="mini-title">${esc(ev.title)}</div>
      ${ev.place ? `<div class="mini-meta">${esc(ev.place)}</div>` : ''}
    </div>
  </div>`;
}

function miniHabitRow(h) {
  return `<div class="mini-habit">
    <div class="mini-main">
      <div class="mini-title">${esc(h.name)}</div>
      <div class="mini-meta">连续 ${h.streak || 0} 天 · 累计 ${h.total || 0} 天</div>
    </div>
    <button class="btn ${h.doneToday ? 'btn-ghost' : 'btn-primary'} btn-sm" data-action="habit-checkin" data-id="${esc(h.id)}" data-undo="${h.doneToday ? '1' : ''}">
      ${h.doneToday ? '已打卡 ✓' : '打卡'}
    </button>
  </div>`;
}

function renderDashboard() {
  const open = state.tasks.filter((t) => !t.done);
  const today = open.filter((t) => t.due && String(t.due).slice(0, 10) === todayKey());
  const overdue = open.filter((t) => t.due && String(t.due).slice(0, 10) < todayKey());
  const recentNotes = state.notes.slice(0, 3);
  const recentMemories = state.memories.slice(-3).reverse();
  const brief = state.brief;
  const todayEvents = (state.calendarEvents || [])
    .filter((ev) => String(ev.start || '').slice(0, 10) === todayKey())
    .sort((a, b) => (a.allDay === b.allDay ? String(a.start).localeCompare(String(b.start)) : (a.allDay ? -1 : 1)));
  const habits = (state.habits || []).slice(0, 5);
  const heroLine = overdue.length
    ? '有一件事已经过期了。我不催，但它在档案里。'
    : open.length
      ? '今天也请把不想记的事交给我。'
      : '今天没有硬性截止。你可以先发呆五分钟。';

  return `
    <section class="hero">
      <div class="hero-watermark"><img src="/brand-emblem.png" alt="" /></div>
      <div class="hero-kicker">SZU · LIYUAN / CENTRAL SECRETARIAT</div>
      <h1>${greeting()}，${esc(displayName())}。</h1>
      <p class="hero-copy">${heroLine}</p>
      <div class="hero-meta">
        <span>${formatChineseDate()}</span>
        <span class="dot-sep"></span>
        <span>${hasKey() ? 'DEEPSEEK LINKED' : 'LOCAL MODE'}</span>
        <span class="dot-sep"></span>
        <span>MOONTRACE v0.1.0</span>
      </div>
    </section>

    <div class="stat-row">
      <div class="stat"><div class="stat-label">OPEN TASKS</div><div class="stat-value">${open.length}<small>项未完成</small></div></div>
      <div class="stat"><div class="stat-label">DUE TODAY</div><div class="stat-value">${today.length}<small>项今天到期</small></div></div>
      <div class="stat"><div class="stat-label">ARCHIVE</div><div class="stat-value">${state.notes.length}<small>份资料</small></div></div>
      <div class="stat"><div class="stat-label">MEMORY</div><div class="stat-value">${state.memories.length}<small>条记忆</small></div></div>
    </div>

    <div class="dash-grid">
      <section class="card brief-card">
        <div class="card-head">
          <div><span class="eyebrow">DAILY BRIEF</span><h2>今日简报</h2></div>
          <button class="btn btn-ghost btn-sm" data-action="generate-brief">${brief ? '刷新' : '生成'}</button>
        </div>
        <div class="card-body">
          ${brief
            ? `<div class="brief-content">${renderText(brief.content)}</div>
               <div class="brief-foot">GENERATED ${esc(formatTime(brief.updatedAt))} · ${brief.mode === 'deepseek' ? 'DEEPSEEK' : 'LOCAL'}${brief.usage ? ` · ↑${tokenText(brief.usage.promptTokens)} ↓${tokenText(brief.usage.completionTokens)} · ${moneyText(usageCostOf(brief.usage))}` : ''}</div>`
            : `<div class="empty">今天的简报还没生成。<br>点右上角，让月痕把今天理一遍。</div>`}
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <div><span class="eyebrow">TODAY / DEADLINES</span><h2>今日任务</h2></div>
          <button class="link-btn" data-action="nav" data-view="tasks">全部 ${icon('arrow', 12)}</button>
        </div>
        <div class="card-body">
          ${open.length
            ? `<div class="mini-list">${open.slice(0, 5).map(miniTaskRow).join('')}</div>`
            : `<div class="empty">今天没有未完成的任务。<br>这很好，也可能是你在逃避。</div>`}
        </div>
      </section>
    </div>

    <div class="dash-grid">
      <section class="card">
        <div class="card-head">
          <div><span class="eyebrow">TODAY / SCHEDULE</span><h2>今日日程</h2></div>
          <button class="link-btn" data-action="nav" data-view="agenda">日程 ${icon('arrow', 12)}</button>
        </div>
        <div class="card-body">
          ${todayEvents.length
            ? `<div class="mini-list">${todayEvents.slice(0, 5).map(miniEventRow).join('')}</div>`
            : `<div class="empty">今天没有安排。</div>`}
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <div><span class="eyebrow">TODAY / HABITS</span><h2>今日打卡</h2></div>
          <button class="link-btn" data-action="nav" data-view="agenda">全部 ${icon('arrow', 12)}</button>
        </div>
        <div class="card-body">
          ${habits.length
            ? `<div class="mini-list">${habits.map(miniHabitRow).join('')}</div>`
            : `<div class="empty">还没有长期坚持的事。<br>去日程页加一个。</div>`}
        </div>
      </section>
    </div>

    <div class="dash-grid lower">
      <section class="card">
        <div class="card-head">
          <div><span class="eyebrow">ARCHIVE / NOTES</span><h2>资料库</h2></div>
          <button class="link-btn" data-action="nav" data-view="library">查看全部 ${icon('arrow', 12)}</button>
        </div>
        <div class="card-body">
          ${recentNotes.length
            ? recentNotes.map((note) => `<div class="note-row" data-action="edit-note" data-id="${esc(note.id)}"><div class="note-row-title">${esc(note.title)}</div><div class="note-row-meta">${formatShortDate(note.updatedAt)} · ${note.tags?.length ? esc(note.tags.join(' / ')) : '未分类'}</div></div>`).join('')
            : `<div class="empty">还没有资料。<br>课程笔记、链接、想记住的话，都可以放进来。</div>`}
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <div><span class="eyebrow">MEMORY / WHAT SHE KNOWS</span><h2>她记得</h2></div>
          <button class="link-btn" data-action="nav" data-view="memory">全部记忆 ${icon('arrow', 12)}</button>
        </div>
        <div class="card-body">
          ${recentMemories.length
            ? recentMemories.map((memory) => `<div class="memory-quote">${esc(memory.text)}</div>`).join('')
            : `<div class="empty">她还没有记住什么。<br>你可以说“记住：我周三晚上有课”。</div>`}
        </div>
      </section>
    </div>`;
}

// ---------- Chat ----------

function messageHtml(message) {
  const role = message.role === 'user' ? 'user' : 'assistant';
  const mode = message.meta?.mode;
  const usage = message.meta?.usage;
  const tag = role === 'assistant' && mode && mode !== 'deepseek'
    ? `<span class="mode-tag">${mode === 'error' ? '连接失败' : mode === 'proactive' ? '主动' : '离线'}</span>`
    : '';
  const costTag = usage
    ? `<span class="mode-tag">↑${tokenText(usage.promptTokens)} ↓${tokenText(usage.completionTokens)} · ${moneyText(usageCostOf(usage))}</span>`
    : '';
  const speakBtn = role === 'assistant'
    ? `<button class="speak-btn" data-action="speak-msg" data-id="${esc(message.id)}" title="朗读这条" aria-label="朗读这条">${icon('speaker', 12)}</button>`
    : '';
  return `<div class="msg ${role}" data-msg-id="${esc(message.id)}">
    <div class="avatar">${role === 'assistant' ? 'N' : esc(firstName())}</div>
    <div class="msg-body">
      <div class="bubble">${renderText(message.content)}</div>
      <div class="msg-meta">${role === 'assistant' ? '月痕' : '你'} · ${formatTime(message.createdAt)}${tag}${costTag}${speakBtn}</div>
    </div>
  </div>`;
}

function welcomeHtml() {
  return `<div class="chat-welcome">
    <div class="brand-emblem"><img src="/brand-emblem.png" alt="月痕" /></div>
    <h2>我在。</h2>
    <p>${esc(displayName())}，今天想先处理哪一件？</p>
    <div class="prompt-chips">
      <button class="prompt-chip" data-action="prompt" data-text="今天有什么安排？">今天有什么安排？</button>
      <button class="prompt-chip" data-action="prompt" data-text="帮我理一下今天最该做的事">帮我理一下今天</button>
      <button class="prompt-chip" data-action="prompt" data-text="记住：我周三晚上有课">记住一件事</button>
      <button class="prompt-chip" data-action="prompt" data-text="给我一句提醒">给我一句提醒</button>
    </div>
  </div>`;
}

function chatMessagesHtml() {
  if (!state.messages.length) return welcomeHtml();
  return state.messages.map(messageHtml).join('') + (state.chatBusy ? `<div class="msg assistant"><div class="avatar">N</div><div class="msg-body"><div class="bubble typing"><i></i><i></i><i></i></div></div></div>` : '');
}

function renderChatMessages() {
  const box = document.getElementById('messages');
  if (!box) return;
  box.innerHTML = chatMessagesHtml();
  scrollChat();
}

// 主动消息由服务端写入 messages.json；这里只把新出现的消息接进当前聊天，
// 不重建整个聊天区，避免又把正在翻记录的人拽回底部。
async function syncProactiveMessages() {
  const data = await api('/api/messages?limit=80');
  const messages = Array.isArray(data.messages) ? data.messages : [];
  if (!messages.length) return;
  const known = new Set(state.messages.map((message) => message.id));
  const incoming = messages.filter((message) => !known.has(message.id));
  if (!incoming.length) return;

  const box = document.getElementById('messages');
  const atBottom = box ? box.scrollHeight - box.scrollTop - box.clientHeight < 90 : true;
  const previousTop = box ? box.scrollTop : 0;
  state.messages = messages;
  if (!box) return;

  const welcome = box.querySelector('.chat-welcome');
  if (welcome) welcome.remove();
  box.insertAdjacentHTML('beforeend', incoming.map(messageHtml).join(''));
  if (atBottom) box.scrollTop = box.scrollHeight;
  else box.scrollTop = previousTop;
  if (incoming.some((message) => message.meta?.mode === 'proactive')) {
    toast('月痕主动发来一条消息');
  }
}

function scrollChat() {
  requestAnimationFrame(() => {
    const box = document.getElementById('messages');
    if (box) box.scrollTop = box.scrollHeight;
  });
}

function resumeBannerHtml() {
  const resume = state.presence?.resume;
  if (!resume || resume.acknowledged) return '';
  const gap = resume.gap || {};
  const mins = Math.max(1, Math.round(Number(gap.ms || 0) / 60000));
  return `<div class="resume-banner">
    <div class="resume-banner-mark">${icon('presence', 18)}</div>
    <div class="resume-banner-body">
      <div class="resume-banner-title">我回来时，发现你离开过 ${mins} 分钟</div>
      <div class="resume-banner-text">${esc(String(resume.reportText || '').replace(/\n/g, ' ')).slice(0, 320)}${String(resume.reportText || '').length > 320 ? '……' : ''}</div>
      <div class="resume-banner-actions">
        <button class="link-btn" data-action="nav" data-view="presence">看完整接入状态 ${icon('arrow', 11)}</button>
        <button class="link-btn" data-action="presence-ack">这段我知道了</button>
      </div>
    </div>
  </div>`;
}

function radarCardHtml() {
  const radar = state.bridge?.radar || { enabled: false, items: [] };
  const radarItems = Array.isArray(radar.items) ? radar.items : [];
  return `<div class="card side-card side-radar">
          <h3>替你留意 <span class="side-radar-state">${radar.enabled ? '筛选中' : '未开启'}</span></h3>
          ${radarItems.length
            ? radarItems.slice(0, 4).map((item) => `
              <div class="side-radar-item">
                <div class="side-radar-top">${esc(item.chatName || '')}${item.urgency ? ` · ${esc(item.urgency)}` : ''}</div>
                <div class="side-radar-text">${esc(String(item.text || '').slice(0, 140))}</div>
                ${item.reason ? `<div class="side-radar-why">为什么：${esc(item.reason)}</div>` : ''}
                ${item.suggestedReply ? `<div class="side-radar-reply">${esc(String(item.suggestedReply).slice(0, 120))}</div>` : ''}
                <div class="side-radar-actions">
                  ${item.suggestedReply ? `<button class="btn btn-ghost btn-sm" data-action="copy-radar" data-id="${esc(item.id)}">复制建议</button>` : ''}
                  <button class="btn btn-ghost btn-sm" data-action="radar-ack" data-id="${esc(item.id)}">知道了</button>
                </div>
              </div>`).join('')
            : `<div class="side-radar-empty">${radar.enabled ? '暂时没有需要你处理的消息。' : '开启后，只把作业、通知、@你这类消息放到这里。'}</div>`}
          <div class="side-radar-actions" style="margin-top:10px">
            ${radar.enabled
              ? `<button class="btn btn-ghost btn-sm" data-action="radar-scan">立即看</button><button class="btn btn-ghost btn-sm" data-action="radar-stop">暂停</button>`
              : `<button class="btn btn-soft btn-sm" data-action="radar-start">开启筛选</button>`}
          </div>
        </div>`;
}

function syncResumeBanner() {
  const panel = document.querySelector('.chat-panel');
  if (!panel) return;
  const existing = panel.querySelector('.resume-banner');
  const html = resumeBannerHtml();
  if (!html) {
    if (existing) existing.remove();
    return;
  }
  if (existing) existing.outerHTML = html;
  else panel.querySelector('.chat-head')?.insertAdjacentHTML('afterend', html);
}

function renderChat() {
  const open = state.tasks.filter((t) => !t.done);
  const today = open.filter((t) => t.due && String(t.due).slice(0, 10) === todayKey());
  const upcoming = open
    .filter((t) => t.due && String(t.due).slice(0, 10) > todayKey())
    .sort((a, b) => String(a.due).localeCompare(String(b.due)))
    .slice(0, 3);
  return `
    <div class="chat-layout">
      <section class="card chat-panel">
        <div class="chat-head">
          <div class="brand-emblem"><img src="/brand-emblem.png" alt="月痕" /></div>
          <div>
            <div class="chat-head-title">月痕</div>
            <div class="chat-head-sub">MOONTRACE / CENTRAL SECRETARIAT</div>
          </div>
          <button class="voice-chip ${state.voice.on ? 'on' : ''}" data-action="toggle-voice" title="${state.voice.on ? '语音已开启，点击静音' : '语音已关闭，点击开启'}" aria-pressed="${state.voice.on}">
            ${icon(state.voice.on ? 'speaker' : 'mute', 13)}<span>${state.voice.on ? '语音' : '静音'}</span>
          </button>
          <span class="status-pill ${hasKey() ? 'online' : 'offline'}"><span class="status-dot ${hasKey() ? '' : 'offline'}"></span>${hasKey() ? 'ONLINE' : 'LOCAL'}</span>
        </div>
        ${resumeBannerHtml()}
        <div class="messages" id="messages">${chatMessagesHtml()}</div>
        <div class="voice-bar" id="voice-bar" hidden>
          <span class="voice-dot"></span>
          <span class="voice-text">正在听……</span>
          <button class="voice-stop" type="button" data-action="stop-voice">停下</button>
        </div>
        <form class="chat-form" id="chat-form">
          <button class="mic-btn" id="mic-btn" type="button" data-action="toggle-mic" title="点击说话" aria-label="语音输入" aria-pressed="false">${icon('mic', 18)}</button>
          <textarea class="chat-input" id="chat-input" rows="1" placeholder="对月痕说，或者点左边的麦克风……"></textarea>
          <button class="send-btn" type="submit" aria-label="发送">${icon('send', 17)}</button>
        </form>
        <div class="chat-hint">ENTER 发送 · SHIFT+ENTER 换行 · 麦克风说话 · ${hasKey() ? 'DEEPSEEK CONNECTED' : 'LOCAL MODE / 配置 KEY 后可真正对话'}</div>
      </section>
      <aside class="chat-side">
        <div class="card side-card">
          <h3>她记得</h3>
          ${state.memories.length
            ? state.memories.slice(-4).reverse().map((m) => `<div class="side-memory">${esc(m.text)}</div>`).join('')
            : `<div class="side-memory" style="color:var(--faint)">还没有记忆。说“记住：……”即可。</div>`}
          <div class="card-link"><button class="link-btn" data-action="nav" data-view="memory">管理记忆 ${icon('arrow', 11)}</button></div>
        </div>
        <div class="card side-card">
          <h3>今天</h3>
          ${today.length
            ? today.slice(0, 5).map((t) => `<div class="side-task"><span>${esc(t.title)}</span><span class="due ${dueInfo(t.due).cls}">${esc(dueInfo(t.due).label)}</span></div>`).join('')
            : `<div class="side-memory" style="color:var(--faint)">今天没有到期任务。</div>`}
          ${upcoming.length
            ? `<div class="side-subhead">接下来</div>${upcoming.map((t) => `<div class="side-task"><span>${esc(t.title)}</span><span class="due ${dueInfo(t.due).cls}">${esc(dueInfo(t.due).label)}</span></div>`).join('')}`
            : ''}
        </div>
        ${radarCardHtml()}
        <div class="card side-card">
          <h3>状态</h3>
          <div class="system-line"><span>MODEL</span><strong>${esc(state.settings?.model || 'deepseek-chat')}</strong></div>
          <div class="system-line"><span>MODE</span><strong>${hasKey() ? '在线' : '离线'}</strong></div>
          <div class="system-line"><span>TODAY</span><strong>${tokenText(state.usage?.today?.totalTokens)} tokens</strong></div>
          <div class="system-line"><span>COST</span><strong>${moneyText(state.usage?.today?.cost)}</strong></div>
          <div class="system-line"><span>MEMORY</span><strong>${state.memories.length} 条</strong></div>
          <div class="system-line"><span>ACCESS</span><strong id="presence-access">${presenceShort()}</strong></div>
        </div>
      </aside>
    </div>`;
}

function autoResize(el) {
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
}

function bindChat() {
  const form = document.getElementById('chat-form');
  const input = document.getElementById('chat-input');
  if (!form || !input) return;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || state.chatBusy) return;
    input.value = '';
    autoResize(input);
    sendChat(text);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  input.addEventListener('input', () => autoResize(input));
  autoResize(input);
  scrollChat();
  updateVoiceUi();
}

async function sendChat(text, options = {}) {
  if (!text.trim() || state.chatBusy) return;
  state.chatBusy = true;
  let replyMessage = null;
  const temp = {
    id: 'temp',
    role: 'user',
    content: text,
    createdAt: new Date().toISOString(),
  };
  state.messages.push(temp);
  renderChatMessages();
  try {
    const response = await api('/api/chat', {
      method: 'POST',
      body: JSON.stringify({ message: text }),
    });
    state.messages = state.messages.filter((m) => m.id !== 'temp');
    state.messages.push(response.userMessage, response.assistantMessage);
    replyMessage = response.assistantMessage;
    if (response.presence) {
      state.presence = response.presence;
      if (response.presence.resume?.acknowledged) document.querySelector('.resume-banner')?.remove();
    }
    if (response.sync?.length) {
      if (response.user) state.user = response.user;
      if (response.memories) state.memories = response.memories;
      if (response.tasks) state.tasks = response.tasks;
      toast(`已同步到网站：${response.sync.join('、')}`);
      if (['profile', 'memory', 'tasks'].includes(state.view)) renderView();
    }
    await refreshUsage();
  } catch (error) {
    state.messages = state.messages.filter((m) => m.id !== 'temp');
    state.messages.push({
      id: `err_${Date.now()}`,
      role: 'assistant',
      content: `连接失败。${error.message}`,
      createdAt: new Date().toISOString(),
      meta: { mode: 'error' },
    });
    toast(error.message, 'error');
  } finally {
    state.chatBusy = false;
    renderChatMessages();
    if (!options.fromVoice) document.getElementById('chat-input')?.focus();
    // 语音：她说完 —— 有回复时念出来；免提模式下念完继续听
    const wantVoice = state.voice.on && state.voice.autoSpeak && replyMessage && state.view === 'chat';
    if (wantVoice) {
      speak(replyMessage.content, {
        messageId: replyMessage.id,
        onDone: () => {
          if (state.voice.handsFree && state.view === 'chat') startListening();
        },
      });
    } else if (state.voice.handsFree && state.view === 'chat') {
      voice.restartTimer = setTimeout(() => {
        if (!voice.listening && state.view === 'chat') startListening();
      }, 700);
    }
  }
}

// ---------- Voice / 语音 ----------

const voice = {
  voices: [],
  ready: false,
  speaking: false,
  listening: false,
  interim: '',
  speakingId: null,
  rec: null,
  restartTimer: null,
  ctx: null,
  warned: false,
  hooked: false,
  // 浏览器朗读这次会话里失败过：后面直接走服务端音色，不再每句都先撞一次墙
  browserBroken: false,
  // 本地克隆音色（服务端 CosyVoice2）
  clone: { checked: false, available: false, ready: false, loading: false, loadMs: 0, error: '', edge: false },
  audio: null,
  audioUrl: '',
  abort: null,
  playSeq: 0,
  pollTimer: null,
};

let sttSession = 0;

const VOICE_MALE = /yunxi|yunjian|yunyang|yunjie|yunfeng|yunhao|yunze|yunye|yunkai|kangkang|云希|云健|云扬|云哲|云野|云凯|康康|male/i;
const VOICE_FEMALE = /xiaoxiao|xiaoyi|xiaomo|xiaoxuan|xiaohan|xiaochen|xiaoyu|xiaobei|xiaoni|huihui|yaoyao|晓晓|晓伊|晓莫|晓萱|晓涵|晓辰|晓雨|慧慧|瑶瑶|female/i;
const VOICE_NATURAL = /natural|online|neural|premium|enhanced/i;

function clampNum(value, min, max) {
  const num = Number(value);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, num));
}

function synth() {
  return window.speechSynthesis || null;
}

function voiceSupported() {
  return Boolean(synth()) && typeof window.SpeechSynthesisUtterance === 'function';
}

function sttSupported() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

function micAllowedContext() {
  return window.isSecureContext || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
}

function saveVoicePrefs() {
  try {
    localStorage.setItem(VOICE_STORE_KEY, JSON.stringify(state.voice));
  } catch {
    // 隐私模式下可能写不进去，不影响本次使用
  }
}

function refreshVoices() {
  const s = synth();
  if (!s) return;
  if (!voice.hooked) {
    voice.hooked = true;
    const update = () => refreshVoices();
    try { s.addEventListener('voiceschanged', update); } catch { /* ignore */ }
    s.onvoiceschanged = update;
    // 有些浏览器第一次拿到的列表是空的，稍后再补一次
    setTimeout(update, 500);
    setTimeout(update, 1500);
  }
  const list = s.getVoices() || [];
  if (list.length) {
    voice.voices = list;
    voice.ready = true;
    refreshVoiceOptions();
  }
}

function scoreVoice(v) {
  const name = String(v.name || '');
  const lang = String(v.lang || '');
  let score = 0;
  if (/^zh/i.test(lang)) score += 60;
  if (/^zh[-_]CN/i.test(lang)) score += 14;
  if (VOICE_NATURAL.test(name)) score += 26;
  if (VOICE_FEMALE.test(name)) score += 14;
  if (VOICE_MALE.test(name)) score -= 40;
  if (/google/i.test(name)) score += 6;
  if (!v.localService) score += 2;
  return score;
}

function bestVoice() {
  if (!voice.voices.length) return null;
  const zh = voice.voices.filter((v) => /^zh/i.test(String(v.lang || '')));
  const pool = zh.length ? zh : voice.voices;
  return pool.slice().sort((a, b) => scoreVoice(b) - scoreVoice(a))[0] || null;
}

function selectedVoice() {
  const chosen = voice.voices.find((v) => v.voiceURI === state.voice.voiceURI);
  return chosen || bestVoice();
}

// 退回浏览器声音时，告诉她用的是哪个系统音色（"Microsoft Huihui - Chinese (Simplified, PRC)" → "慧慧"）
function browserVoiceLabel() {
  const v = selectedVoice();
  if (!v) return '浏览器自带声音';
  const name = String(v.name || '').replace(/^Microsoft\s+/i, '').split(/\s+-\s+/)[0].trim();
  return name || '浏览器自带声音';
}

function voiceOptionsHtml() {
  const list = voice.voices.slice().sort((a, b) => scoreVoice(b) - scoreVoice(a));
  if (!list.length) return '<option value="">（还没检测到音色）</option>';
  const best = bestVoice();
  return list
    .map((v) => {
      const tag = `${v.localService ? '' : ' · 在线'}${best && v.voiceURI === best.voiceURI ? ' · 推荐' : ''}`;
      const label = `${v.name} · ${v.lang}${tag}`;
      const selected = state.voice.voiceURI === v.voiceURI ? ' selected' : '';
      return `<option value="${esc(v.voiceURI)}"${selected}>${esc(label)}</option>`;
    })
    .join('');
}

function refreshVoiceOptions() {
  const select = document.getElementById('v-voice');
  if (select) select.innerHTML = voiceOptionsHtml();
  const current = document.getElementById('voice-current');
  if (current) current.textContent = `当前音色：${browserVoiceLabel()}`;
  const count = document.getElementById('v-count');
  if (count) {
    if (!voice.voices.length) {
      count.textContent = '还没检测到音色';
    } else {
      const natural = voice.voices.filter((v) => /^zh/i.test(String(v.lang || '')) && VOICE_NATURAL.test(String(v.name || ''))).length;
      count.textContent = natural
        ? `${voice.voices.length} 个音色 · 其中 ${natural} 个自然语音`
        : `${voice.voices.length} 个音色 · 没检测到自然语音，声音会偏机械`;
    }
  }
}

// 把回复整理成"能念出来"的句子：去代码块、去符号、换行变句号
function speechText(raw) {
  let t = String(raw ?? '');
  t = t.replace(/```[\s\S]*?```/g, '（代码省略）');
  t = t.replace(/`([^`]+)`/g, '$1');
  t = t.replace(/\*\*([^*]+)\*\*/g, '$1');
  t = t.replace(/^#{1,6}\s*/gm, '');
  t = t.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  t = t.replace(/https?:\/\/\S+/g, '链接');
  t = t.replace(/^\s*[-*•]\s*/gm, '');
  t = t.replace(/[*#>~]/g, '');
  t = t.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '');
  t = t.replace(/[·•|｜]/g, '，');
  t = t.replace(/→/g, '，');
  t = t.replace(/\s*\n+\s*/g, '。');
  t = t.replace(/[ \t]+/g, ' ');
  t = t.replace(/。{2,}/g, '。');
  t = t.replace(/^[，。；、\s]+/, '');
  return t.trim().slice(0, 1200);
}

function splitSpeech(text, max = 120) {
  const parts = String(text)
    .split(/(?<=[。！？!?；;…])/)
    .map((s) => s.trim())
    .filter(Boolean);
  const out = [];
  let buf = '';
  for (const part of parts) {
    if (!buf) buf = part;
    else if ((buf + part).length <= max) buf += part;
    else {
      out.push(buf);
      buf = part;
    }
  }
  if (buf) out.push(buf);
  return out;
}

function markSpeaking(id) {
  const box = document.getElementById('messages');
  if (box) {
    box.querySelectorAll('.msg.speaking').forEach((node) => node.classList.remove('speaking'));
    if (id) {
      const node = box.querySelector(`.msg[data-msg-id="${CSS.escape(String(id))}"]`);
      if (node) node.classList.add('speaking');
    }
  }
  document.body.classList.toggle('norma-speaking', Boolean(id));
}

function stopSpeaking() {
  const s = synth();
  if (s) {
    try { s.cancel(); } catch { /* ignore */ }
  }
  voice.playSeq += 1;
  stopCloneAudio();
  voice.speaking = false;
  voice.speakingId = null;
  voice.statusNote = '';
  markSpeaking(null);
  updateVoiceUi();
}

// ---------- 本地克隆音色（已停用，仅保留代码备查） ----------

function cloneEngineOn() {
  return false;
}

async function refreshTtsStatus() {
  try {
    const response = await fetch('/api/tts/status', { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) throw new Error(`状态 ${response.status}`);
    const data = await response.json();
    voice.clone = {
      checked: true,
      available: Boolean(data.available && data.enabled),
      ready: Boolean(data.ready),
      loading: Boolean(data.loading),
      loadMs: Number(data.loadMs) || 0,
      lastMs: Number(data.lastMs) || 0,
      queue: Number(data.queue) || 0,
      idleMin: Number(data.idleMin) || 0,
      error: String(data.lastError || ''),
      // 云端没有本地克隆音色时，服务端可以用 edge-tts 合成；有它就不用退回浏览器声音
      edge: Boolean(data.edge),
    };
    if (voice.clone.loading && !voice.pollTimer) {
      voice.pollTimer = setInterval(async () => {
        await refreshTtsStatus();
        if (!voice.clone.loading && voice.pollTimer) {
          clearInterval(voice.pollTimer);
          voice.pollTimer = null;
        }
      }, 3000);
    }
    updateVoiceUi();
    return voice.clone;
  } catch (error) {
    voice.clone = {
      checked: true,
      available: false,
      ready: false,
      loading: false,
      loadMs: 0,
      idleMin: 0,
      error: error.message,
      edge: false,
    };
    // 服务可能正在重启：8 秒后再问一次，别让页面一直以为语音坏了
    if (voice.cloneRetry) clearTimeout(voice.cloneRetry);
    voice.cloneRetry = setTimeout(() => {
      voice.cloneRetry = null;
      refreshTtsStatus();
    }, 8000);
    updateVoiceUi();
    return voice.clone;
  }
}

async function warmTts(options = {}) {
  try {
    const response = await fetch('/api/tts/warm', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (!response.ok) throw new Error(`状态 ${response.status}`);
    if (!options.silent) toast('正在加载月痕的音色，大约 1 分钟。');
  } catch {
    // 状态接口会给出错误原因
  }
  refreshTtsStatus();
}

function stopCloneAudio() {
  const audio = voice.audio;
  voice.audio = null;
  if (audio) {
    try { audio.onended = null; audio.onerror = null; audio.pause(); } catch { /* ignore */ }
  }
  if (typeof voice.stopPlay === 'function') {
    const stop = voice.stopPlay;
    voice.stopPlay = null;
    try { stop(); } catch { /* ignore */ }
  }
  if (voice.audioUrl) {
    try { URL.revokeObjectURL(voice.audioUrl); } catch { /* ignore */ }
    voice.audioUrl = '';
  }
  if (Array.isArray(voice.aborts)) {
    for (const ctrl of voice.aborts) {
      try { ctrl.abort(); } catch { /* ignore */ }
    }
    voice.aborts = [];
  }
  if (voice.abort) {
    try { voice.abort.abort(); } catch { /* ignore */ }
    voice.abort = null;
  }
}

function setVoiceNote(text) {
  voice.statusNote = text || '';
  updateVoiceUi();
}

// 切成 1~2 句一段（约 5~8 秒音频）：段小，下一段合成得快，能顺着接上；
// 不要切成三百字一整段，否则第一句念完了还在等后面合成，听起来就是卡住。
// 逗号也切：遇到一个不带句号的超长句时，才不会一次性合成四十秒的音频。
function cloneChunks(text, max = 60) {
  const pieces = String(text || '')
    .split(/(?<=[。！？!?；;…，,、：:])/)
    .map((s) => s.trim())
    .filter(Boolean);
  const chunks = [];
  let buf = '';
  for (const piece of pieces) {
    // 第一段短一点，先出声；后面每段大一点，减少参考音重复编码的开销
    const limit = chunks.length === 0 ? 26 : max;
    if (!buf) buf = piece;
    else if ((buf + piece).length <= limit) buf += piece;
    else {
      chunks.push(buf);
      buf = piece;
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

// 一次合成请求；返回 blob
async function fetchCloneAudio(text, signal, attempt = 0) {
  const response = await fetch('/api/tts', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      speed: clampNum(state.voice.rate, 0.6, 1.4),
    }),
    signal,
  });
  if (!response.ok) {
    // 服务端模型还没就绪会回 503：等几秒重试一次，比立刻退回浏览器声音好
    if (response.status === 503 && attempt < 1) {
      await new Promise((resolve) => setTimeout(resolve, 4000));
      if (signal && signal.aborted) throw new DOMException('aborted', 'AbortError');
      return fetchCloneAudio(text, signal, attempt + 1);
    }
    let message = `合成失败（${response.status}）`;
    try {
      const data = await response.json();
      if (data && data.error) message = data.error;
    } catch {
      // 忽略
    }
    throw new Error(message);
  }
  return response.blob();
}

async function speakClone(text, options = {}) {
  const say = speechText(text);
  if (!say) return;
  const chunks = cloneChunks(say);
  if (!chunks.length) return;
  let status = voice.clone;
  // 页面打开时没问过服务端状态：先问一次（问过之后缓存，避免每次开口都打接口）
  if (!status.checked) status = await refreshTtsStatus();
  // 本地克隆音色不可用、但服务端能走 edge-tts 时，仍然用服务端合成（云端就是这种情况）
  if (!status.available && !status.edge) {
    speakBrowser(say, options);
    return;
  }
  if (!status.ready && !status.edge) {
    const note = status.loading
      ? `月痕的音色还在加载，先用系统声音「${browserVoiceLabel()}」顶着。`
      : `月痕音色没启动，先用系统声音「${browserVoiceLabel()}」顶着。`;
    toast(note);
    if (!status.loading) warmTts();
    speakBrowser(say, options);
    return;
  }

  stopSpeaking();
  const session = voice.playSeq;
  const speakId = options.messageId || null;
  voice.speaking = true;
  voice.speakingId = speakId;
  markSpeaking(speakId);
  updateVoiceUi();
  playChime('speak');

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    voice.speaking = false;
    voice.speakingId = null;
    voice.statusNote = '';
    markSpeaking(null);
    updateVoiceUi();
    if (typeof options.onDone === 'function') options.onDone();
  };
  const canceled = () => session !== voice.playSeq;

  // 预取：始终让后面两段先排队合成，轮到它时音频已经好了，听起来才连续
  const pending = new Map();
  const LOOKAHEAD = 2;
  const prefetch = (index) => {
    if (index >= chunks.length || pending.has(index)) return pending.get(index);
    const ctrl = new AbortController();
    if (!Array.isArray(voice.aborts)) voice.aborts = [];
    voice.aborts.push(ctrl);
    const task = fetchCloneAudio(chunks[index], ctrl.signal).then(
      (blob) => ({ blob }),
      (error) => ({ error }),
    );
    pending.set(index, task);
    return task;
  };

  try {
    prefetch(0);
    for (let i = 0; i < chunks.length; i += 1) {
      if (canceled()) return;
      for (let k = 1; k <= LOOKAHEAD; k += 1) prefetch(i + k);
      setVoiceNote(i === 0 ? '月痕正在开口……' : '月痕还在说……');
      const result = await pending.get(i);
      pending.delete(i);
      if (canceled()) return;
      if (result.error) throw result.error;
      const url = URL.createObjectURL(result.blob);
      voice.audioUrl = url;
      const audio = new Audio(url);
      voice.audio = audio;
      setVoiceNote('月痕正在说……点“停下”可以打断。');
      await new Promise((resolve, reject) => {
        voice.stopPlay = resolve;
        audio.onended = () => resolve();
        audio.onerror = () => reject(new Error('播放失败'));
        audio.play().catch(reject);
      });
      voice.stopPlay = null;
      stopCloneAudio();
      if (canceled()) return;
    }
    finish();
  } catch (error) {
    if (canceled() || error.name === 'AbortError') return;
    voice.clone.error = error.message || '合成失败';
    voice.speaking = false;
    voice.speakingId = null;
    voice.statusNote = '';
    markSpeaking(null);
    updateVoiceUi();
    toast(`月痕音色这次没合成出来（${voice.clone.error}），先用系统声音「${browserVoiceLabel()}」顶着。`, 'error');
    speakBrowser(say, options);
  }
}

function speakBrowser(text, options = {}) {
  if (!voiceSupported()) {
    toast('这个浏览器不能朗读，请用 Edge 或 Chrome 打开。', 'error');
    return;
  }
  if (!voice.ready) refreshVoices();
  if (!state.voice.on && !options.force) return;
  const chunks = splitSpeech(speechText(text));
  if (!chunks.length) return;
  stopSpeaking();
  const s = synth();
  const v = selectedVoice();
  const speakId = options.messageId || null;
  voice.speaking = true;
  voice.speakingId = speakId;
  markSpeaking(speakId);
  updateVoiceUi();
  playChime('speak');

  let index = 0;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    voice.speaking = false;
    voice.speakingId = null;
    markSpeaking(null);
    updateVoiceUi();
    if (typeof options.onDone === 'function') options.onDone();
  };
  const next = () => {
    if (!voice.speaking) return; // 被中途打断
    if (index >= chunks.length) {
      finish();
      return;
    }
    const chunk = chunks[index++];
    const utter = new SpeechSynthesisUtterance(chunk);
    if (v) {
      utter.voice = v;
      utter.lang = v.lang || state.voice.lang || 'zh-CN';
    } else {
      utter.lang = state.voice.lang || 'zh-CN';
    }
    utter.rate = clampNum(state.voice.rate, 0.5, 1.6);
    utter.pitch = clampNum(state.voice.pitch, 0.4, 1.6);
    utter.volume = 1;
    utter.onend = () => setTimeout(next, 70);
    utter.onerror = (event) => {
      const code = event?.error || '';
      if (code === 'interrupted' || code === 'canceled') return;
      if (!voice.warned) {
        voice.warned = true;
        toast(`这条没能读出来${code ? `（${code}）` : ''}。到“设置 → 语音”换一个音色试试。`, 'error');
      }
      if (typeof options.onFail === 'function') {
        try { options.onFail(code); } catch { /* ignore */ }
      }
      finish();
    };
    try {
      s.speak(utter);
    } catch {
      finish();
    }
  };
  // Chrome 里 cancel 后立刻 speak 容易吞掉第一句，缓一下
  setTimeout(next, 60);
}

// 对外统一入口：用系统/浏览器自带的语音念（本地克隆那套已经停用）
function speak(text, options = {}) {
  if (!state.voice.on && !options.force) return;
  // 设置里选的是「月痕本地音色/服务端音色」就直接走服务端（云端会用 edge-tts）
  if (state.voice.engine !== 'browser' || voice.browserBroken) {
    speakClone(text, options);
    return;
  }
  // 选的是浏览器声音：照旧先用它；它报错（系统语音缺失/被占用）时自动换成服务端音色，
  // 并且这一次会话里以后都直接用服务端，不再每句都先失败一遍
  speakBrowser(text, {
    ...options,
    onFail: () => {
      voice.browserBroken = true;
      if (options.__fallback) return;
      speakClone(text, { ...options, __fallback: true });
    },
  });
}

function playChime(kind) {
  if (!state.voice.chime) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!voice.ctx) voice.ctx = new Ctx();
    const ctx = voice.ctx;
    if (ctx.state === 'suspended') ctx.resume();
    const notes = kind === 'listen' ? [560, 840] : [840, 1260];
    const start = ctx.currentTime + 0.02;
    notes.forEach((freq, i) => {
      const at = start + i * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.linearRampToValueAtTime(0.028, at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.18);
    });
  } catch {
    // 提示音可有可无
  }
}

function updateVoiceUi() {
  const mic = document.getElementById('mic-btn');
  if (mic) {
    mic.classList.toggle('listening', voice.listening);
    mic.setAttribute('aria-pressed', String(voice.listening));
    mic.title = voice.listening ? '正在听……点一下停止' : '点一下说话';
  }
  const bar = document.getElementById('voice-bar');
  if (bar) {
    const show = voice.listening || voice.speaking;
    bar.hidden = !show;
    bar.classList.toggle('listening', voice.listening);
    const textEl = bar.querySelector('.voice-text');
    const stopBtn = bar.querySelector('.voice-stop');
    if (textEl) {
      if (voice.listening) textEl.textContent = voice.interim || '正在听……说完停顿一下，我就接上。';
      else if (voice.speaking) textEl.textContent = voice.statusNote || '月痕正在说……点“停下”可以打断。';
    }
    if (stopBtn) stopBtn.textContent = voice.listening ? '说完了' : '停下';
  }
  const cloneLine = document.getElementById('tts-status');
  if (cloneLine) cloneLine.textContent = ttsStatusLine();
}

function ttsStatusLine() {
  if (state.voice.engine === 'browser') return '现在用浏览器自带的声音，音色不像月痕。';
  const c = voice.clone;
  if (!c.checked) return '正在检查本地音色……';
  if (!c.available) return `本地音色没接上：${c.error || '服务端未启用'}（点右上“启动音色”或看 README）。`;
  if (c.loading) return '本地音色加载中，通常 1 分钟左右；好之前会先用浏览器声音顶着。';
  if (!c.ready) return `本地音色还没就绪：${c.error || '等待启动'}`;
  const seconds = c.loadMs ? `启动用了 ${Math.round(c.loadMs / 1000)} 秒` : '已就绪';
  const idle = voice.clone.idleMin ? `空闲 ${voice.clone.idleMin} 分钟自动释放显存，下次打开网页会自己加载回来` : '常驻内存';
  return `月痕音色就绪（${seconds}）。合成一句大约 ${ttsSpeedHint()}；${idle}。`;
}

function ttsSpeedHint() {
  const ms = Number(voice.clone.lastMs) || 0;
  if (!ms) return '10～30 秒（CPU 版）';
  return `${Math.max(1, Math.round(ms / 1000))} 秒`;
}

function stopListening() {
  sttSession += 1;
  clearTimeout(voice.restartTimer);
  const rec = voice.rec;
  voice.rec = null;
  if (rec) {
    try { rec.abort ? rec.abort() : rec.stop(); } catch { /* ignore */ }
  }
  voice.listening = false;
  voice.interim = '';
  updateVoiceUi();
}

function voiceErrorMessage(code) {
  if (code === 'not-allowed' || code === 'service-not-allowed') return '麦克风被拒绝了。点地址栏左边的图标，把麦克风改成“允许”。';
  if (code === 'no-speech') return '没听到声音。再点一次麦克风。';
  if (code === 'audio-capture') return '没找到麦克风。检查一下设备。';
  if (code === 'network') return '语音识别要联网。检查网络后再试。';
  return `语音识别出错：${code || '未知'}`;
}

function handleVoiceText(text) {
  let said = String(text || '').trim();
  said = said.replace(/^[，,。\s]*?(月痕|诺玛|诺马|moontrace|norma)[，,。\s]*/i, '');
  said = said.replace(/^[，,。\s]+|[，,。\s]+$/g, '');
  if (!said) return;
  // 在月鸣的项目房间里说话，就发到这个房间，别把人踢回主对话
  if (state.view === 'moonring' && state.moonProject) {
    if (state.moonSending) {
      toast('她还在回上一条，等一下再说。');
      return;
    }
    moonSendMessage(said, { fromVoice: true });
    return;
  }
  if (state.chatBusy) {
    toast('她还在想上一条，等一下再说。');
    return;
  }
  if (state.view !== 'chat') {
    navigate('chat');
    setTimeout(() => sendChat(said, { fromVoice: true }), 160);
    return;
  }
  sendChat(said, { fromVoice: true });
}

function startListening() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    toast('这个浏览器不能语音输入，请用 Edge 或 Chrome 打开。', 'error');
    return;
  }
  if (voice.listening) return;
  if (!micAllowedContext()) {
    toast('当前地址不是 HTTPS，浏览器会拦住麦克风。手机端需要 HTTPS 才能说话。', 'error');
    return;
  }
  stopSpeaking();
  sttSession += 1;
  const session = sttSession;
  const rec = new SR();
  rec.lang = state.voice.lang || 'zh-CN';
  rec.continuous = Boolean(state.voice.handsFree);
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  let finalText = '';

  rec.onstart = () => {
    if (session !== sttSession) return;
    voice.listening = true;
    voice.interim = '';
    updateVoiceUi();
    playChime('listen');
  };
  rec.onresult = (event) => {
    if (session !== sttSession) return;
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      if (result.isFinal) finalText += result[0].transcript;
      else interim += result[0].transcript;
    }
    voice.interim = `${finalText}${interim}`.trim();
    updateVoiceUi();
  };
  rec.onerror = (event) => {
    if (session !== sttSession) return;
    const code = event?.error || '';
    if (code === 'no-speech' && state.voice.handsFree) return;
    if (code === 'aborted') return;
    toast(voiceErrorMessage(code), 'error');
    voice.listening = false;
    updateVoiceUi();
  };
  rec.onend = () => {
    if (session !== sttSession) return;
    voice.listening = false;
    const said = finalText.trim();
    voice.interim = '';
    updateVoiceUi();
    if (said) {
      handleVoiceText(said);
      return;
    }
    if (state.voice.handsFree && (state.view === 'chat' || state.view === 'moonring')) {
      voice.restartTimer = setTimeout(() => {
        if (session === sttSession && !voice.listening && !voice.speaking) startListening();
      }, 600);
    }
  };

  voice.rec = rec;
  try {
    rec.start();
  } catch (error) {
    toast(`麦克风启动失败：${error.message || error}`, 'error');
    voice.rec = null;
  }
}

function toggleMic() {
  if (voice.listening) {
    stopListening();
    return;
  }
  if (voice.speaking) stopSpeaking();
  startListening();
}

function setVoiceFlag(key, value) {
  state.voice[key] = value;
  saveVoicePrefs();
  if (key === 'handsFree' && !value) stopListening();
  if (key === 'on' && !value) {
    stopSpeaking();
    stopListening();
  }
}

function applyVoicePreset(name) {
  const preset = VOICE_PRESETS[name];
  if (!preset) return;
  state.voice.preset = name;
  state.voice.rate = preset.rate;
  state.voice.pitch = preset.pitch;
  saveVoicePrefs();
  syncVoiceControls();
}

function syncVoiceControls() {
  const rate = document.getElementById('v-rate');
  const pitch = document.getElementById('v-pitch');
  const rateLabel = document.getElementById('v-rate-label');
  const pitchLabel = document.getElementById('v-pitch-label');
  if (rate) rate.value = String(state.voice.rate);
  if (pitch) pitch.value = String(state.voice.pitch);
  if (rateLabel) rateLabel.textContent = Number(state.voice.rate).toFixed(2);
  if (pitchLabel) pitchLabel.textContent = Number(state.voice.pitch).toFixed(2);
  document.querySelectorAll('[data-action="voice-preset"]').forEach((el) => {
    el.classList.toggle('active', el.dataset.preset === state.voice.preset);
  });
  document.querySelectorAll('[data-action="voice-engine"]').forEach((el) => {
    const isClone = el.dataset.engine !== 'browser';
    el.classList.toggle('active', isClone === (state.voice.engine !== 'browser'));
  });
  document.querySelectorAll('#voice-card input[type="checkbox"]').forEach((el) => {
    const key = el.dataset.flag;
    if (key) el.checked = Boolean(state.voice[key]);
  });
}

function voiceSupportLine() {
  const bits = [];
  bits.push(voiceSupported() ? '朗读：可用' : '朗读：这个浏览器不支持');
  bits.push(sttSupported() ? '语音输入：可用' : '语音输入：这个浏览器不支持');
  if (!micAllowedContext()) bits.push('注意：当前不是 HTTPS，麦克风会被浏览器拦截');
  return bits.join(' · ');
}

function bindVoiceSettings() {
  const card = document.getElementById('voice-card');
  if (!card) return;
  refreshVoices();
  syncVoiceControls();
  updateVoiceUi();
  refreshTtsStatus();
  card.querySelectorAll('input[type="checkbox"]').forEach((el) => {
    const key = el.dataset.flag;
    if (!key) return;
    el.checked = Boolean(state.voice[key]);
    el.addEventListener('change', () => {
      setVoiceFlag(key, el.checked);
      if (key === 'on') renderView();
    });
  });
  const select = card.querySelector('#v-voice');
  if (select) {
    select.innerHTML = voiceOptionsHtml();
    select.addEventListener('change', () => {
      state.voice.voiceURI = select.value;
      saveVoicePrefs();
      speak('这是月痕的声音。', { force: true });
    });
  }
  const rate = card.querySelector('#v-rate');
  if (rate) {
    rate.value = String(state.voice.rate);
    rate.addEventListener('input', () => {
      state.voice.rate = Number(rate.value);
      const label = document.getElementById('v-rate-label');
      if (label) label.textContent = Number(rate.value).toFixed(2);
    });
    rate.addEventListener('change', () => saveVoicePrefs());
  }
  const pitch = card.querySelector('#v-pitch');
  if (pitch) {
    pitch.value = String(state.voice.pitch);
    pitch.addEventListener('input', () => {
      state.voice.pitch = Number(pitch.value);
      const label = document.getElementById('v-pitch-label');
      if (label) label.textContent = Number(pitch.value).toFixed(2);
    });
    pitch.addEventListener('change', () => saveVoicePrefs());
  }
}

// ---------- Tasks ----------

function taskRow(task) {
  const due = dueInfo(task.due);
  return `<div class="task-row ${task.done ? 'done' : ''}">
    <button class="check" data-action="toggle-task" data-id="${esc(task.id)}" aria-label="${task.done ? '标记未完成' : '完成任务'}">${icon('check', 11)}</button>
    <div class="task-main">
      <div class="task-title">${esc(task.title)}</div>
      ${task.detail ? `<div class="task-detail">${esc(task.detail)}</div>` : ''}
    </div>
    <div class="task-side">
      ${task.priority !== 'normal' ? `<span class="priority ${task.priority}">${task.priority === 'high' ? '重要' : '低'}</span>` : ''}
      <span class="due ${due.cls}">${esc(due.label)}</span>
      <div class="task-actions">
        <button class="icon-btn" data-action="edit-task" data-id="${esc(task.id)}" title="编辑">${icon('edit', 13)}</button>
        <button class="icon-btn" data-action="delete-task" data-id="${esc(task.id)}" title="删除">${icon('trash', 13)}</button>
      </div>
    </div>
  </div>`;
}

function renderTasks() {
  const open = state.tasks.filter((t) => !t.done);
  const done = state.tasks.filter((t) => t.done);
  const overdue = open.filter((t) => t.due && String(t.due).slice(0, 10) < todayKey());
  const today = open.filter((t) => t.due && String(t.due).slice(0, 10) === todayKey());
  const upcoming = open.filter((t) => !overdue.includes(t) && !today.includes(t));
  const group = (title, items) => items.length
    ? `<section><div class="task-group-head"><h2>${title}</h2><span class="count">${items.length}</span><span class="line"></span></div>${items.map(taskRow).join('')}</section>`
    : '';

  return `
    <div class="section-head">
      <div><span class="eyebrow">TASKS / DEADLINES</span><h1>任务与截止</h1><p>未完成 ${open.length} 项 · 今天到期 ${today.length} 项</p></div>
      <button class="btn btn-primary" data-action="new-task">${icon('plus', 14)} 新建任务</button>
    </div>
    ${open.length ? `<div class="task-groups">${group('已过期', overdue)}${group('今天', today)}${group('接下来', upcoming)}</div>` : `<div class="card"><div class="empty">还没有任务。<br>新建一个，或者直接对月痕说“提醒我：……”。</div></div>`}
    ${done.length ? `<details class="completed-block"><summary>已完成 ${done.length} 项</summary>${done.slice(0, 20).map(taskRow).join('')}</details>` : ''}`;
}

function renderFootprint() {
  const fp = state.footprint || { planned: [], visits: [], stats: {} };
  const planned = fp.planned || [];
  const visits = fp.visits || [];
  const today = todayKey();
  const todayVisits = visits.filter((v) => v.date === today);
  const stars = (n) => (n ? `${'★'.repeat(n)}${'☆'.repeat(5 - n)}` : '');
  const plannedRow = (p) => `<div class="card footprint-plan">
    <div><strong>${esc(p.place)}</strong><div class="footprint-meta">${esc(String(p.date || '').slice(5))}${p.label ? ` · ${esc(p.label)}` : ''}</div></div>
    <button class="btn btn-ghost" data-action="footprint-cancel" data-id="${esc(p.id)}">不去了</button>
  </div>`;
  const visitCard = (v) => {
    const tags = [v.label, v.withWhom ? `和 ${v.withWhom}` : '', v.rating ? `评分 ${v.rating}` : ''].filter(Boolean);
    return `<article class="card footprint-card">
      <div class="footprint-top">
        <div><h3>${esc(v.place)}</h3><div class="footprint-meta">${esc(String(v.date || '').slice(0, 10))} · ${v.status === 'done' ? '已归档' : '等你说说怎么样'}</div></div>
        <div class="footprint-stars">${esc(stars(Number(v.rating) || 0))}</div>
      </div>
      ${v.feeling ? `<p>${esc(v.feeling)}</p>` : ''}
      ${v.note ? `<p class="footprint-note">${esc(v.note)}</p>` : ''}
      <div class="footprint-tags">${tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>
    </article>`;
  };
  return `
    <div class="section-head">
      <div><span class="eyebrow">FOOTPRINT / 足迹</span><h1>足迹</h1><p>共 ${Number(fp.stats?.total || visits.length)} 笔 · ${Number(fp.stats?.places || 0)} 个地方 · 今天 ${todayVisits.length} 处</p></div>
      <button class="btn btn-primary" data-action="footprint-add">${icon('plus', 14)} 手动记一笔</button>
    </div>
    ${planned.length ? `<section><div class="task-group-head"><h2>计划去</h2><span class="count">${planned.length}</span><span class="line"></span></div>${planned.map(plannedRow).join('')}</section>` : ''}
    ${visits.length ? visits.slice(0, 40).map(visitCard).join('') : `<div class="card"><div class="empty">还没有足迹。<br>跟她说“今天要去南头古城”，到附近她就会记一笔、给你介绍，晚上再问你感受。</div></div>`}`;
}

function openFootprintModal() {
  openModal(`
    <div class="modal-head">
      <div><span class="eyebrow">FOOTPRINT</span><h2>记一笔足迹</h2><p>去过的地方也可以手动补上。</p></div>
      <button class="icon-btn" data-action="close-modal" aria-label="关闭">${icon('close', 15)}</button>
    </div>
    <form id="footprint-form">
      <div class="field"><label>去哪了</label><input class="input" name="place" required maxlength="60" placeholder="例如：南头古城"></div>
      <div class="field"><label>感受（可选）</label><textarea class="textarea" name="feeling" maxlength="500" placeholder="值不值得去、最喜欢哪一段……"></textarea></div>
      <div class="modal-actions">
        <button class="btn btn-ghost" type="button" data-action="close-modal">取消</button>
        <button class="btn btn-primary" type="submit">记下</button>
      </div>
    </form>`);
  document.getElementById('footprint-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);
    const place = String(fd.get('place') || '').trim();
    if (!place) return toast('地点不能为空', 'error');
    const button = event.currentTarget.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await api('/api/footprint', { method: 'POST', body: JSON.stringify({ action: 'arrive', place, feeling: String(fd.get('feeling') || '') }) });
      state.footprint = await api('/api/footprint');
      closeModal();
      renderView();
      toast('已记入足迹');
    } catch (error) {
      toast(error.message, 'error');
      button.disabled = false;
    }
  });
}

function openTaskModal(task = null) {
  const isEdit = Boolean(task);
  openModal(`
    <div class="modal-head">
      <div><span class="eyebrow">${isEdit ? 'EDIT TASK' : 'NEW TASK'}</span><h2>${isEdit ? '修改任务' : '新建任务'}</h2><p>截止时间可以留空；留空的任务会排在“接下来”。</p></div>
      <button class="icon-btn" data-action="close-modal" aria-label="关闭">${icon('close', 15)}</button>
    </div>
    <form id="task-form">
      <div class="field"><label>任务</label><input class="input" name="title" required maxlength="200" value="${isEdit ? esc(task.title) : ''}" placeholder="例如：交实验报告"></div>
      <div class="field"><label>细节（可选）</label><textarea class="textarea" name="detail" maxlength="2000" placeholder="要带什么、在哪交、卡在哪一步……">${isEdit ? esc(task.detail || '') : ''}</textarea></div>
      <div class="form-row">
        <div class="field"><label>截止时间</label><input class="input" type="datetime-local" name="due" value="${isEdit ? esc(task.due || '') : ''}"></div>
        <div class="field"><label>优先级</label><select class="select" name="priority">
          <option value="normal" ${!isEdit || task.priority === 'normal' ? 'selected' : ''}>普通</option>
          <option value="high" ${isEdit && task.priority === 'high' ? 'selected' : ''}>重要</option>
          <option value="low" ${isEdit && task.priority === 'low' ? 'selected' : ''}>低</option>
        </select></div>
      </div>
      <div class="modal-actions">
        <button class="btn btn-ghost" type="button" data-action="close-modal">取消</button>
        <button class="btn btn-primary" type="submit">${isEdit ? '保存修改' : '加入任务'}</button>
      </div>
    </form>`);

  document.getElementById('task-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const fd = new FormData(form);
    const payload = {
      title: String(fd.get('title') || '').trim(),
      detail: String(fd.get('detail') || ''),
      due: String(fd.get('due') || ''),
      priority: String(fd.get('priority') || 'normal'),
    };
    if (!payload.title) return toast('任务标题不能为空', 'error');
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      if (isEdit) {
        const response = await api(`/api/tasks/${encodeURIComponent(task.id)}`, { method: 'PATCH', body: JSON.stringify(payload) });
        state.tasks = state.tasks.map((t) => (t.id === task.id ? response.task : t));
        toast('任务已更新');
      } else {
        const response = await api('/api/tasks', { method: 'POST', body: JSON.stringify(payload) });
        state.tasks.push(response.task);
        toast('已加入任务');
      }
      closeModal();
      renderView();
    } catch (error) {
      toast(error.message, 'error');
      button.disabled = false;
    }
  });
}

// ---------- Library ----------

function noteCard(note) {
  return `<article class="card note-card" data-action="edit-note" data-id="${esc(note.id)}">
    <div class="note-card-top">
      <h3>${esc(note.title)}</h3>
      <button class="icon-btn note-del" data-action="delete-note" data-id="${esc(note.id)}" title="删除">${icon('trash', 13)}</button>
    </div>
    <p>${esc((note.content || '（空白资料）').slice(0, 180))}</p>
    <div class="note-tags">${(note.tags || []).slice(0, 4).map((tag) => `<span class="tag">${esc(tag)}</span>`).join('')}</div>
    <div class="note-date">UPDATED ${formatShortDate(note.updatedAt)}</div>
  </article>`;
}

function renderLibrary() {
  return `
    <div class="section-head">
      <div><span class="eyebrow">ARCHIVE / NOTES</span><h1>资料库</h1><p>课程笔记、链接、想记住的话。${state.notes.length} 份资料。</p></div>
      <button class="btn btn-primary" data-action="new-note">${icon('plus', 14)} 新建资料</button>
    </div>
    ${state.notes.length ? `<div class="notes-grid">${state.notes.map(noteCard).join('')}</div>` : `<div class="notes-grid"><div class="note-empty">资料库是空的。<br>把一门课的重点、一个链接，或者一句不想忘的话放进来。</div></div>`}`;
}

function openNoteModal(note = null) {
  const isEdit = Boolean(note);
  openModal(`
    <div class="modal-head">
      <div><span class="eyebrow">${isEdit ? 'EDIT NOTE' : 'NEW NOTE'}</span><h2>${isEdit ? '编辑资料' : '新建资料'}</h2><p>标签用逗号分隔，例如：高数、期末、待整理。</p></div>
      <button class="icon-btn" data-action="close-modal" aria-label="关闭">${icon('close', 15)}</button>
    </div>
    <form id="note-form">
      <div class="field"><label>标题</label><input class="input" name="title" maxlength="160" value="${isEdit ? esc(note.title) : ''}" placeholder="资料标题"></div>
      <div class="field"><label>内容</label><textarea class="textarea" name="content" rows="8" maxlength="20000" placeholder="写点什么……">${isEdit ? esc(note.content || '') : ''}</textarea></div>
      <div class="field"><label>标签</label><input class="input" name="tags" value="${isEdit ? esc((note.tags || []).join(', ')) : ''}" placeholder="高数, 期末, 待整理"></div>
      <div class="modal-actions">
        <button class="btn btn-ghost" type="button" data-action="close-modal">取消</button>
        <button class="btn btn-primary" type="submit">${isEdit ? '保存修改' : '存入资料库'}</button>
      </div>
    </form>`);

  document.getElementById('note-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const fd = new FormData(form);
    const payload = {
      title: String(fd.get('title') || '').trim(),
      content: String(fd.get('content') || ''),
      tags: String(fd.get('tags') || ''),
    };
    if (!payload.title && !payload.content) return toast('标题和内容至少写一个', 'error');
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      if (isEdit) {
        const response = await api(`/api/notes/${encodeURIComponent(note.id)}`, { method: 'PATCH', body: JSON.stringify(payload) });
        state.notes = state.notes.map((n) => (n.id === note.id ? response.note : n));
        toast('资料已更新');
      } else {
        const response = await api('/api/notes', { method: 'POST', body: JSON.stringify(payload) });
        state.notes.unshift(response.note);
        toast('已存入资料库');
      }
      closeModal();
      renderView();
    } catch (error) {
      toast(error.message, 'error');
      button.disabled = false;
    }
  });
}

// ---------- Memory ----------

function renderMemory() {
  const pinned = state.memories.filter((memory) => memory.pinned === true);
  const normal = state.memories.filter((memory) => memory.pinned !== true);
  const memoryItem = (memory, isPinned, index) => `<div class="memory-item${isPinned ? ' is-pinned' : ''}">
      <div class="memory-index">${isPinned ? '★' : String(index).padStart(2, '0')}</div>
      <div style="flex:1"><div class="memory-text">${esc(memory.text)}</div><div class="memory-meta">${isPinned ? '重要 · ' : ''}${['chat', 'chat-sync'].includes(memory.source) ? '来自对话' : '手动添加'} · ${formatShortDate(memory.createdAt)}</div></div>
      <button class="icon-btn memory-pin${isPinned ? ' is-pinned' : ''}" data-action="pin-memory" data-id="${esc(memory.id)}" data-pinned="${isPinned ? '0' : '1'}" title="${isPinned ? '取消重要' : '标为重要'}">${icon('star', 13)}</button>
      <button class="icon-btn" data-action="delete-memory" data-id="${esc(memory.id)}" title="删除">${icon('trash', 13)}</button>
    </div>`;
  return `
    <div class="section-head">
      <div><span class="eyebrow">MEMORY / WHAT SHE KNOWS</span><h1>她记得</h1><p>重要的永远带；普通的按话题取，不再按时间一刀切。</p></div>
    </div>
    <div class="memory-layout">
      <section class="card memory-intro">
        <h2>长期记忆</h2>
        <p>“记住：……”会进普通记忆；标为重要后，她每轮都会带着，不会被新记忆挤掉。删除后，她不会再在对话里使用。</p>
        <form class="memory-add" id="memory-form">
          <input class="input" name="text" maxlength="1000" placeholder="例如：我周三晚上有课，别在那时提醒我" required>
          <label class="memory-pin-choice"><input type="checkbox" name="pinned" value="1"> 标为重要</label>
          <button class="btn btn-primary" type="submit">${icon('plus', 14)} 记住</button>
        </form>
        <div class="memory-group">
          <div class="memory-group-head"><span>重要记忆</span><span class="memory-group-count">${pinned.length} 条 · 每轮都带</span></div>
          <div class="memory-list">
            ${pinned.length
              ? pinned.map((memory, index) => memoryItem(memory, true, index)).join('')
              : `<div class="empty">还没有重要记忆。把“不能忘”的那几条标上星。</div>`}
          </div>
        </div>
        <div class="memory-group">
          <div class="memory-group-head"><span>普通记忆</span><span class="memory-group-count">${normal.length} 条 · 按当前话题取用</span></div>
          <div class="memory-list">
            ${normal.length
              ? normal.slice().reverse().map((memory, index) => memoryItem(memory, false, normal.length - index)).join('')
              : `<div class="empty">还没有普通记忆。<br>从一句“记住：……”开始。</div>`}
          </div>
        </div>
      </section>
      <aside class="card memory-note">
        <h3>关于记忆</h3>
        <p>月痕不会自动记住所有聊天。她只使用你明确让她记的内容，以及当前对话里的上下文。</p>
        <div class="divider"></div>
        <p>重要记忆不按时间淘汰；普通记忆会按你这句话的相关度挑选，不会全量塞进去。</p>
        <div class="divider"></div>
        <p>如果某件事不想再被提起，删掉它。她不会问为什么。</p>
        <div class="divider"></div>
        <p style="color:var(--gold-2);font-family:var(--serif);font-size:12px">“重要的留下，其余的按需想起。”</p>
      </aside>
    </div>`;
}

function bindMemory() {
  const form = document.getElementById('memory-form');
  if (!form) return;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const fd = new FormData(form);
    const text = String(fd.get('text') || '').trim();
    const pinned = fd.get('pinned') === '1';
    if (!text) return;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const response = await api('/api/memory', { method: 'POST', body: JSON.stringify({ text, pinned }) });
      if (response.duplicate) {
        state.memories = state.memories.map((memory) => memory.id === response.memory.id ? response.memory : memory);
      } else {
        state.memories.push(response.memory);
      }
      toast(response.duplicate ? '这条已经记过了' : (pinned ? '已记住，并标为重要' : '已记住'));
      renderView();
    } catch (error) {
      toast(error.message, 'error');
      button.disabled = false;
    }
  });
}

// ---------- Profile ----------

function studentCard() {
  const profile = state.user?.profile || {};
  const fileNo = `SZU-${String(state.user?.id || '').slice(-6).toUpperCase()}`;
  return `<aside class="student-card">
    <div class="student-card-top"><span>STUDENT FILE / 学员档案</span><span><span class="status-dot"></span> ACTIVE</span></div>
    <div class="student-emblem">N</div>
    <div class="student-card-name">${esc(profile.name || displayName())}</div>
    <div class="student-card-sub">${esc([profile.university, profile.campus].filter(Boolean).join(' · ') || '还没填学校和校区')}</div>
    <div class="student-card-rows">
      <div class="student-row"><span>MAJOR</span><span>${esc(profile.major || '未填写')}</span></div>
      <div class="student-row"><span>YEAR</span><span>${esc(profile.year || '未填写')}</span></div>
      <div class="student-row"><span>MOONTRACE CALLS YOU</span><span>${esc(profile.addressStyle || displayName())}</span></div>
      <div class="student-row"><span>ACCESS</span><span>OWNER</span></div>
    </div>
    <div class="student-quote">${esc(profile.bio || '档案尚未补全。')}</div>
    <div class="student-card-foot">FILE NO. ${fileNo} · VERIFIED BY MOONTRACE</div>
  </aside>`;
}

function renderProfile() {
  const profile = state.user?.profile || {};
  const initiative = Number(profile.initiative || 3);
  return `
    <div class="section-head">
      <div><span class="eyebrow">STUDENT FILE / PROFILE</span><h1>学员卡</h1><p>这些信息会进入月痕的上下文；你在聊天里明确说到的长期信息，她也会同步到这里。只填你愿意让她知道的。</p></div>
    </div>
    <div class="profile-layout">
      <form class="card form-card" id="profile-form">
        <div class="form-section">
          <h2 class="form-section-title">基本信息</h2>
          <p class="form-section-desc">她怎么称呼你，以及你在哪里。</p>
          <div class="form-row">
            <div class="field"><label>名字</label><input class="input" name="name" value="${esc(profile.name || '')}" placeholder="你的名字"></div>
            <div class="field"><label>她怎么称呼你</label><input class="input" name="addressStyle" value="${esc(profile.addressStyle || '')}" placeholder="怎么称呼你"></div>
          </div>
          <div class="form-row">
            <div class="field"><label>学校</label><input class="input" name="university" value="${esc(profile.university || '')}" placeholder="学校名"></div>
            <div class="field"><label>校区</label><input class="input" name="campus" value="${esc(profile.campus || '')}" placeholder="可选"></div>
          </div>
          <div class="form-row">
            <div class="field"><label>专业</label><input class="input" name="major" value="${esc(profile.major || '')}" placeholder="例如：计算机科学与技术"></div>
            <div class="field"><label>年级</label><input class="input" name="year" value="${esc(profile.year || '大一')}" placeholder="大一"></div>
          </div>
          <div class="form-row">
            <div class="field"><label>生日（可选）</label><input class="input" type="date" name="birthday" value="${esc(profile.birthday || '')}"></div>
            <div class="field"><label>一句话档案</label><input class="input" name="bio" maxlength="120" value="${esc(profile.bio || '')}" placeholder="例如：正在学着不把事情拖到最后一晚"></div>
          </div>
        </div>

        <div class="form-section">
          <h2 class="form-section-title">作息与课表</h2>
          <p class="form-section-desc">用你习惯的写法。她不会自动去教务系统抓课表。</p>
          <div class="field"><label>课表 / 固定安排</label><textarea class="textarea" name="schedule" rows="4" placeholder="例如：周一 1-2 节高数，周三晚 7 点社团例会……">${esc(profile.schedule || '')}</textarea></div>
          <div class="field"><label>目标</label><textarea class="textarea" name="goals" rows="3" placeholder="这学期想完成什么？">${esc(profile.goals || '')}</textarea></div>
          <div class="form-row">
            <div class="field"><label>喜欢 / 偏好</label><textarea class="textarea" name="preferences" rows="3" placeholder="喜欢的语气、称呼、提醒方式……">${esc(profile.preferences || '')}</textarea></div>
            <div class="field"><label>雷区 / 不要提</label><textarea class="textarea" name="taboos" rows="3" placeholder="不想被提到的事、不要开的玩笑……">${esc(profile.taboos || '')}</textarea></div>
          </div>
        </div>

        <div class="form-section">
          <h2 class="form-section-title">月痕的行为</h2>
          <p class="form-section-desc">这些会影响她说话和做事的边界。</p>
          <div class="form-row">
            <div class="field"><label>语气</label><select class="select" name="normaLanguage">
              <option value="克制" ${profile.normaLanguage === '克制' || !profile.normaLanguage ? 'selected' : ''}>克制（默认）</option>
              <option value="标准" ${profile.normaLanguage === '标准' ? 'selected' : ''}>标准</option>
              <option value="亲近" ${profile.normaLanguage === '亲近' ? 'selected' : ''}>亲近</option>
            </select></div>
            <div class="field"><label>代发消息的策略</label><select class="select" name="autoReplyPolicy">
              <option value="熟人自动，重要的人确认" ${!profile.autoReplyPolicy || profile.autoReplyPolicy === '熟人自动，重要的人确认' ? 'selected' : ''}>熟人自动，重要的人确认</option>
              <option value="全部先确认" ${profile.autoReplyPolicy === '全部先确认' ? 'selected' : ''}>全部先确认</option>
              <option value="只记录不回复" ${profile.autoReplyPolicy === '只记录不回复' ? 'selected' : ''}>只记录不回复</option>
            </select></div>
          </div>
          <div class="field">
            <label>主动性：${initiativeLabel(initiative)}</label>
            <div class="range-row">
              <input type="range" name="initiative" min="1" max="5" step="1" value="${initiative}" id="initiative-range">
              <span class="range-value" id="initiative-value">${initiative} / 5</span>
            </div>
            <div class="form-hint">1 只做明确说的 · 3 可以替你排顺序 · 5 可以主动推进，大事先问。</div>
          </div>
        </div>

        <div class="form-actions"><button class="btn btn-primary" type="submit">保存档案</button><span class="faint" style="font-size:10px">保存后立即生效</span></div>
      </form>
      ${studentCard()}
    </div>`;
}

function bindProfile() {
  const form = document.getElementById('profile-form');
  if (!form) return;
  const range = document.getElementById('initiative-range');
  const value = document.getElementById('initiative-value');
  if (range && value) {
    range.addEventListener('input', () => {
      value.textContent = `${range.value} / 5`;
      const label = range.closest('.field')?.querySelector('label');
      if (label) label.textContent = `主动性：${initiativeLabel(range.value)}`;
    });
  }
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const fd = new FormData(form);
    const payload = Object.fromEntries(fd.entries());
    payload.initiative = Number(payload.initiative || 3);
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const response = await api('/api/profile', { method: 'PUT', body: JSON.stringify(payload) });
      state.user = response.user;
      toast('档案已保存');
      renderView();
    } catch (error) {
      toast(error.message, 'error');
      button.disabled = false;
    }
  });
}

// ---------- Bridge ----------

function usagePanelsHtml() {
  const summary = state.usage || {};
  const pricing = summary.pricing || {};
  const today = summary.today || {};
  const last7 = summary.last7 || {};
  const last30 = summary.last30 || {};
  const total = summary.total || {};
  const currentPeriod = pricing.currentPeriod || 'offpeak';
  const recent = summary.recent || [];
  const sourceText = (source) => source === 'brief' ? '简报' : '对话';
  const periodTextOf = (period) => period === 'peak' ? '高峰' : '空闲';
  const statCard = (label, data) => `
    <div class="usage-summary-item">
      <span>${label}</span>
      <strong>${tokenText(data.totalTokens)} <small>tokens</small></strong>
      <em>${moneyText(data.cost)} · ${data.calls || 0} 次</em>
    </div>`;

  return `
    <section class="card usage-summary-card" style="grid-column:1/-1">
      <div class="card-head">
        <div><span class="eyebrow">SUMMARY</span><h2>用量概览</h2></div>
        <span class="usage-period ${currentPeriod === 'peak' ? 'peak' : ''}">当前：${periodTextOf(currentPeriod)}时段</span>
      </div>
      <div class="usage-summary-grid">
        ${statCard('今日', today)}
        ${statCard('近 7 天', last7)}
        ${statCard('近 30 天', last30)}
        ${statCard('累计', total)}
      </div>
      <div class="usage-note">计费时段：${esc(pricing.peakRule || '工作日 09:00-12:00、14:00-18:00（北京时间，法定节假日除外）')}。周末及法定节假日全天按空闲价。</div>
    </section>

    <section class="card usage-price-card" style="grid-column:1/-1">
      <div class="card-head">
        <div><span class="eyebrow">PRICE / CNY</span><h2>当前单价</h2></div>
      </div>
      <div class="price-table">
        <div class="price-row price-head"><span>项目</span><span>空闲</span><span>高峰</span></div>
        <div class="price-row"><span>缓存命中输入</span><strong>¥${Number(pricing.cacheHitOffPeakPerM || 0)}</strong><strong>¥${Number(pricing.cacheHitPeakPerM || 0)}</strong></div>
        <div class="price-row"><span>缓存未命中输入</span><strong>¥${Number(pricing.cacheMissOffPeakPerM || 0)}</strong><strong>¥${Number(pricing.cacheMissPeakPerM || 0)}</strong></div>
        <div class="price-row"><span>输出</span><strong>¥${Number(pricing.outputOffPeakPerM || 0)}</strong><strong>¥${Number(pricing.outputPeakPerM || 0)}</strong></div>
      </div>
      <div class="usage-note">单位：元 / 百万 token。缓存命中以 DeepSeek 返回的 prompt_cache_hit_tokens 为准。</div>
    </section>

    <section class="card usage-recent-card" style="grid-column:1/-1">
      <div class="card-head"><div><span class="eyebrow">RECENT CALLS</span><h2>最近调用</h2></div></div>
      ${recent.length ? `
        <div class="usage-table-wrap">
          <table class="usage-table">
            <thead><tr><th>时间</th><th>来源</th><th>时段</th><th>命中输入</th><th>未命中输入</th><th>输出</th><th>估算</th></tr></thead>
            <tbody>
              ${recent.map((entry) => `<tr>
                <td>${esc(formatShortDate(entry.at))} ${esc(formatTime(entry.at))}</td>
                <td>${sourceText(entry.source)}</td>
                <td>${periodTextOf(entry.period)}</td>
                <td>${tokenText(entry.cacheHitTokens)}</td>
                <td>${tokenText(entry.cacheMissTokens || entry.promptTokens)}</td>
                <td>${tokenText(entry.completionTokens)}</td>
                <td>${moneyText(entry.cost)}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>` : `<div class="empty">还没有调用记录。<br>和月痕聊一句，或用 DeepSeek 生成一次简报后，这里会开始记账。</div>`}
    </section>`;
}

function bindUsage() {
  document.getElementById('refresh-usage')?.addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await refreshUsage();
      renderView();
      toast('用量已刷新');
    } catch (error) {
      toast(error.message, 'error');
      button.disabled = false;
    }
  });
}

function agendaGroups() {
  const today = todayKey();
  const d = new Date(`${today}T00:00:00`);
  const plus = (n) => {
    const x = new Date(d.getTime() + n * 86400000);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  };
  const groups = new Map();
  const push = (date, item) => {
    if (!groups.has(date)) groups.set(date, []);
    groups.get(date).push(item);
  };

  for (const ev of state.calendarEvents || []) {
    const date = String(ev.start || '').slice(0, 10);
    if (!date) continue;
    push(date, { kind: 'schedule', ev, time: String(ev.start).length > 10 ? String(ev.start).slice(11, 16) : '' });
  }
  for (const t of state.tasks || []) {
    if (t.done) continue;
    const due = String(t.due || '').slice(0, 10);
    push(due || 'later', { kind: 'task', task: t, time: due && String(t.due).length > 10 ? String(t.due).slice(11, 16) : '' });
  }

  const order = [...groups.keys()].filter((k) => k !== 'later').sort();
  const blocks = [];
  const byKey = (k) => order.includes(k);
  const bucket = (key, label, filterFn) => {
    const items = [];
    for (const date of order) {
      if (!filterFn(date)) continue;
      for (const it of groups.get(date)) items.push(it);
    }
    if (items.length) blocks.push({ key, label, items });
  };
  bucket('overdue', '已过期', (date) => date < today);
  bucket('today', '今天', (date) => date === today);
  bucket('tomorrow', '明天', (date) => date === plus(1));
  bucket('week', '接下来 7 天', (date) => date > plus(1) && date <= plus(7));
  bucket('later2', '更远', (date) => date > plus(7));
  return { blocks, pending: groups.get('later') || [], order, today, plus };
}

function agendaItemHtml(item) {
  if (item.kind === 'task') {
    return `<div class="agenda-row">${taskRow(item.task).replace('class="task-row ', 'class="task-row agenda-inline ')}</div>`;
  }
  const ev = item.ev;
  const date = String(ev.start || '').slice(0, 10);
  return `<div class="agenda-row">
    <div class="agenda-time">${item.time || '全天'}</div>
    <div class="agenda-main">
      <div class="agenda-title">${esc(ev.title)}</div>
      ${(ev.place || ev.note) ? `<div class="agenda-sub">${esc([ev.place, ev.note].filter(Boolean).join(' · '))}</div>` : ''}
    </div>
    <div class="agenda-tags"><span class="agenda-tag">日程</span><span class="agenda-date">${date.slice(5)}</span></div>
  </div>`;
}

function habitRow(h) {
  const dots = [];
  const today = todayKey();
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(`${today}T00:00:00`);
    d.setDate(d.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const on = (h.days || []).includes(key);
    dots.push(`<span class="habit-dot ${on ? 'on' : ''}" title="${key}"></span>`);
  }
  return `<div class="habit-row">
    <div class="habit-main">
      <div class="habit-name">${esc(h.name)}</div>
      <div class="habit-sub">连续 <b>${h.streak}</b> 天 · 累计 ${h.total} 天 · 最长 ${h.best} 天</div>
      <div class="habit-dots">${dots.join('')}</div>
    </div>
    <div class="habit-actions">
      <button class="btn ${h.doneToday ? 'btn-ghost' : 'btn-primary'} btn-sm" data-action="habit-checkin" data-id="${esc(h.id)}" data-undo="${h.doneToday ? '1' : ''}">
        ${h.doneToday ? '今天已打卡 ✓' : '今天打卡'}
      </button>
      <button class="icon-btn" data-action="habit-delete" data-id="${esc(h.id)}" title="删除">${icon('trash', 13)}</button>
    </div>
  </div>`;
}

// 「打开日历」要开真正的日历（云端 Calino，CalDAV 网页端）；
// 「简易版」才是本机的 /calendar.html。本机开发时没有 /calino/，走云端地址。
function calendarAppHref() {
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
  // 本地部署用仓库自带的简易日历；自建云端才用 Calino（若已部署在 /calino/）
  return local ? '/calendar.html' : '/calino/';
}

function renderAgenda() {
  const { blocks, pending } = agendaGroups();
  const habits = state.habits || [];
  const openTasks = (state.tasks || []).filter((t) => !t.done).length;
  const timeline = blocks.length
    ? blocks.map((b) => `<section class="agenda-block">
        <div class="agenda-block-head"><h2>${b.label}</h2><span class="count">${b.items.length}</span></div>
        ${b.items.map(agendaItemHtml).join('')}
      </section>`).join('')
    : '<section class="card empty-card"><div class="empty">最近没有日程。</div></section>';

  const pendingHtml = pending.length
    ? `<section class="agenda-block">
        <div class="agenda-block-head"><h2>待安排</h2><span class="count">${pending.length}</span></div>
        ${pending.map(agendaItemHtml).join('')}
      </section>`
    : '';

  const habitHtml = habits.length
    ? habits.map(habitRow).join('')
    : '<div class="empty">还没有长期坚持的事。点右边“加一个”。</div>';

  return `
    <div class="page-head">
      <div>
        <div class="eyebrow">AGENDA / 日程</div>
        <h1>日程</h1>
        <p class="page-sub">日程跟手机同步；任务能勾；长期坚持每天点一下。未完成 ${openTasks} 项。</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary" data-action="new-task">${icon('plus', 14)} 任务</button>
        <a class="btn btn-primary" href="${calendarAppHref()}" target="_blank" rel="noopener">打开日历</a>
        <a class="btn btn-ghost" href="/calendar.html" target="_blank" rel="noopener">简易版</a>
      </div>
    </div>

    <div class="agenda-layout">
      <div class="agenda-col">${timeline}${pendingHtml}</div>
      <aside class="agenda-side">
        <section class="card agenda-habits">
          <div class="agenda-block-head"><h2>长期坚持</h2>
            <button class="btn btn-ghost btn-sm" data-action="habit-add">${icon('plus', 12)} 加一个</button>
          </div>
          ${habitHtml}
        </section>
      </aside>
    </div>`;
}

function bindAgenda() {
  const refresh = async () => {
    const [cal, hab] = await Promise.all([
      api('/api/calendar/events').catch(() => ({ events: [] })),
      api('/api/habits').catch(() => ({ habits: [] })),
    ]);
    state.calendarEvents = cal.events || [];
    state.habits = hab.habits || [];
    renderView();
  };
  document.querySelectorAll('[data-action="habit-checkin"]').forEach((el) => {
    el.addEventListener('click', async () => {
      const undo = el.dataset.undo === '1';
      await api('/api/habits/checkin', { method: 'POST', body: JSON.stringify({ id: el.dataset.id, undo }) });
      await refresh();
    });
  });
  document.querySelectorAll('[data-action="habit-delete"]').forEach((el) => {
    el.addEventListener('click', async () => {
      if (!confirm('删掉这个习惯？打卡记录也会一起没了。')) return;
      await api(`/api/habits?id=${encodeURIComponent(el.dataset.id)}`, { method: 'DELETE' });
      await refresh();
    });
  });
  const addBtn = document.querySelector('[data-action="habit-add"]');
  if (addBtn) {
    addBtn.addEventListener('click', async () => {
      const name = prompt('要长期坚持什么？例如：学习 Blender、每天锻炼');
      if (!name) return;
      const res = await api('/api/habits', { method: 'POST', body: JSON.stringify({ name }) });
      if (res.error) { toast(res.error); return; }
      await refresh();
    });
  }
}

// ---------- 月鸣 · 项目卡与房间 ----------
function moonHue(id) {
  let h = 0;
  const s = String(id || '');
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) % 360;
  return h;
}

function moonProjectCard(p, index = 0, ring = false) {
  const last = p.lastMessageAt ? formatShortDate(p.lastMessageAt) : '还没开始';
  const done = p.status === 'done';
  return `<button class="moon-card ${ring ? 'moon-card-ring' : ''}" data-action="moon-open" data-id="${esc(p.id)}" data-index="${index}">
    <div class="moon-card-top"><span class="moon-dot ${done ? 'done' : ''}"></span><span class="moon-card-stage">${done ? '已完成' : esc(p.stage || '开始')}</span></div>
    <div class="moon-card-title">${esc(p.title)}</div>
    <div class="moon-card-goal">${esc(p.goal || '还没写目标')}</div>
    <div class="moon-card-foot"><span>${esc(last)}</span><span>${(p.sources || []).length} 篇参考</span></div>
  </button>`;
}

function moonMessageHtml(m) {
  const me = m.role === 'user';
  return `<div class="moon-msg ${me ? 'me' : 'her'}"><div class="moon-bubble">${renderText(m.content)}</div></div>`;
}

function layoutMoonRing() {
  const ring = document.getElementById('moon-ring');
  if (!ring) return;
  const cards = Array.from(ring.querySelectorAll('.moon-card'));
  const total = cards.length;
  if (!total) return;
  const index = ((state.moonRingIndex % total) + total) % total;
  const stepDeg = 360 / Math.max(total, 4);
  const stage = document.querySelector('.moon-stage');
  const stageW = stage ? stage.clientWidth : window.innerWidth;
  const radius = Math.max(320, Math.min(560, stageW * 0.30));
  cards.forEach((card) => {
    const i = Number(card.dataset.index) || 0;
    let delta = i - index;
    if (delta > total / 2) delta -= total;
    if (delta < -total / 2) delta += total;
    const angle = delta * stepDeg;
    const rad = (angle * Math.PI) / 180;
    const x = Math.sin(rad) * radius;
    const z = Math.cos(rad) * radius - radius;
    const front = Math.abs(delta) < 0.5;
    const scale = front ? 1.12 : 0.72;
    card.style.transform = 'translate(-50%, -50%) translateX(' + x.toFixed(1) + 'px) translateZ(' + z.toFixed(1) + 'px) rotateY(' + (-angle * 0.5).toFixed(1) + 'deg) scale(' + scale + ')';
    card.style.opacity = front ? '1' : (Math.abs(delta) <= total / 2 ? '0.42' : '0.12');
    card.style.filter = front ? 'none' : 'blur(1.5px) saturate(0.8)';
    card.style.zIndex = String(100 - Math.round(Math.abs(delta) * 10));
    card.classList.toggle('front', front);
  });
  const proj = (state.moonProjects || [])[index];
  if (proj) {
    const count = document.getElementById('moon-count');
    if (count) count.textContent = String(index + 1).padStart(2, '0') + ' / ' + String(total).padStart(2, '0');
    const title = document.getElementById('moon-caption-title');
    if (title) title.textContent = proj.title;
    const goal = document.getElementById('moon-caption-goal');
    if (goal) goal.textContent = proj.goal || '还没写目标';
    const enter = document.querySelector('[data-action="moon-enter"]');
    if (enter) enter.dataset.id = proj.id;
  }
  document.querySelectorAll('.moon-dotnav').forEach((d, i) => d.classList.toggle('on', i === index));
}


function moonCreateForm() {
  return `<section class="card moon-create">
    <div class="card-body">
      <div class="field"><label>项目名字</label><input class="input" id="moon-title" placeholder="例如：学会 Blender 基础建模" maxlength="60"></div>
      <div class="field"><label>目标 / 想做到什么</label><input class="input" id="moon-goal" placeholder="例如：能独立做出一个机器人模型" maxlength="300"></div>
      <div class="moon-create-actions">
        <button class="btn btn-ghost" data-action="moon-cancel" type="button">取消</button>
        <button class="btn btn-primary" data-action="moon-create" type="button">开始</button>
      </div>
    </div>
  </section>`;
}
function renderMoonring() {
  if (state.moonProject) return renderMoonRoom();
  const list = state.moonProjects || [];
  const ring = window.innerWidth > 760 && list.length > 1;
  return `
    <div class="page-head">
      <div>
        <div class="eyebrow">MOONRING / 月鸣<span class="moon-build">BUILD 20261206b</span></div>
        <h1>月鸣</h1>
        <p class="page-sub">每个项目是一间独立的房间。你在这里学、做、记录，她在旁边。</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-primary" data-action="moon-new">${icon('plus', 14)} 新项目</button>
      </div>
    </div>
    ${state.moonCreating ? moonCreateForm() : ''}
    ${list.length
      ? (ring ? moonShowcase(list) : `<div class="moon-grid">${list.map((p, i) => moonProjectCard(p, i, false)).join('')}</div>`)
      : `<div class="card"><div class="card-body"><div class="empty">还没有项目。<br>点右上角「新项目」，或者在主对话里告诉她你想开始学什么。</div></div></div>`}
  `;
}

function moonShowcase(list) {
  return `<div class="moon-showcase">
    <div class="moon-stage">
      <div class="moon-void" id="moon-ring">${list.map((p, i) => moonProjectCard(p, i, true)).join('')}</div>
      <button class="moon-nav prev" data-action="moon-ring-prev" type="button" aria-label="上一个">‹</button>
      <button class="moon-nav next" data-action="moon-ring-next" type="button" aria-label="下一个">›</button>
    </div>
    <div class="moon-caption">
      <div class="moon-count" id="moon-count">01 / ${String(list.length).padStart(2, '0')}</div>
      <h2 class="moon-caption-title" id="moon-caption-title">${esc(list[0].title)}</h2>
      <p class="moon-caption-goal" id="moon-caption-goal">${esc(list[0].goal || '还没写目标')}</p>
      <div class="moon-caption-actions">
        <button class="btn btn-primary" data-action="moon-enter" data-id="${esc(list[0].id)}" type="button">进入项目 ${icon('arrow', 12)}</button>
        <div class="moon-dots">${list.map((p, i) => `<button class="moon-dotnav${i === 0 ? ' on' : ''}" data-action="moon-dot" data-index="${i}" type="button" aria-label="第 ${i + 1} 个"></button>`).join('')}</div>
      </div>
    </div>
    <div class="moon-stage-hint">滚轮 / 拖拽 切换 · 点最前面一张进入</div>
  </div>`;
}


function renderMoonRoom() {
  const p = state.moonProject;
  const messages = state.moonMessages || [];
  const sources = (p.sources || []).slice().reverse();
  return `
    <div class="page-head">
      <div>
        <div class="eyebrow">MOONRING / 项目房间</div>
        <h1>${esc(p.title)}</h1>
        <p class="page-sub">${esc(p.goal || '还没写目标')}</p>
      </div>
      <div class="page-actions">
        <button class="voice-chip ${state.voice.on ? 'on' : ''}" data-action="toggle-voice" title="${state.voice.on ? '语音已开启，点击静音' : '语音已关闭，点击开启'}" aria-pressed="${state.voice.on}">
          ${icon(state.voice.on ? 'speaker' : 'mute', 13)}<span>${state.voice.on ? '语音' : '静音'}</span>
        </button>
        <button class="btn btn-primary" data-action="moon-wrap" type="button">收尾 · 生成文章</button>
        <button class="btn btn-ghost" data-action="moon-toggle-done" type="button">${p.status === 'done' ? '重新开始' : '标记完成'}</button>
        <button class="btn btn-ghost" data-action="moon-delete" type="button">删除</button>
        <button class="btn btn-ghost" data-action="moon-back" type="button">${icon('arrow', 14)} 返回</button>
      </div>
    </div>
    <div class="moon-room">
      <section class="card moon-chat">
        <div class="moon-chat-log" id="moon-log">
          ${messages.length ? messages.map(moonMessageHtml).join('') : '<div class="empty">先说一句：你想从哪儿开始？</div>'}
          ${state.moonSending ? '<div class="moon-msg her"><div class="moon-bubble typing"><i></i><i></i><i></i></div></div>' : ''}
        </div>
        <div class="voice-bar" id="voice-bar" hidden>
          <span class="voice-dot"></span>
          <span class="voice-text">正在听……</span>
          <button class="voice-stop" type="button" data-action="stop-voice">停下</button>
        </div>
        <form class="moon-input-row" id="moon-form">
          <button class="mic-btn" id="mic-btn" type="button" data-action="toggle-mic" title="点击说话" aria-label="语音输入" aria-pressed="false">${icon('mic', 18)}</button>
          <input class="input" id="moon-input" placeholder="像发微信一样，说一句就好…" autocomplete="off" ${state.moonSending ? 'disabled' : ''}>
          <button class="btn btn-primary" type="submit" ${state.moonSending ? 'disabled' : ''}>${state.moonSending ? '…' : '发送'}</button>
        </form>
      </section>
      <aside class="card moon-panel">
        <div class="moon-tabs">
          <button class="moon-tab ${state.moonTab === 'items' ? '' : 'on'}" type="button" data-action="moon-tab" data-tab="status">现状</button>
          <button class="moon-tab ${state.moonTab === 'items' ? 'on' : ''}" type="button" data-action="moon-tab" data-tab="items">资料 · ${(state.moonProjectItems || []).length}</button>
        </div>
        ${state.moonTab === 'items' ? moonItemsPanel() : moonStatusPanel(p, sources)}
      </aside>
    </div>`;
}

// 右栏「现状」页签
function moonStatusPanel(p, sources) {
  return `
        <div class="moon-meta">
          <div><span>阶段</span><b>${esc(p.stage || '开始')}</b></div>
          <div><span>状态</span><b>${p.status === 'done' ? '已完成' : '进行中'}</b></div>
          <div><span>开始</span><b>${esc(String(p.createdAt || '').slice(0, 10))}</b></div>
          <div><span>最近</span><b>${esc(p.lastMessageAt ? formatShortDate(p.lastMessageAt) : '还没开始')}</b></div>
        </div>
        ${p.summary ? `<div class="moon-panel-block">
          <div class="moon-panel-label">阶段总结</div>
          <div class="moon-summary clamp" id="moon-summary">${renderText(p.summary)}</div>
          <button class="link-btn moon-more" type="button" data-action="moon-more" data-target="moon-summary">展开</button>
        </div>` : ''}
        <div class="moon-panel-block">
          <div class="moon-panel-label">知乎参考 · ${sources.length}</div>
          ${sources.length
            ? sources.slice(0, 3).map((s) => `<a class="moon-source" href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>`).join('')
              + (sources.length > 3
                ? `<div class="moon-src-extra" id="moon-src-extra" hidden>${sources.slice(3).map((s) => `<a class="moon-source" href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>`).join('')}</div>
                   <button class="link-btn moon-more" type="button" data-action="moon-more-src">还有 ${sources.length - 3} 篇</button>`
                : '')
            : '<div class="moon-panel-value">还没有引用</div>'}
        </div>
        <div class="moon-panel-block">
          <div class="moon-panel-label">阶段文章 · ${(p.stages || []).length}</div>
          ${(p.stages || []).length
            ? (p.stages || []).slice().reverse().map((s) => `<div class="moon-stage">
                <div class="moon-stage-head"><span>${esc(s.title)}</span><span>${esc(String(s.at || '').slice(0, 10))}</span></div>
                <details class="moon-stage-body"><summary>展开文章</summary><div class="moon-stage-text">${renderText(s.article || '')}</div></details>
                <button class="link-btn" data-action="moon-copy" data-id="${esc(s.id)}">复制全文</button>
              </div>`).join('')
            : '<div class="moon-panel-value">说完「今天就这样吧」，点上面「收尾 · 生成文章」。</div>'}
        </div>`;
}

// 右栏「资料」页签（本项目小月镜）
function moonItemsPanel() {
  const items = state.moonProjectItems || [];
  return `
        <div class="moon-items-actions">
          <button class="link-btn" type="button" data-action="moon-item-pick">＋ 文件</button>
          <button class="link-btn" type="button" data-action="moon-item-link">＋ 链接</button>
          <input type="file" id="moon-item-file" multiple hidden>
        </div>
        <div class="moon-items-grid" id="moon-items">
          ${items.length
            ? items.map((it) => mirrorItemCard(it, { project: true })).join('')
            : '<div class="moon-items-empty">把跟这个项目有关的图片、文档、链接拖进来</div>'}
        </div>`;
}

// 房间里的改动（聊过、收尾、改状态）同步回卡片墙。
// 只替换这一个项目，不整份重刷，免得环形卡片跳位。
function moonSyncProject(project) {
  if (!project) return;
  const list = (state.moonProjects || []).slice();
  const index = list.findIndex((p) => p.id === project.id);
  if (index >= 0) list[index] = project;
  else list.unshift(project);
  state.moonProjects = list;
  state.moonProject = project;
}

async function moonOpenProject(projectId) {
  const res = await api(`/api/moonring/projects?id=${encodeURIComponent(projectId)}`);
  if (res.error) { toast(res.error); return; }
  moonSyncProject(res.project);
  state.moonMessages = res.messages || [];
  state.moonProjectItems = res.items || [];
  state.moonTab = 'status';
  state.moonCreating = false;
  renderView();
}

async function moonCreateProject() {
  const title = String(document.getElementById('moon-title')?.value || '').trim();
  if (!title) { toast('先给项目起个名字'); return; }
  const goal = String(document.getElementById('moon-goal')?.value || '').trim();
  try {
    const res = await api('/api/moonring/projects', { method: 'POST', body: JSON.stringify({ title, goal }) });
    if (res.error) throw new Error(res.error);
    state.moonProjects = res.projects || [];
    await moonOpenProject(res.project.id);
  } catch (error) {
    toast(error.message || '创建失败', 'error');
  }
}

function bindMoonring() {
  document.querySelector('[data-action="moon-new"]')?.addEventListener('click', () => {
    state.moonCreating = true;
    renderView();
    setTimeout(() => document.getElementById('moon-title')?.focus(), 30);
  });
  document.querySelector('[data-action="moon-cancel"]')?.addEventListener('click', () => {
    state.moonCreating = false;
    renderView();
  });
  document.querySelector('[data-action="moon-create"]')?.addEventListener('click', moonCreateProject);
  document.querySelector('[data-action="moon-back"]')?.addEventListener('click', () => {
    state.moonProject = null;
    state.moonMessages = [];
    state.moonCreating = false;
    renderView();
  });
  document.querySelector('[data-action="moon-wrap"]')?.addEventListener('click', async (event) => {
    const btn = event.currentTarget;
    if (btn.disabled || !state.moonProject) return;
    btn.disabled = true;
    btn.textContent = '正在写…';
    try {
      const res = await api('/api/moonring/wrap', { method: 'POST', body: JSON.stringify({ projectId: state.moonProject.id }) });
      if (res.error) throw new Error(res.error);
      moonSyncProject(res.project);
      toast('这一阶段的文章已经写好了');
    } catch (error) {
      toast(error.message || '生成失败', 'error');
    } finally {
      renderView();
    }
  });
  document.querySelector('[data-action="moon-toggle-done"]')?.addEventListener('click', async (event) => {
    const proj = state.moonProject;
    if (!proj) return;
    const next = proj.status === 'done' ? 'active' : 'done';
    event.currentTarget.disabled = true;
    try {
      const res = await api(`/api/moonring/projects?id=${encodeURIComponent(proj.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      if (res.error) throw new Error(res.error);
      moonSyncProject(res.project);
      toast(next === 'done' ? '标记完成，这场不会再自动总结了' : '重新开始，6 小时总结照常跑');
    } catch (error) {
      toast(error.message || '改状态失败', 'error');
    } finally {
      renderView();
    }
  });
  document.querySelector('[data-action="moon-delete"]')?.addEventListener('click', async () => {
    const proj = state.moonProject;
    if (!proj) return;
    if (!confirm(`删掉「${proj.title}」？\n对话和阶段文章都会没，她记忆里这一条也会一起清掉。`)) return;
    try {
      const res = await api(`/api/moonring/projects?id=${encodeURIComponent(proj.id)}`, { method: 'DELETE' });
      if (res.error) throw new Error(res.error);
      state.moonProjects = res.projects || [];
      state.moonProject = null;
      state.moonMessages = [];
      state.moonCreating = false;
      toast('已经删掉了');
    } catch (error) {
      toast(error.message || '删除失败', 'error');
    } finally {
      renderView();
    }
  });
  document.querySelectorAll('[data-action="moon-more"]').forEach((el) => {
    el.addEventListener('click', () => {
      const box = document.getElementById(el.dataset.target);
      if (!box) return;
      const open = box.classList.toggle('open');
      box.classList.toggle('clamp', !open);
      el.textContent = open ? '收起' : '展开';
    });
  });
  document.querySelector('[data-action="moon-more-src"]')?.addEventListener('click', (event) => {
    const box = document.getElementById('moon-src-extra');
    if (!box) return;
    box.hidden = false;
    event.currentTarget.hidden = true;
  });
  document.querySelectorAll('[data-action="moon-copy"]').forEach((el) => {
    el.addEventListener('click', async () => {
      const proj = state.moonProject;
      const stage = (proj?.stages || []).find((s) => s.id === el.dataset.id);
      if (!stage) return;
      try {
        await navigator.clipboard.writeText(stage.article || '');
        toast('已复制，可以去知乎发了');
      } catch {
        toast('复制失败，手动选一下', 'error');
      }
    });
  });
  const list = state.moonProjects || [];
  const captionIndex = (i) => {
    state.moonRingIndex = i;
    const proj = list[i];
    if (!proj) return;
    const count = document.getElementById('moon-count');
    if (count) count.textContent = String(i + 1).padStart(2, '0') + ' / ' + String(list.length).padStart(2, '0');
    const title = document.getElementById('moon-caption-title');
    if (title) title.textContent = proj.title;
    const goal = document.getElementById('moon-caption-goal');
    if (goal) goal.textContent = proj.goal || '还没写目标';
    const enter = document.querySelector('[data-action="moon-enter"]');
    if (enter) enter.dataset.id = proj.id;
    document.querySelectorAll('.moon-dotnav').forEach((d, k) => d.classList.toggle('on', k === i));
  };

  if (window.__moonStage && typeof window.__moonStage.destroy === 'function') {
    try { window.__moonStage.destroy(); } catch {}
    window.__moonStage = null;
  }
  if (window.__moonRingTimer) { clearInterval(window.__moonRingTimer); window.__moonRingTimer = null; }

  layoutMoonRing();

  const stepRing = (delta) => {
    const total = list.length;
    if (total < 2) return;
    state.moonRingIndex = (state.moonRingIndex + delta + total) % total;
    layoutMoonRing();
    captionIndex(state.moonRingIndex);
  };

  document.querySelector('[data-action="moon-ring-prev"]')?.addEventListener('click', () => stepRing(-1));
  document.querySelector('[data-action="moon-ring-next"]')?.addEventListener('click', () => stepRing(1));

  const ringBox = document.querySelector('.moon-stage');
  if (ringBox && list.length > 1) {
    let dragX = null;
    ringBox.addEventListener('wheel', (event) => {
      if (Math.abs(event.deltaY) < 8) return;
      event.preventDefault();
      stepRing(event.deltaY > 0 ? 1 : -1);
    }, { passive: false });
    ringBox.addEventListener('pointerdown', (event) => { dragX = event.clientX; });
    ringBox.addEventListener('pointerup', (event) => {
      if (dragX == null) return;
      const dx = event.clientX - dragX;
      dragX = null;
      if (Math.abs(dx) > 40) stepRing(dx > 0 ? -1 : 1);
    });
    ringBox.addEventListener('pointerleave', () => { dragX = null; });
    window.__moonRingTimer = setInterval(() => {
      if (document.hidden) return;
      if (!document.getElementById('moon-ring')) { clearInterval(window.__moonRingTimer); return; }
      stepRing(1);
    }, 6000);
  }

  document.querySelectorAll('[data-action="moon-dot"]').forEach((el) => {
    el.addEventListener('click', () => {
      const i = Number(el.dataset.index) || 0;
      state.moonRingIndex = i;
      layoutMoonRing();
      captionIndex(i);
    });
  });
  document.querySelector('[data-action="moon-enter"]')?.addEventListener('click', (event) => {
    const id = event.currentTarget.dataset.id;
    if (id) moonOpenProject(id);
  });
  document.querySelectorAll('[data-action="moon-open"]').forEach((el) => {
    el.addEventListener('click', () => {
      // 网格模式（只有 1 个项目、或手机窄屏）没有环形景深，
      // 卡片身上也没有 front 标记，点哪张就直接进哪张。
      if (!el.classList.contains('moon-card-ring')) {
        moonOpenProject(el.dataset.id);
        return;
      }
      if (!el.classList.contains('front')) {
        state.moonRingIndex = Number(el.dataset.index) || 0;
        layoutMoonRing();
        captionIndex(state.moonRingIndex);
        return;
      }
      moonOpenProject(el.dataset.id);
    });
  });
  const form = document.getElementById('moon-form');
  if (form) {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const input = document.getElementById('moon-input');
      const text = String(input?.value || '').trim();
      if (!text) return;
      if (input) input.value = '';
      moonSendMessage(text);
    });
  }
  const log = document.getElementById('moon-log');
  if (log) log.scrollTop = log.scrollHeight;

  // ---- 右栏页签：现状 / 资料 ----
  document.querySelectorAll('[data-action="moon-tab"]').forEach((el) => {
    el.addEventListener('click', () => {
      state.moonTab = el.dataset.tab === 'items' ? 'items' : 'status';
      renderView();
    });
  });

  const roomProjectId = state.moonProject ? state.moonProject.id : '';
  if (state.moonTab === 'items' && roomProjectId) {
    const scoped = (extra = '') => `/api/moonmirror/items?project=${encodeURIComponent(roomProjectId)}${extra}`;
    const applyItems = (items) => {
      state.moonProjectItems = items || [];
      renderView();
    };

    document.querySelector('[data-action="moon-item-pick"]')?.addEventListener('click', () => {
      document.getElementById('moon-item-file')?.click();
    });
    document.getElementById('moon-item-file')?.addEventListener('change', async (event) => {
      const files = Array.from(event.target.files || []);
      for (const file of files) await mirrorUploadFile(file, roomProjectId);
      event.target.value = '';
    });
    document.querySelector('[data-action="moon-item-link"]')?.addEventListener('click', async () => {
      const raw = prompt('粘贴一个链接，放进这个项目的资料板：');
      if (!raw) return;
      const res = await api(scoped(), { method: 'POST', body: JSON.stringify({ url: raw }) });
      if (res.error) { toast(res.error, 'error'); return; }
      applyItems(res.items);
      toast('放进项目资料板了');
    });

    const box = document.getElementById('moon-items');
    if (box) {
      let depth = 0;
      box.addEventListener('dragenter', (event) => {
        event.preventDefault();
        depth += 1;
        box.classList.add('drop');
      });
      box.addEventListener('dragover', (event) => {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      });
      box.addEventListener('dragleave', () => {
        depth = Math.max(0, depth - 1);
        if (!depth) box.classList.remove('drop');
      });
      box.addEventListener('drop', async (event) => {
        event.preventDefault();
        depth = 0;
        box.classList.remove('drop');
        const files = Array.from(event.dataTransfer?.files || []);
        if (files.length) {
          for (const file of files) await mirrorUploadFile(file, roomProjectId);
          return;
        }
        const links = linksFromDrop(event.dataTransfer);
        if (links.length) {
          for (const link of links) {
            const res = await api(scoped(), { method: 'POST', body: JSON.stringify({ url: link.url, title: link.title }) });
            if (!res.error) state.moonProjectItems = res.items || [];
          }
          renderView();
          toast('放进项目资料板了');
          return;
        }
        const noteText = noteTextFromDrop(event.dataTransfer);
        if (noteText) {
          const res = await api(scoped(), { method: 'POST', body: JSON.stringify({ text: noteText }) });
          if (!res.error) state.moonProjectItems = res.items || [];
          renderView();
          toast('记成便签放进这个项目了');
          return;
        }
        toast('没认出内容，试试「＋文件」或者「＋链接」', 'error');
      });
    }

    document.querySelectorAll('[data-action="mirror-remove"]').forEach((el) => {
      el.addEventListener('click', async (event) => {
        event.preventDefault();
        event.stopPropagation();
        const res = await api(scoped(`&id=${encodeURIComponent(el.dataset.id)}`), { method: 'DELETE' });
        if (res.error) { toast(res.error, 'error'); return; }
        applyItems(res.items);
      });
    });
    document.querySelectorAll('[data-action="mirror-rename"]').forEach((el) => {
      el.addEventListener('click', async (event) => {
        event.preventDefault();
        event.stopPropagation();
        const name = prompt('给它起个名字：');
        if (name === null) return;
        const res = await api(scoped(`&id=${encodeURIComponent(el.dataset.id)}`), { method: 'PATCH', body: JSON.stringify({ title: name.trim() }) });
        if (res.error) { toast(res.error, 'error'); return; }
        applyItems(res.items);
      });
    });
    document.querySelectorAll('[data-action="mirror-promote"]').forEach((el) => {
      el.addEventListener('click', async (event) => {
        event.preventDefault();
        event.stopPropagation();
        const res = await api('/api/moonmirror/promote', {
          method: 'POST',
          body: JSON.stringify({ projectId: roomProjectId, itemId: el.dataset.id }),
        });
        if (res.error) { toast(res.error, 'error'); return; }
        state.moonItems = res.items || [];
        toast('已经放进全局月镜');
      });
    });
    document.querySelectorAll('[data-action="mirror-note-more"]').forEach((el) => {
      el.addEventListener('click', (event) => {
        event.stopPropagation();
        const card = el.closest('.mirror-card');
        if (!card) return;
        const open = card.classList.toggle('open');
        el.textContent = open ? '收起' : '展开';
      });
    });
  }

  // 房间重绘后，麦克风/语音条的状态要跟上（比如正在听的时候切过来）
  updateVoiceUi();
}

// 房间发消息：打字和语音走同一条路。
async function moonSendMessage(text, options = {}) {
  const said = String(text || '').trim();
  if (!said || state.moonSending || !state.moonProject) return;
  state.moonSending = true;
  state.moonMessages = [...state.moonMessages, { id: 'pending', role: 'user', content: said, createdAt: new Date().toISOString() }];
  renderView();
  let reply = null;
  try {
    const res = await api('/api/moonring/chat', {
      method: 'POST',
      body: JSON.stringify({ projectId: state.moonProject.id, message: said }),
    });
    if (res.error) throw new Error(res.error);
    reply = res.assistantMessage;
    state.moonMessages = [...state.moonMessages.filter((m) => m.id !== 'pending'), res.userMessage, res.assistantMessage];
    moonSyncProject(res.project);
  } catch (error) {
    toast(error.message || '发送失败', 'error');
  } finally {
    state.moonSending = false;
    renderView();
    const logEl = document.getElementById('moon-log');
    if (logEl) logEl.scrollTop = logEl.scrollHeight;
  }
  // 语音：房间里的她也念出来，规则跟主对话一致（语音开关 + 自动念）。
  if (state.view !== 'moonring') return;
  if (reply?.content && state.voice.on && state.voice.autoSpeak) {
    speak(reply.content, {
      messageId: reply.id,
      onDone: () => {
        if (state.voice.handsFree && state.view === 'moonring') startListening();
      },
    });
  } else if (state.voice.handsFree) {
    voice.restartTimer = setTimeout(() => {
      if (!voice.listening && state.view === 'moonring') startListening();
    }, 700);
  }
}

// ---------- 月镜 · 委托板 ----------
function mirrorDueLabel(task) {
  const info = dueInfo(task.due);
  return { label: info.label, cls: info.cls };
}

function mirrorTaskCard(task) {
  const due = mirrorDueLabel(task);
  return `<article class="mirror-card quest" data-kind="task" data-id="${esc(task.id)}">
    <span class="mirror-ice" aria-hidden="true"></span>
    <div class="mirror-card-top">
      <span class="mirror-tag">委托</span>
      <span class="mirror-due ${esc(due.cls)}">${esc(due.label)}</span>
      <button class="mirror-check" type="button" data-action="mirror-done" data-id="${esc(task.id)}" title="标记完成（日程里同步）" aria-label="标记完成">${icon('check', 11)}</button>
    </div>
    <h3 class="mirror-card-title">${esc(task.title)}</h3>
    <div class="mirror-card-more">
      <p class="mirror-card-note">${task.detail ? esc(task.detail) : '没有补充说明。'}</p>
      <button class="link-btn" type="button" data-action="mirror-agenda">去日程里改时间 ${icon('arrow', 11)}</button>
    </div>
  </article>`;
}

function mirrorSizeText(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function mirrorFileHref(item) {
  return `/api/moonmirror/file?id=${encodeURIComponent(item.id)}`;
}

// 板上的一张卡：委托 / 链接 / 便签 / 图片 / 可预览文档 / 只能下载的文件
function mirrorItemCard(item, opts = {}) {
  const promote = opts.project
    ? `<button class="link-btn moon-promote" type="button" data-action="mirror-promote" data-id="${esc(item.id)}">放到全局</button>`
    : '';
  const sendBtn = opts.send
    ? `<button class="link-btn moon-promote" type="button" data-action="mirror-send" data-id="${esc(item.id)}">→ 发到项目</button>`
    : '';
  if (item.kind === 'note') {
    return `<article class="mirror-card note" data-kind="note" data-id="${esc(item.id)}">
      <span class="mirror-ice" aria-hidden="true"></span>
      <div class="mirror-card-top">
        <span class="mirror-tag">便签</span>
        <span class="mirror-host">${esc(formatShortDate(item.at))}</span>
        <button class="mirror-remove" type="button" data-action="mirror-remove" data-id="${esc(item.id)}" title="从板上摘下来">×</button>
      </div>
      <div class="mirror-note-text">${esc(item.text || '')}</div>
      <button class="link-btn" type="button" data-action="mirror-note-more">展开</button>
      ${promote}${sendBtn}
    </article>`;
  }

  if (item.kind === 'link') {
    return `<article class="mirror-card link" data-kind="link" data-id="${esc(item.id)}">
      <span class="mirror-ice" aria-hidden="true"></span>
      <div class="mirror-card-top">
        <span class="mirror-tag">链接</span>
        <span class="mirror-host">${esc(item.host || '')}</span>
        <button class="mirror-edit" type="button" data-action="mirror-rename" data-id="${esc(item.id)}" title="改个名字">✎</button>
        <button class="mirror-remove" type="button" data-action="mirror-remove" data-id="${esc(item.id)}" title="从板上摘下来">×</button>
      </div>
      ${item.image ? `<a class="mirror-thumb" href="${esc(item.url)}" target="_blank" rel="noopener"><img src="${esc(item.image)}" alt="" loading="lazy" referrerpolicy="no-referrer"></a>` : ''}
      <a class="mirror-card-title" href="${esc(item.url)}" target="_blank" rel="noopener">${esc(item.title || item.url)}</a>
      ${item.desc ? `<p class="mirror-card-desc">${esc(item.desc)}</p>` : ''}
      <div class="mirror-card-foot"><span>${esc(formatShortDate(item.at))}</span></div>
      ${promote}${sendBtn}
    </article>`;
  }

  const mime = String(item.mime || '');
  const isImage = mime.startsWith('image/');
  const isPdf = mime === 'application/pdf';
  const isOffice = MIRROR_OFFICE_RE.test(String(item.name || ''));
  const isText = MIRROR_TEXT_RE.test(String(item.name || ''));
  const canView = isImage || isPdf || isOffice || isText;
  // 文档走「一页一图」的预览页，不依赖浏览器 PDF 插件
  const href = isOffice
    ? `/api/moonmirror/preview?id=${encodeURIComponent(item.id)}`
    : mirrorFileHref(item);
  const tag = isImage ? '图片' : isPdf ? 'PDF' : isOffice ? '文档' : isText ? '文本' : '文件';
  const sizeText = mirrorSizeText(item.size);
  return `<article class="mirror-card file" data-kind="file" data-id="${esc(item.id)}">
    <span class="mirror-ice" aria-hidden="true"></span>
    <div class="mirror-card-top">
      <span class="mirror-tag">${tag}</span>
      <span class="mirror-host">${esc(sizeText)}</span>
      <button class="mirror-remove" type="button" data-action="mirror-remove" data-id="${esc(item.id)}" title="从板上摘下来">×</button>
    </div>
    ${isImage
      ? `<a class="mirror-thumb" href="${href}" target="_blank" rel="noopener"><img src="${href}" alt="${esc(item.name)}" loading="lazy"></a>
         <a class="mirror-file-name" href="${href}" target="_blank" rel="noopener">${esc(item.name)}</a>`
      : `<a class="mirror-card-title" href="${href}" ${canView ? 'target="_blank" rel="noopener"' : `download="${esc(item.name)}"`}>${esc(item.name)}</a>
         <span class="mirror-view-tag ${canView ? '' : 'dim'}">${canView ? '点击查看' : '只能下载'}</span>`}
    <div class="mirror-card-foot"><span>${esc(formatShortDate(item.at))}</span></div>
    ${promote}${sendBtn}
  </article>`;
}

function renderMoonmirror() {
  const tasks = (state.tasks || [])
    .filter((t) => !t.done)
    .slice()
    .sort((a, b) => String(a.due || '9999-99-99').localeCompare(String(b.due || '9999-99-99')));
  const items = state.moonItems || [];
  const cards = [...tasks.map(mirrorTaskCard), ...items.map((it) => mirrorItemCard(it, { send: true }))];
  return `
    <div class="page-head">
      <div>
        <div class="eyebrow">MOONMIRROR / 月镜</div>
        <h1>月镜</h1>
        <p class="page-sub">日程里的委托会自己落在这块板上；图片、压缩包、链接直接拖进来。</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-ghost" data-action="mirror-pick" type="button">${icon('plus', 14)} 选文件</button>
        <button class="btn btn-ghost" data-action="mirror-paste" type="button">粘贴</button>
        <button class="btn btn-ghost" data-action="mirror-add" type="button">贴个链接</button>
        <input type="file" id="mirror-file" multiple hidden>
      </div>
    </div>
    <form class="mirror-quick" id="mirror-quick">
      <input class="input" id="mirror-quick-input" placeholder="链接或一句话，粘在这里直接贴上板…" autocomplete="off">
      <button class="btn btn-primary" type="submit">贴上</button>
    </form>
    <section class="mirror-board" id="mirror-board">
      <span class="mirror-beam" aria-hidden="true"></span>
      <span class="mirror-ray" aria-hidden="true"></span>
      <span class="mirror-orn tl" aria-hidden="true"></span>
      <span class="mirror-orn tr" aria-hidden="true"></span>
      <span class="mirror-orn bl" aria-hidden="true"></span>
      <span class="mirror-orn br" aria-hidden="true"></span>
      ${cards.length
        ? `<div class="mirror-grid">${cards.join('')}</div>`
        : `<div class="mirror-empty"><strong>板子还空着</strong><span>图片、压缩包、链接都可以直接拖到这里；日程里加的任务也会自己出现。</span></div>`}
      <div class="mirror-drop-tip">松手，就贴上</div>
    </section>
    <div class="mirror-foot">${tasks.length} 个委托 · ${items.length} 个文件 · 未完成的任务会自动上板</div>
  `;
}

// 从拖放数据里抠链接：浏览器、微信、文件管理器给的东西格式不一样，挨个试。
function linksFromDrop(dt) {
  if (!dt) return [];
  const urls = new Set();
  const add = (value) => {
    String(value || '').split(/\r?\n/).forEach((line) => {
      const text = line.trim();
      if (!text || text.startsWith('#')) return;
      if (/^https?:\/\//i.test(text)) urls.add(text);
    });
  };
  add(dt.getData('text/uri-list'));
  if (!urls.size) {
    const html = dt.getData('text/html') || '';
    const found = html.match(/href\s*=\s*["']([^"']+)["']/i);
    if (found) add(found[1]);
  }
  if (!urls.size) add(dt.getData('text/plain'));
  const plain = String(dt.getData('text/plain') || '').trim();
  const title = plain && !/^https?:\/\//i.test(plain) ? plain.slice(0, 120) : '';
  const list = [...urls];
  return list.map((url) => ({ url, title: list.length === 1 ? title : '' }));
}

async function mirrorAddLink(rawUrl, title) {
  try {
    const res = await api('/api/moonmirror/items', { method: 'POST', body: JSON.stringify({ url: rawUrl, title: title || '' }) });
    if (res.error) throw new Error(res.error);
    state.moonItems = res.items || [];
    renderView();
    toast(res.duplicated ? '这个链接已经在板上了，挪到了最前面' : '贴上了');
    // 标题/封面是后台抓的，几秒后再刷一次
    if (!title) setTimeout(mirrorRefreshItems, 4000);
  } catch (error) {
    toast(error.message || '贴不上，检查一下链接', 'error');
  }
}

const MIRROR_MAX_BYTES = 60 * 1024 * 1024;
const MIRROR_OFFICE_RE = /\.(docx?|pptx?|xlsx?|odt|odp|ods|rtf)$/i;
const MIRROR_TEXT_RE = /\.(txt|md|json|csv|log|xml|ya?ml)$/i;

async function mirrorHandleText(text) {
  const raw = String(text || '').trim();
  if (!raw) return false;
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const urlLine = lines.find((l) => /^https?:\/\/\S+$/i.test(l));
  if (urlLine) {
    // 支持「第一行写名字，第二行贴网址」
    const title = lines.filter((l) => l !== urlLine).join(' ').slice(0, 120);
    await mirrorAddLink(urlLine, title);
    return true;
  }
  await mirrorAddNote(raw);
  return true;
}

async function mirrorRefreshItems() {
  if (state.view !== 'moonmirror') return;
  try {
    const res = await api('/api/moonmirror/items');
    if (res.error) return;
    state.moonItems = res.items || [];
    renderView();
  } catch {}
}

// 剪贴板：微信里复制出来的聊天记录、截图，走这条路才拿得到
async function mirrorHandleClipboard(cd) {
  if (!cd) return false;
  const files = Array.from(cd.files || []);
  if (files.length) {
    for (const file of files) await mirrorUploadFile(file);
    return true;
  }
  const items = Array.from(cd.items || []);
  const images = items.filter((it) => it.kind === 'file' && String(it.type || '').startsWith('image/'));
  if (images.length) {
    for (const it of images) {
      const file = it.getAsFile();
      if (file) await mirrorUploadFile(file);
    }
    return true;
  }
  const text = String(cd.getData?.('text/plain') || '');
  if (text.trim()) {
    await mirrorHandleText(text);
    return true;
  }
  const html = String(cd.getData?.('text/html') || '');
  if (html) {
    const href = html.match(/href\s*=\s*["']([^"']+)["']/i);
    if (href && /^https?:/i.test(href[1])) {
      await mirrorAddLink(href[1]);
      return true;
    }
    const plain = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (plain) {
      await mirrorAddNote(plain);
      return true;
    }
  }
  return false;
}

// 从拖放数据里抠出纯文字（微信聊天记录拖出来就是这个）
function noteTextFromDrop(dt) {
  if (!dt) return '';
  const plain = String(dt.getData('text/plain') || '').trim();
  if (plain) return plain.slice(0, 4000);
  const html = String(dt.getData('text/html') || '');
  if (!html) return '';
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 4000);
}

async function mirrorAddNote(text) {
  const said = String(text || '').trim();
  if (!said) return;
  try {
    const res = await api('/api/moonmirror/items', { method: 'POST', body: JSON.stringify({ text: said }) });
    if (res.error) throw new Error(res.error);
    state.moonItems = res.items || [];
    renderView();
    toast('贴成一条便签了');
  } catch (error) {
    toast(error.message || '贴不上', 'error');
  }
}

// 拖进来的真文件：原样上传，图片会生成缩略图
async function mirrorUploadFile(file, projectId) {
  if (!file) return;
  if (file.size > MIRROR_MAX_BYTES) {
    toast(`${file.name} 有 ${mirrorSizeText(file.size)}，超过 60MB 上限`, 'error');
    return;
  }
  toast(`正在上传 ${file.name}…`);
  try {
    const res = await fetch('/api/moonmirror/upload', {
      method: 'POST',
      headers: {
        'x-file-name': encodeURIComponent(file.name || 'file'),
        'Content-Type': file.type || 'application/octet-stream',
        ...(projectId ? { 'x-project-id': projectId } : {}),
      },
      body: file,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new Error(data.error || `上传失败（${res.status}）`);
    if (projectId) state.moonProjectItems = data.items || [];
    else state.moonItems = data.items || [];
    renderView();
    toast(`${file.name} 已贴上`);
  } catch (error) {
    toast(error.message || '上传失败，检查一下网络', 'error');
  }
}

// ---------- 月镜 · 寒冰 / 焚化动画 ----------
// 顺序：结霜 → 化水 → 点燃 → 灰烬。卡片的消失用逐帧蒙版（从下往上烧穿），
// 火星、灰、水珠用一张全屏 canvas 画；比贴生成视频更清楚，也不用额外素材。
function mirrorFxLayer() {
  const canvas = document.createElement('canvas');
  canvas.className = 'mirror-fx-canvas';
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const size = () => {
    canvas.width = Math.max(1, Math.floor(innerWidth * dpr));
    canvas.height = Math.max(1, Math.floor(innerHeight * dpr));
    canvas.style.width = innerWidth + 'px';
    canvas.style.height = innerHeight + 'px';
  };
  size();
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  const parts = [];
  let alive = true;
  let raf = 0;
  const now = () => performance.now();
  const step = () => {
    if (!alive) return;
    const stamp = now();
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (let i = parts.length - 1; i >= 0; i -= 1) {
      const p = parts[i];
      const age = (stamp - p.born) / p.life;
      if (age >= 1) { parts.splice(i, 1); continue; }
      p.vy += p.gravity;
      p.x += p.vx;
      p.y += p.vy;
      const fade = 1 - age;
      ctx.globalCompositeOperation = p.kind === 'ash' ? 'source-over' : 'lighter';
      ctx.globalAlpha = Math.max(0, fade * p.alpha);
      ctx.fillStyle = p.color;
      const radius = Math.max(0.4, p.size * (p.kind === 'ash' ? 1 : (1 - age * 0.45)));
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return {
    spark(x, y) {
      parts.push({
        kind: 'spark', x: x + (Math.random() - 0.5) * 20, y: y + (Math.random() - 0.5) * 6,
        vx: (Math.random() - 0.5) * 1.7, vy: -(0.5 + Math.random() * 2.3), gravity: 0.014,
        size: 0.7 + Math.random() * 1.7, life: 380 + Math.random() * 560, born: now(),
        color: Math.random() < 0.45 ? '#ffd9a0' : '#ff9a4a', alpha: 0.9,
      });
    },
    ash(x, y) {
      parts.push({
        kind: 'ash', x: x + (Math.random() - 0.5) * 30, y,
        vx: (Math.random() - 0.5) * 0.75, vy: -(0.15 + Math.random() * 0.85), gravity: -0.003,
        size: 1 + Math.random() * 2, life: 1100 + Math.random() * 1300, born: now(),
        color: Math.random() < 0.4 ? '#8f8b82' : '#c9c3b6', alpha: 0.42,
      });
    },
    drip(x, y) {
      parts.push({
        kind: 'drip', x, y, vx: 0, vy: 0.7 + Math.random() * 0.9, gravity: 0.05,
        size: 0.9 + Math.random() * 1.1, life: 340 + Math.random() * 220, born: now(),
        color: '#bfe6ff', alpha: 0.6,
      });
    },
    destroy() {
      alive = false;
      cancelAnimationFrame(raf);
      canvas.remove();
    },
  };
}

function mirrorClamp(v, a = 0, b = 1) {
  return Math.max(a, Math.min(b, v));
}

async function mirrorDissolveCard(card) {
  if (!card || card.dataset.leaving === '1') return;
  card.dataset.leaving = '1';
  const rect = card.getBoundingClientRect();
  const frost = document.createElement('div');
  frost.className = 'mirror-frost-layer';
  card.appendChild(frost);
  const ember = document.createElement('div');
  ember.className = 'mirror-ember';
  ember.style.left = rect.left + 4 + 'px';
  ember.style.width = Math.max(40, rect.width - 8) + 'px';
  ember.style.top = rect.top + rect.height - 8 + 'px';
  ember.style.opacity = '0';
  document.body.appendChild(ember);
  // 焦边：火线上面那一截烧黑的部分
  const char = document.createElement('div');
  char.className = 'mirror-char';
  char.style.left = rect.left + 1 + 'px';
  char.style.width = Math.max(40, rect.width - 2) + 'px';
  char.style.opacity = '0';
  document.body.appendChild(char);
  const fx = mirrorFxLayer();
  // 调试用：window.__MIRROR_FX_MS 可以把这段动画放慢，方便逐帧看
  const duration = Number(window.__MIRROR_FX_MS) || 2050;
  const start = performance.now();
  await new Promise((resolve) => {
    const frame = () => {
      const t = mirrorClamp((performance.now() - start) / duration);
      // 0–0.16 结霜；0.16–0.34 化水；0.34–1 烧穿
      const freeze = mirrorClamp(t / 0.16);
      const melt = mirrorClamp((t - 0.16) / 0.18);
      const burn = mirrorClamp((t - 0.34) / 0.66);
      frost.style.opacity = String(Math.max(0, 0.62 * freeze * (1 - melt * 0.95)));
      frost.style.transform = `scaleY(${1 + melt * 0.03})`;
      card.style.filter = `saturate(${(1 - freeze * 0.6 - burn * 0.25).toFixed(3)}) brightness(${(1 + freeze * 0.05 - burn * 0.55).toFixed(3)})`;
      const cut = burn * 108;
      const mask = `linear-gradient(to top, rgba(0,0,0,0) ${Math.max(0, cut - 9).toFixed(2)}%, #000 ${cut.toFixed(2)}%)`;
      card.style.webkitMaskImage = mask;
      card.style.maskImage = mask;
      const lineY = rect.top + rect.height * (1 - burn);
      ember.style.top = lineY - 10 + 'px';
      ember.style.opacity = burn > 0.01 ? String(Math.min(1, burn * 5) * Math.max(0, 1 - Math.max(0, burn - 0.9) * 8)) : '0';
      char.style.top = lineY - 54 + 'px';
      char.style.opacity = burn > 0.02 ? String(Math.min(0.92, burn * 2.2) * Math.max(0, 1 - Math.max(0, burn - 0.9) * 8)) : '0';
      if (burn > 0 && burn < 1) {
        const width = Math.max(40, rect.width - 8);
        for (let i = 0; i < 4; i += 1) fx.spark(rect.left + 4 + Math.random() * width, lineY);
        if (burn > 0.35 && Math.random() < 0.6) fx.ash(rect.left + 4 + Math.random() * width, lineY - 6);
      }
      if (melt > 0.05 && melt < 0.95 && Math.random() < 0.5) {
        fx.drip(rect.left + 6 + Math.random() * (rect.width - 12), rect.top + rect.height * (0.35 + Math.random() * 0.4));
      }
      if (t >= 1) { resolve(); return; }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  ember.remove();
  char.remove();
  fx.destroy();
  card.remove();
}

async function mirrorCompleteCard(card) {
  if (!card) return;
  const btn = card.querySelector('[data-action="mirror-done"]');
  if (btn) btn.classList.add('done');
  card.classList.add('completing');
  await new Promise((resolve) => setTimeout(resolve, 520));
  card.remove();
}

function bindMoonmirror() {
  const board = document.getElementById('mirror-board');
  if (!board) return;
  document.getElementById('mirror-quick')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = document.getElementById('mirror-quick-input');
    const text = String(input?.value || '').trim();
    if (!text) return;
    if (input) input.value = '';
    await mirrorHandleText(text);
  });
  let depth = 0;
  board.addEventListener('dragenter', (event) => {
    event.preventDefault();
    depth += 1;
    board.classList.add('drop');
  });
  board.addEventListener('dragover', (event) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  });
  board.addEventListener('dragleave', () => {
    depth = Math.max(0, depth - 1);
    if (!depth) board.classList.remove('drop');
  });
  board.addEventListener('drop', async (event) => {
    event.preventDefault();
    depth = 0;
    board.classList.remove('drop');
    const dt = event.dataTransfer;
    const files = Array.from(dt?.files || []);
    // 有真文件就先传文件（微信、资源管理器拖进来的都是这种）
    if (files.length) {
      for (const file of files) await mirrorUploadFile(file);
      return;
    }
    const links = linksFromDrop(dt);
    if (links.length) {
      for (const link of links) await mirrorAddLink(link.url, link.title);
      return;
    }
    // 微信聊天记录、随手复制的一段字：存成便签
    const noteText = noteTextFromDrop(dt);
    if (noteText) {
      await mirrorAddNote(noteText);
      return;
    }
    const types = Array.from(dt?.types || []).join('、');
    if (!types) {
      toast('微信的卡片消息不支持拖拽也不支持复制。右键「打开方式」用浏览器打开，复制网址贴到上面的输入框；或者截图后 Ctrl+V。', 'error');
      return;
    }
    toast(`没认出这是什么（浏览器给的类型：${types}）。可以在微信里复制后按 Ctrl+V，或点「选文件」。`, 'error');
  });
  document.querySelector('[data-action="mirror-pick"]')?.addEventListener('click', () => {
    document.getElementById('mirror-file')?.click();
  });
  document.getElementById('mirror-file')?.addEventListener('change', async (event) => {
    const files = Array.from(event.target.files || []);
    for (const file of files) await mirrorUploadFile(file);
    event.target.value = '';
  });

  // 粘贴：微信复制出来的聊天记录/截图只能走剪贴板（拖拽拿不到）
  if (window.__mirrorPasteHandler) {
    document.removeEventListener('paste', window.__mirrorPasteHandler);
  }
  const onMirrorPaste = async (event) => {
    if (state.view !== 'moonmirror') return;
    const el = event.target;
    const tag = String(el?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || el?.isContentEditable) return;
    const handled = await mirrorHandleClipboard(event.clipboardData);
    if (handled) event.preventDefault();
  };
  window.__mirrorPasteHandler = onMirrorPaste;
  document.addEventListener('paste', onMirrorPaste);

  document.querySelector('[data-action="mirror-paste"]')?.addEventListener('click', async () => {
    try {
      if (navigator.clipboard?.read) {
        const clips = await navigator.clipboard.read();
        let handled = false;
        for (const clip of clips) {
          const imageType = clip.types.find((t) => t === 'image/png' || t === 'image/jpeg');
          if (imageType) {
            const blob = await clip.getType(imageType);
            const ext = imageType === 'image/png' ? '.png' : '.jpg';
            await mirrorUploadFile(new File([blob], `粘贴的图片${Date.now()}${ext}`, { type: imageType }));
            handled = true;
          }
          if (clip.types.includes('text/plain')) {
            const text = await (await clip.getType('text/plain')).text();
            handled = (await mirrorHandleText(text)) || handled;
          }
        }
        if (handled) return;
      }
      const text = await navigator.clipboard.readText();
      if (!(await mirrorHandleText(text))) toast('剪贴板里没有能贴的东西', 'error');
    } catch (error) {
      toast(`读不到剪贴板：${error.message || '浏览器没给权限'}`, 'error');
    }
  });
  document.querySelector('[data-action="mirror-add"]')?.addEventListener('click', async () => {
    const raw = prompt('粘贴一个链接（http / https）：');
    if (!raw) return;
    await mirrorAddLink(raw);
  });
  document.querySelectorAll('[data-action="mirror-rename"]').forEach((el) => {
    el.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      const name = prompt('给这个链接起个名字（能看出是哪篇文章就行）：');
      if (name === null) return;
      const res = await api(`/api/moonmirror/items?id=${encodeURIComponent(el.dataset.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: name.trim() }),
      });
      if (res.error) { toast(res.error, 'error'); return; }
      state.moonItems = res.items || [];
      renderView();
    });
  });
  document.querySelectorAll('[data-action="mirror-send"]').forEach((el) => {
    el.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const projects = state.moonProjects || [];
      if (!projects.length) {
        toast('还没有月鸣项目，先去「月鸣」建一个');
        return;
      }
      const itemId = el.dataset.id;
      openModal(`<h3 class="modal-title">发到哪个项目？</h3>
        <div class="pick-list">
          ${projects.map((p) => `<button class="pick-item" type="button" data-action="mirror-send-pick" data-id="${esc(itemId)}" data-project="${esc(p.id)}">
            <span>${esc(p.title)}</span><span class="pick-sub">${esc(p.stage || '开始')}</span>
          </button>`).join('')}
        </div>
        <div class="form-actions"><button class="btn btn-ghost" type="button" data-action="close-modal">取消</button></div>`);
      document.querySelectorAll('[data-action="mirror-send-pick"]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          const res = await api('/api/moonmirror/send', {
            method: 'POST',
            body: JSON.stringify({ itemId: btn.dataset.id, projectId: btn.dataset.project }),
          });
          if (res.error) {
            btn.disabled = false;
            toast(res.error, 'error');
            return;
          }
          closeModal();
          toast(res.duplicated ? '这个项目里已经有同一条链接了' : `已发到「${res.projectTitle}」的资料板`);
        });
      });
    });
  });
  document.querySelectorAll('[data-action="mirror-note-more"]').forEach((el) => {
    el.addEventListener('click', (event) => {
      event.stopPropagation();
      const card = el.closest('.mirror-card');
      if (!card) return;
      const open = card.classList.toggle('open');
      el.textContent = open ? '收起' : '展开';
    });
  });
  document.querySelectorAll('[data-action="mirror-remove"]').forEach((el) => {
    el.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      const card = el.closest('.mirror-card');
      const res = await api(`/api/moonmirror/items?id=${encodeURIComponent(el.dataset.id)}`, { method: 'DELETE' });
      if (res.error) { toast(res.error, 'error'); return; }
      state.moonItems = res.items || [];
      if (card) await mirrorDissolveCard(card);
      renderView();
    });
  });
  document.querySelectorAll('[data-action="mirror-done"]').forEach((el) => {
    el.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      const card = el.closest('.mirror-card');
      const id = el.dataset.id;
      try {
        const res = await api(`/api/tasks/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ done: true }),
        });
        if (res.error) throw new Error(res.error);
        state.tasks = (state.tasks || []).map((t) => (t.id === id ? res.task : t));
        await mirrorCompleteCard(card);
        refreshNavCounts();
        renderView();
        toast('已完成，日程那边也同步了');
      } catch (error) {
        toast(error.message || '标记失败', 'error');
      }
    });
  });
  document.querySelectorAll('[data-action="mirror-agenda"]').forEach((el) => {
    el.addEventListener('click', (event) => {
      event.stopPropagation();
      navigate('agenda');
    });
  });
  document.querySelectorAll('.mirror-card.quest').forEach((card) => {
    card.addEventListener('click', () => card.classList.toggle('open'));
  });
}

function renderCalendar() {
  return `
    <div class="page-head">
      <div>
        <div class="eyebrow">CALENDAR / 日历</div>
        <h1>日程</h1>
        <p class="page-sub">加、改、删都在下面；手机自带日历能订阅同一份，到点系统会提醒。</p>
      </div>
      <div class="page-actions">
        <a class="btn btn-ghost" href="/calendar.html" target="_blank" rel="noopener">单独打开</a>
      </div>
    </div>
    <iframe src="/calendar.html" title="日程" style="width:100%;height:calc(100vh - 220px);min-height:560px;border:0;border-radius:14px;background:#0d1117"></iframe>`;
}

// ---------- Presence / 接入状态 ----------

function presenceTone(status) {
  if (status === 'connected') return 'ok';
  if (status === 'starting' || status === 'stale') return 'warn';
  if (status === 'not_configured') return 'muted';
  return 'bad';
}

function presenceWhen(value) {
  if (!value) return '还没记录';
  const t = Date.parse(value);
  if (!Number.isFinite(t)) return '还没记录';
  return `${formatShortDate(value)} ${formatTime(value)}`;
}

function presenceShort() {
  const adapters = state.presence?.adapters || [];
  if (!adapters.length) return '检查中';
  const online = adapters.filter((a) => a.status === 'connected').length;
  if (!online) return '未接上';
  return `${online} 个已接`;
}

function presenceAdapterCard(adapter) {
  const tone = presenceTone(adapter.status);
  const label = adapter.statusLabel || adapter.status || '检查中';
  const details = [];
  if (adapter.detail) details.push(esc(adapter.detail));
  if (adapter.account && adapter.nickname && adapter.account !== adapter.nickname) {
    details.push(`账号 ${esc(adapter.account)}`);
  }
  if (adapter.lastOkAt) details.push(`上次正常 ${presenceWhen(adapter.lastOkAt)}`);
  if (adapter.lastDataAt && adapter.key === 'board') details.push(`数据时间 ${presenceWhen(adapter.lastDataAt)}`);
  if (adapter.lastError && adapter.status !== 'connected') details.push(`原因：${esc(adapter.lastError)}`);
  const browser = adapter.browser || null;
  if (browser) {
    details.push(browser.running ? '采集浏览器：运行中' : '采集浏览器：未开');
    if (browser.checkedAt) details.push(`状态更新 ${presenceWhen(browser.checkedAt)}`);
    if (!browser.running && browser.detail) details.push(esc(browser.detail));
  }
  const isLocalPage = ['127.0.0.1', 'localhost'].includes(location.hostname);
  const boardAction = adapter.key === 'board'
    ? `<div class="presence-card-actions"><button class="btn btn-ghost btn-sm" data-action="presence-board-open" ${state.boardOpening ? 'disabled' : ''}>${state.boardOpening ? '正在打开…' : '接入'}</button><button class="btn btn-ghost btn-sm" data-action="presence-board-collect" ${state.boardCollecting ? 'disabled' : ''}>${state.boardCollecting ? '正在采集…' : '立即采集'}</button></div>`
    : '';
  const boardCloudNote = adapter.key === 'board'
    ? '<div class="presence-source">采集在你电脑上运行；「接入」会打开那台电脑上的采集浏览器，「立即采集」让它马上抓一次。</div>'
    : '';
  const locationAction = adapter.key === 'location'
    ? `<div class="presence-card-actions"><button class="btn btn-ghost btn-sm" data-action="weather-locate" ${state.locating ? 'disabled' : ''}>${state.locating ? '正在定位…' : '用手机定位'}</button></div>`
    : '';
  return `<article class="card presence-card tone-${tone}">
    <div class="presence-card-head">
      <div>
        <div class="presence-name">${esc(adapter.name)}</div>
        <div class="presence-mode">${esc(adapter.mode || '')}</div>
      </div>
      <span class="presence-pill tone-${tone}"><span class="presence-dot"></span>${esc(label)}</span>
    </div>
    <div class="presence-detail">${details.join('<br>') || '还没有检查结果。'}</div>
    <div class="presence-cover">${esc(adapter.covers || '')}</div>
    ${adapter.note ? `<div class="presence-source">${esc(adapter.note)}</div>` : ''}
    ${boardCloudNote}
    ${locationAction}
    ${boardAction}
  </article>`;
}

function presenceWeatherCard(weather) {
  const text = String(weather?.text || '').trim();
  const tone = text ? 'ok' : 'unknown';
  const updated = weather?.updatedAt ? ` · 更新于 ${presenceWhen(weather.updatedAt)}` : '';
  const place = weather?.location || '深圳 · 粤海';
  const note = weather?.note || '云端读取';
  return `<article class="card presence-card presence-weather tone-${tone}">
    <div class="presence-card-head">
      <div>
        <div class="presence-name">天气</div>
        <div class="presence-mode">${esc(place)} · ${esc(weather?.source || 'Open-Meteo')}</div>
      </div>
      <span class="presence-pill tone-${tone}"><span class="presence-dot"></span>${text ? '已接入' : '未取到'}</span>
    </div>
    <div class="presence-detail">${text ? esc(text) : '正在读取天气……'}</div>
    <div class="presence-cover">当前/今明天气，30 分钟缓存；天气失败时不会瞎编。</div>
    <div class="presence-source">${esc(note)}${updated}</div>
  </article>`;
}

function renderPresence() {
  const presence = state.presence;
  if (!presence) {
    return `<div class="page-head"><div><div class="eyebrow">PRESENCE / 接入状态</div><h1>现在的接入状态</h1><p class="page-sub">正在读取接入状态……</p></div></div>
      <section class="card empty-card"><div class="empty">还没拿到状态。<br>点下面的按钮重新检查。</div>
      <div class="form-actions"><button class="btn btn-primary" data-action="presence-refresh">重新检查</button></div></section>`;
  }
  const adapters = presence.adapters || [];
  const online = adapters.filter((a) => a.status === 'connected').length;
  const total = adapters.length;
  const gap = presence.gap;
  const resume = presence.resume;
  return `
    <div class="page-head">
      <div>
        <div class="eyebrow">PRESENCE / 接入状态</div>
        <h1>现在的接入状态</h1>
        <p class="page-sub">这里是我真实连着的应用；不是“应该能接”，是“现在接没接上”。</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-ghost" data-action="presence-refresh">重新检查</button>
      </div>
    </div>

    <section class="presence-summary card">
      <div class="presence-summary-main">
        <div class="presence-big">${online}<span> / ${total}</span></div>
        <div>
          <div class="presence-summary-title">${online ? '有应用在线' : '现在没有接上任何应用'}</div>
          <div class="presence-summary-sub">上次心跳 ${presenceWhen(presence.lastHeartbeatAt)} · 服务启动 ${presenceWhen(presence.serverStartedAt)}</div>
        </div>
      </div>
      <div class="presence-summary-note">${online ? `${adapters.filter((a) => a.status === 'connected').map((a) => a.name).join('、')} 现在能读；没接上的我会明确说没接上。` : '电脑或服务关掉时，我确实不在；恢复后我会先补看这段时间的变化。'}</div>
    </section>

    <div class="presence-grid">
      ${adapters.map(presenceAdapterCard).join('')}
    </div>

    

    ${presenceWeatherCard(presence.weather)}

    ${gap ? `<section class="card resume-card">
      <div class="resume-head">
        <div>
          <div class="eyebrow">OFFLINE GAP / 上次离线</div>
          <h2>你不在的时候，我断开了 ${esc(String(Math.max(1, Math.round((gap.ms || 0) / 60000))))} 分钟</h2>
        </div>
        <span class="presence-pill tone-warn">${esc((gap.offlineSources || []).map((x) => x.name).join('、') || '接入状态')}</span>
      </div>
      <div class="resume-meta">${presenceWhen(gap.from)} → ${presenceWhen(gap.to)}</div>
      ${resume ? `<div class="resume-report">${esc(resume.reportText || '').replace(/\n/g, '<br>')}</div>
        <div class="resume-actions">
          ${resume.acknowledged ? '<span class="resume-done">这段已经跟你讲过了</span>' : '<button class="btn btn-primary" data-action="presence-ack">知道了，先这样</button>'}
        </div>` : '<div class="resume-report">离线窗口已记录，正在补看变化……</div>'}
    </section>` : ''}

    <p class="presence-note">微信是电脑登录后读本地数据库；公文通是每 2 小时定时采集，不是实时。页面/电脑关掉时我不会假装在线。</p>`;
}

function bindPresence() {
  // 状态页只有按钮动作，统一走全局 click 代理
}

// ---------- Bridge / 微信桥 ----------

function renderBridge() {
  const bridge = state.bridge || { connected: false, pending: 0, inbox: [], outbox: [], chats: [], selection: null };
  const token = state.settings?.bridgeToken || '';
  const labels = {
    draft: '待确认',
    approved: '已确认 / 待桥程序发送',
    sent: '已发送',
    failed: '发送失败',
    discarded: '已丢弃',
  };
  const outbox = (bridge.outbox || []).slice().reverse();
  const outboxHtml = outbox.length
    ? outbox.map((item) => `
      <div class="bridge-event">
        <div class="bridge-event-top"><b>${esc(item.contact || '未知联系人')}</b><span>${esc(labels[item.status] || item.status)} · ${formatTime(item.createdAt)}</span></div>
        <div class="bridge-event-content">${esc(item.content)}</div>
        ${item.error ? `<div class="form-hint">错误：${esc(item.error)}</div>` : ''}
        ${item.status === 'draft' ? `<div class="form-actions" style="margin-top:8px"><button class="btn btn-primary btn-sm" data-action="approve-draft" data-id="${esc(item.id)}">确认发送</button><button class="btn btn-ghost btn-sm" data-action="discard-draft" data-id="${esc(item.id)}">丢弃</button></div>` : ''}
        ${item.status === 'approved' ? `<div class="form-hint">桥程序下次轮询会发送；成功后这里会变成“已发送”。</div>` : ''}
      </div>`).join('')
    : `<div class="empty">还没有代发草稿。</div>`;
  const chats = bridge.chats || [];
  const selection = bridge.selection || null;
  const watch = bridge.watch || { enabled: false };
  const radar = bridge.radar || { enabled: false, items: [] };
  const radarItems = Array.isArray(radar.items) ? radar.items : [];
  const summary = bridge.summary || null;
  const urgencyLabel = (value) => ({ now: '现在', today: '今天', later: '稍后' }[value] || '稍后');
  const chatsHtml = chats.length
    ? chats.map((chat) => {
      const active = selection?.chatId === chat.id;
      return `
        <div class="bridge-event" style="border-color:${active ? 'rgba(212,175,55,.55)' : 'var(--border)'}">
          <div class="bridge-event-top">
            <b>${esc(chat.name)}</b>
            <span>${contactTypeLabel(chat.contactType)}${chat.connected ? ' · 已接入' : ''}${active ? ' · 当前读取' : ''}</span>
          </div>
          ${chat.preview ? `<div class="bridge-event-content">${esc(chat.preview)}</div>` : ''}
          <div class="form-actions" style="margin-top:8px">
            ${active
              ? `<button class="btn btn-ghost btn-sm" data-action="clear-chat">停止读取</button>`
              : `<button class="btn btn-primary btn-sm" data-action="select-chat" data-id="${esc(chat.id)}">接入</button>`}
          </div>
        </div>`;
    }).join('')
    : `<div class="empty">还没有扫描。点“从微信数据库刷新列表”，再回来选。</div>`;
  return `
    <div class="section-head">
      <div><span class="eyebrow">BRIDGE / WECHAT</span><h1>微信桥</h1><p>当前路线：微信 PC 4.x + 本地数据库只读。先只读；代发必须逐条确认。</p></div>
      <span class="status-pill ${bridge.connected ? 'online' : 'offline'}"><span class="status-dot ${bridge.connected ? '' : 'offline'}"></span>${bridge.connected ? '已连接' : '未连接'}</span>
    </div>
    <div class="settings-grid">
      <section class="card settings-card">
        <h2>桥接状态</h2>
        <p class="desc">你选了先用现在的笔记本。笔记本开机、微信 PC 登录主号时，月痕才能读消息和代发；关机/合盖就断。</p>
        <div class="status-line"><span class="status-dot ${bridge.connected ? '' : 'offline'}"></span>${bridge.connected ? `最近收到 ${bridge.inbox?.length || 0} 条` : '等待微信 PC 桥接入'}</div>
        <div class="form-hint">手机和微信 PC 可以同时在线，不影响你当前手机。文字从微信本地数据库只读，完整且不依赖 OCR；先只读、再确认代发。</div>
      </section>

      <section class="card settings-card">
        <h2>桥接 token</h2>
        <p class="desc">本地桥程序用这个 token 调用网页接口。不要发给别人。</p>
        <div class="token-box"><code>${esc(token || '（尚未生成）')}</code><button class="icon-btn" data-action="copy-token" title="复制">${icon('copy', 14)}</button></div>
        <div class="form-actions"><button class="btn btn-ghost btn-sm" data-action="rotate-bridge">生成新 token</button></div>
      </section>

      <section class="card settings-card full">
        <h2>有用消息 <span class="nav-badge">${radar.enabled ? '筛选中' : '已暂停'}</span></h2>
        <p class="desc">月痕只挑“可能对你有用”的消息；闲聊、表情包、广告、接龙留在后台，不打扰你。她只给建议，不代发。</p>
        <div class="status-line"><span class="status-dot ${radar.enabled ? '' : 'offline'}"></span>${radar.enabled ? `正在筛选${radar.lastPollAt ? ` · 上次检查 ${formatTime(radar.lastPollAt)}` : ''}` : '有用消息筛选未开启'}</div>
        <div class="form-hint">${radar.lastError ? `错误：${esc(radar.lastError)}` : `扫描到 ${radar.scannedChats || 0} 个有新消息的聊天${radar.lastCount ? `，挑出 ${radar.lastCount} 条有用` : ''}。`}</div>
        <div class="form-actions" style="margin-top:12px">
          ${radar.enabled
            ? `<button class="btn btn-ghost btn-sm" data-action="radar-stop">暂停筛选</button><button class="btn btn-ghost btn-sm" data-action="radar-scan">立即检查一次</button>`
            : `<button class="btn btn-primary btn-sm" data-action="radar-start">开始筛选有用消息</button>`}
        </div>
        <div class="radar-list">
          ${radarItems.length
            ? radarItems.map((item) => `
              <div class="radar-item">
                <div class="radar-top"><b>${esc(item.chatName || '未知聊天')}</b><span>${esc(contactTypeLabel(item.contactType))} · ${urgencyLabel(item.urgency)} · ${formatTime(item.time || item.createdAt)}</span></div>
                <div class="radar-sender">${esc(item.sender || '')}</div>
                <div class="radar-message">${esc(item.text || '')}</div>
                ${item.reason ? `<div class="radar-why"><b>为什么有用</b> ${esc(item.reason)}</div>` : ''}
                ${item.action ? `<div class="form-hint">要做：${esc(item.action)}</div>` : ''}
                ${item.suggestedReply ? `<div class="radar-reply"><div>${esc(item.suggestedReply)}</div><button class="btn btn-ghost btn-sm" data-action="copy-radar" data-id="${esc(item.id)}">复制建议</button></div>` : ''}
                <div class="form-actions" style="margin-top:8px">
                  <button class="btn btn-ghost btn-sm" data-action="radar-ack" data-id="${esc(item.id)}">已处理</button>
                  <button class="btn btn-ghost btn-sm" data-action="radar-ignore" data-chat="${esc(item.chatUsername || '')}">这个聊天不再提醒</button>
                </div>
              </div>`).join('')
            : `<div class="empty">${radar.enabled ? '目前没有需要你处理的新消息。' : '开启后，只有真正有用的消息才会出现在这里。'}</div>`}
        </div>
      </section>

      <section class="card settings-card full">
        <h2>月痕对这个群的理解 ${summary ? `<span class="nav-badge">${summary.messageCount || 0} 条背景</span>` : ''}</h2>
        <p class="desc">只总结一次旧消息，不把它们倒进“最近事件”；总结后只读之后的新消息。</p>
        ${summary
          ? `<div class="summary-text">${esc(summary.text || '')}</div>
             <div class="form-hint">总结于 ${formatTime(summary.createdAt)}${summary.model ? ` · ${esc(summary.model)}` : ''}</div>`
          : `<div class="empty">还没有总结。选中聊天后点“总结并开始监听”。</div>`}
        <div class="form-actions" style="margin-top:12px">
          ${selection
            ? `<button class="btn btn-primary btn-sm" data-action="summarize-chat">${summary ? '重新总结并监听' : '总结并开始监听'}</button>`
            : `<span class="form-hint">先在下面选一个聊天。</span>`}
        </div>
      </section>

      <section class="card settings-card full">
        <h2>实时监听 <span class="nav-badge">${watch.enabled ? '运行中' : '已停止'}</span></h2>
        <p class="desc">开启后每 5 秒检查一次当前接入的聊天，把新消息自动放进“最近事件”。只监听选中的聊天，不读其他聊天；图片消息暂时只显示为“图片”。</p>
        <div class="status-line"><span class="status-dot ${watch.enabled ? '' : 'offline'}"></span>${watch.enabled ? `监听中：${esc(watch.chatName || selection?.name || '当前聊天')}` : '实时监听未开启'}</div>
        <div class="form-hint">${watch.lastPollAt ? `上次检查：${formatTime(watch.lastPollAt)}${watch.lastCount ? ` · 抓到 ${watch.lastCount} 条新消息` : ''}` : '启动后这里会显示检查时间。'}${watch.lastError ? ` · 错误：${esc(watch.lastError)}` : ''}</div>
        <div class="form-actions" style="margin-top:12px">
          ${watch.enabled
            ? `<button class="btn btn-ghost btn-sm" data-action="watch-stop">停止监听</button>`
            : `<button class="btn btn-primary btn-sm" data-action="watch-start" ${selection ? '' : 'disabled'}>开启实时监听</button>`}
        </div>
        ${selection ? '' : '<div class="form-hint">先在下面选一个聊天，才能开启实时监听。</div>'}
      </section>

      <section class="card settings-card full">
        <h2>选择要接入的聊天 <span class="nav-badge">${chats.filter((chat) => chat.connected).length}</span></h2>
        <p class="desc">点“从微信数据库刷新列表”，这里会出现聊天列表。点“接入”只会在月痕里做标记，不会改微信备注或群名。然后点“总结并开始监听”：月痕先把旧消息总结成一张卡，再从当前时间往后读新消息，不会把整段历史倒进“最近事件”。</p>
        <div class="form-hint">${bridge.lastScanAt ? `上次扫描：${formatTime(bridge.lastScanAt)}` : '还没有扫描记录。'} 数据库读取按聊天本身取消息，不依赖列表顺序。</div>
        <div class="form-actions" style="margin-top:12px"><button class="btn btn-primary btn-sm" data-action="sync-db">从微信数据库刷新列表</button></div>
        <div class="bridge-steps" style="margin-top:12px">${chatsHtml}</div>
      </section>

      <section class="card settings-card full">
        <h2>代发草稿 <span class="nav-badge">${(bridge.drafts || 0) + (bridge.approved || 0)}</span></h2>
        <p class="desc">先写草稿，再点“确认发送”。只有“已确认”的消息才会进入桥程序的发送队列。支付、验证码、银行类内容不要走这里。</p>
        <form id="bridge-draft-form">
          <div class="form-row">
            <div class="field"><label>联系人 / 群</label><input class="input" name="contact" placeholder="文件传输助手" required></div>
            <div class="field"><label>类型</label><select class="select" name="contactType"><option value="private">私聊</option><option value="group">群聊</option><option value="wecom">企业微信</option><option value="official">服务号</option></select></div>
          </div>
          <div class="field"><label>内容</label><textarea class="textarea" name="content" rows="3" placeholder="先发给文件传输助手测试……" required></textarea></div>
          <div class="form-actions"><button class="btn btn-primary" type="submit">保存草稿</button></div>
        </form>
        <div class="bridge-steps" style="margin-top:18px">${outboxHtml}</div>
      </section>

      <section class="card settings-card full">
        <h2>接口约定</h2>
        <p class="desc">桥程序把微信新消息 POST 到 inbox；网页把确认过的草稿放进 outbox；桥程序发送后 ack。</p>
        <div class="bridge-steps">
          <div class="bridge-step"><div class="bridge-step-num">1</div><div class="bridge-step-body"><strong>POST /api/bridge/inbox</strong><br>Header: <code>x-bridge-token</code>；body: contact, contactType, content, msgId, timestamp。</div></div>
          <div class="bridge-step"><div class="bridge-step-num">2</div><div class="bridge-step-body"><strong>GET /api/bridge/outbox</strong><br>Header: <code>x-bridge-token</code>；只返回 status=approved 的代发消息。</div></div>
          <div class="bridge-step"><div class="bridge-step-num">3</div><div class="bridge-step-body"><strong>POST /api/bridge/ack</strong><br>body: id, ok, error；桥程序回报发送结果。</div></div>
        </div>
      </section>

      <section class="card settings-card full">
        <h2>最近事件</h2>
        <p class="desc">还没有桥程序接入时，这里会是空的。</p>
        ${bridge.inbox?.length
          ? bridge.inbox.slice(0, 8).map((event) => `<div class="bridge-event"><div class="bridge-event-top"><b>${esc(event.contact || '未知联系人')}</b><span>${esc(contactTypeLabel(event.contactType))} · ${formatTime(event.receivedAt)}</span></div><div class="bridge-event-content">${esc(event.content)}</div></div>`).join('')
          : `<div class="empty">暂无事件。</div>`}
      </section>
    </div>`;
}

function bindBridge() {
  startBridgePolling();
  const form = document.getElementById('bridge-draft-form');
  if (!form) return;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const fd = new FormData(form);
    const contact = String(fd.get('contact') || '').trim();
    const content = String(fd.get('content') || '').trim();
    if (!contact || !content) { toast('联系人和内容都要填', 'error'); return; }
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await api('/api/bridge/draft', {
        method: 'POST',
        body: JSON.stringify({ contact, content, contactType: String(fd.get('contactType') || 'private') }),
      });
      form.reset();
      await refreshBridge();
      toast('草稿已保存；确认后才会发送');
    } catch (error) {
      toast(error.message, 'error');
      button.disabled = false;
    }
  });
}

async function refreshBridge() {
  const y = window.scrollY;
  const requests = [api('/api/bridge/status')];
  if (state.view === 'presence') requests.push(api('/api/presence').catch(() => null));
  const [bridge, presence] = await Promise.all(requests);
  state.bridge = bridge;
  if (presence) state.presence = presence;
  if (state.bridge?.token) state.settings.bridgeToken = state.bridge.token;
  if (state.view === 'chat' && document.querySelector('.chat-panel')) {
    // 只更新右侧“替你留意”和接入状态，不重建聊天区，
    // 否则每 5 秒轮询都会触发 bindChat 的 scrollChat，正在读的消息会被拽到底部。
    await syncProactiveMessages().catch(() => {});
    const radarEl = document.querySelector('.side-radar');
    if (radarEl) radarEl.outerHTML = radarCardHtml();
    const accessEl = document.getElementById('presence-access');
    if (accessEl) accessEl.textContent = presenceShort();
    syncResumeBanner();
    // 侧栏内容变高变矮时也不要把整页滚动位置带跑。
    window.scrollTo({ top: y, behavior: 'instant' });
  } else {
    renderView();
    window.scrollTo({ top: y, behavior: 'instant' });
  }
}

function stopBridgePolling() {
  if (bridgePollTimer) {
    clearInterval(bridgePollTimer);
    bridgePollTimer = null;
  }
}

function startBridgePolling() {
  stopBridgePolling();
  bridgePollTimer = setInterval(async () => {
    if (!['chat', 'presence'].includes(state.view)) return;
    const bridge = state.bridge || {};
    if (!bridge.full?.enabled && !bridge.watch?.enabled && !bridge.radar?.enabled && !['presence', 'chat'].includes(state.view)) return;
    const active = document.activeElement;
    if (active && active.closest && active.closest('#chat-form, #bridge-draft-form, #settings-form')) return;
    const input = document.getElementById('chat-input');
    if (state.view === 'chat' && input && input.value.trim()) return;
    try {
      await refreshBridge();
    } catch {
      // Keep the page usable; the next poll can recover.
    }
  }, 5000);
}

// ---------- Settings ----------

function locBridgeReady() {
  return !!(window.NormaApp && typeof window.NormaApp.getLocationTier === 'function');
}

function currentLocTier() {
  try {
    const v = Number(window.NormaApp.getLocationTier());
    return [60, 30, 15, 0].includes(v) ? v : 30;
  } catch {
    return 30;
  }
}

function renderSettings() {
  const settings = state.settings || {};
  return `
    <div class="section-head">
      <div><span class="eyebrow">SYSTEM / SETTINGS</span><h1>设置</h1><p>模型、桥接 token、数据出口。</p></div>
    </div>
    <div class="settings-grid">
      <section class="card settings-card full" id="voice-card">
        <h2>语音</h2>
        <p class="desc">用麦克风直接和月痕说话，她也会把回复念出来。语音识别在浏览器里完成，声音不会被浏览器上传。<span class="field-note" id="voice-current">当前音色：${esc(browserVoiceLabel())}</span></p>
        <div class="status-line"><span class="status-dot ${voiceSupported() && sttSupported() ? '' : 'offline'}"></span><span id="voice-support">${esc(voiceSupportLine())}</span></div>
        <div class="switch-list">
          <label class="switch-row"><span><strong>启用语音</strong><em>关掉后她不再出声，也不再听</em></span><input type="checkbox" data-flag="on"></label>
          <label class="switch-row"><span><strong>自动念出回复</strong><em>每次回复完成后自动读一遍</em></span><input type="checkbox" data-flag="autoSpeak"></label>
          <label class="switch-row"><span><strong>免提对话</strong><em>她说完自动接着听，可以一直聊下去</em></span><input type="checkbox" data-flag="handsFree"></label>
          <label class="switch-row"><span><strong>提示音</strong><em>开始说话、开始听话时轻轻响一下</em></span><input type="checkbox" data-flag="chime"></label>
        </div>
        <div class="field">
          <label for="v-voice">音色 <span class="field-note" id="v-count"></span></label>
          <select class="input" id="v-voice"></select>
        </div>
        <div class="form-row">
          <div class="field"><label for="v-rate">语速 <span class="range-value" id="v-rate-label"></span></label><input type="range" id="v-rate" min="0.6" max="1.4" step="0.02"></div>
          <div class="field"><label for="v-pitch">音高 <span class="range-value" id="v-pitch-label"></span></label><input type="range" id="v-pitch" min="0.5" max="1.4" step="0.02"></div>
        </div>
        <div class="preset-row">
          ${Object.entries(VOICE_PRESETS).map(([key, preset]) => `<button class="preset-chip" data-action="voice-preset" data-preset="${esc(key)}">${esc(preset.label)}</button>`).join('')}
        </div>
        <div class="form-actions">
          <button class="btn btn-primary" type="button" data-action="voice-preview">${icon('speaker', 14)} 试听这句</button>
          <button class="btn btn-ghost" type="button" data-action="voice-stop">${icon('stop', 14)} 停下</button>
          <button class="btn btn-ghost" type="button" data-action="voice-reset">恢复默认</button>
        </div>
        <p class="form-hint">月痕的底色是冷静、偏低、语速略慢。先套预设，再用两个滑杆微调；换音色后会自动念一句让你听。</p>
      </section>

      <section class="card settings-card" id="loc-card">
        <h2>定位</h2>
        <p class="desc">后台按这个频率把位置报给云端，用来判断天气和你在哪。${locBridgeReady() ? '' : '<span class="field-note">需要在月痕 App 里设置</span>'}</p>
        <div class="preset-row">
          ${[[60, '省电 · 60 分钟'], [30, '标准 · 30 分钟'], [15, '高频 · 15 分钟'], [0, '关闭']].map(([m, label]) => `<button class="preset-chip ${currentLocTier() === m ? 'active' : ''}" data-action="loc-tier" data-min="${m}" ${locBridgeReady() ? '' : 'disabled'}>${label}</button>`).join('')}
        </div>
        <p class="form-hint">默认「标准」：30 分钟一次，移动超过 300 米会补报一次。省电更省电但更新慢；关闭后只在你打开 App 时用一次。</p>
      </section>

      <section class="card settings-card">
        <h2>DeepSeek</h2>
        <p class="desc">填入 API Key 后，月痕才会真正理解你。Key 只保存在本机 config.json；消息会发送给 DeepSeek 用于生成回复。</p>
        <div class="status-line"><span class="status-dot ${settings.hasKey ? '' : 'offline'}"></span>${settings.hasKey ? '已配置，在线可用' : '未配置，当前为离线模式'}</div>
        <form id="settings-form">
          <div class="field"><label>API Key</label><input class="input" type="password" name="deepseekApiKey" placeholder="${settings.hasKey ? '已配置，留空不修改' : 'sk-...'}" autocomplete="off"></div>
          <div class="field"><label>模型</label><input class="input" name="model" value="${esc(settings.model || 'deepseek-chat')}" placeholder="deepseek-chat"></div>
          <div class="field"><label>Base URL</label><input class="input" name="baseUrl" value="${esc(settings.baseUrl || 'https://api.deepseek.com')}" placeholder="https://api.deepseek.com"></div>
          <div class="form-row">
            <div class="field"><label>缓存命中输入 · 空闲</label><input class="input" type="number" min="0" step="0.01" name="priceCacheHitOffPeakPerM" value="${Number(settings.priceCacheHitOffPeakPerM || 0)}" placeholder="0.02"></div>
            <div class="field"><label>缓存命中输入 · 高峰</label><input class="input" type="number" min="0" step="0.01" name="priceCacheHitPeakPerM" value="${Number(settings.priceCacheHitPeakPerM || 0)}" placeholder="0.04"></div>
          </div>
          <div class="form-row">
            <div class="field"><label>缓存未命中输入 · 空闲</label><input class="input" type="number" min="0" step="0.01" name="priceCacheMissOffPeakPerM" value="${Number(settings.priceCacheMissOffPeakPerM || 0)}" placeholder="1"></div>
            <div class="field"><label>缓存未命中输入 · 高峰</label><input class="input" type="number" min="0" step="0.01" name="priceCacheMissPeakPerM" value="${Number(settings.priceCacheMissPeakPerM || 0)}" placeholder="2"></div>
          </div>
          <div class="form-row">
            <div class="field"><label>输出 · 空闲</label><input class="input" type="number" min="0" step="0.01" name="priceOutputOffPeakPerM" value="${Number(settings.priceOutputOffPeakPerM || 0)}" placeholder="4"></div>
            <div class="field"><label>输出 · 高峰</label><input class="input" type="number" min="0" step="0.01" name="priceOutputPeakPerM" value="${Number(settings.priceOutputPeakPerM || 0)}" placeholder="8"></div>
          </div>
          <p class="form-hint">单位：元 / 百万 token。高峰为工作日 09:00-12:00、14:00-18:00（北京时间，法定节假日除外）；其余时间、周末及法定节假日全天按空闲价。按 DeepSeek 账单填写。</p>
          <div class="form-actions"><button class="btn btn-primary" type="submit">保存设置</button><button class="btn btn-ghost" type="button" data-action="clear-key">清除 Key</button></div>
        </form>
      </section>

      <section class="card settings-card full" id="usage-card">
        <h2>Token 用量</h2>
        <p class="desc">这里统计的是接入 DeepSeek 模型消耗的 token 和估算费用，不是理财或日常消费。</p>
        <div class="form-actions"><button class="btn btn-ghost btn-sm" id="refresh-usage">刷新用量</button></div>
      </section>
      ${usagePanelsHtml()}

      <section class="card settings-card">
        <h2>本机与隐私</h2>
        <p class="desc">这是一个本地网页。档案、聊天、任务都存在这台电脑的 data/ 目录。</p>
        <div class="system-line"><span>DATA</span><strong>LOCAL / data</strong></div>
        <div class="system-line"><span>MODEL</span><strong>${esc(settings.model || 'deepseek-chat')}</strong></div>
        <div class="system-line"><span>USAGE</span><strong>${tokenText(state.usage?.today?.totalTokens)} tokens · ${moneyText(state.usage?.today?.cost)}（今天）</strong></div>
        <div class="system-line"><span>VERSION</span><strong>v0.1.0</strong></div>
        <div class="divider"></div>
        <p class="desc" style="margin-bottom:0">朋友私聊不会展示给其他用户。多人版还在后面；当前是单用户 owner 模式。</p>
      </section>

      <section class="card settings-card full">
        <h2>人格问卷</h2>
        <p class="desc">决定月痕怎么跟你说话：称呼、语气、幽默、主动程度、边界。随时可以重做。</p>
        <div class="system-line"><span>MBTI</span><strong>${esc(state.personality?.answers?.mbti || '未填')}</strong></div>
        <div class="system-line"><span>CARD</span><strong>${state.personality?.card ? `已生成 · ${esc(state.personality.cardSource || '')}` : '还没填'}</strong></div>
        <div class="form-actions"><button class="btn btn-ghost" data-action="ob-open">${state.personality?.card ? '重做问卷' : '填写问卷'}</button></div>
      </section>

      <section class="card settings-card full">
        <h2>数据出口</h2>
        <p class="desc">导出全部档案、任务、资料、记忆、聊天和简报，得到一个 JSON 文件。</p>
        <div class="form-actions"><button class="btn btn-ghost" data-action="export-data">${icon('download', 14)} 导出数据</button><button class="btn btn-danger" data-action="logout">${icon('logout', 14)} 退出登录</button></div>
      </section>
    </div>`;
}

function bindSettings() {
  bindUsage();
  bindVoiceSettings();
  const form = document.getElementById('settings-form');
  if (!form) return;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const fd = new FormData(form);
    const priceFields = [
      'priceCacheHitOffPeakPerM',
      'priceCacheHitPeakPerM',
      'priceCacheMissOffPeakPerM',
      'priceCacheMissPeakPerM',
      'priceOutputOffPeakPerM',
      'priceOutputPeakPerM',
    ];
    const payload = {
      model: String(fd.get('model') || '').trim(),
      baseUrl: String(fd.get('baseUrl') || '').trim(),
    };
    for (const field of priceFields) payload[field] = Number(fd.get(field) || 0);
    const key = String(fd.get('deepseekApiKey') || '').trim();
    if (key) payload.deepseekApiKey = key;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const response = await api('/api/settings', { method: 'PUT', body: JSON.stringify(payload) });
      state.settings.hasKey = response.hasKey;
      state.settings.model = response.model;
      state.settings.baseUrl = response.baseUrl;
      for (const field of priceFields) state.settings[field] = response[field];
      state.config.hasKey = response.hasKey;
      state.usage = await api('/api/usage');
      toast(response.hasKey ? '设置已保存，DeepSeek 已连接' : '设置已保存');
      renderView();
    } catch (error) {
      toast(error.message, 'error');
      button.disabled = false;
    }
  });
}

// ---------- Actions ----------

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('已复制');
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.appendChild(area);
    area.select();
    try { document.execCommand('copy'); toast('已复制'); } catch { toast('复制失败，请手动选择', 'error'); }
    area.remove();
  }
}

async function exportData() {
  const response = await fetch('/api/export', { credentials: 'same-origin' });
  if (!response.ok) throw new Error('导出失败');
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `norma-export-${todayKey()}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('已导出');
}

async function logout() {
  try { await api('/api/logout', { method: 'POST' }); } catch { /* ignore */ }
  state.user = null;
  state.tasks = [];
  state.notes = [];
  state.memories = [];
  state.messages = [];
  state.brief = null;
  state.chatBusy = false;
  history.replaceState(null, '', location.pathname);
  if (authTree) authTree.setBloom(0);
  renderAuth('login');
}

document.addEventListener('click', async (event) => {
  const el = event.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;

  if (action === 'close-modal') {
    if (el.classList.contains('modal-backdrop') && event.target !== el) return;
    closeModal();
    return;
  }
  if (action === 'nav') {
    navigate(el.dataset.view);
    return;
  }
  if (action === 'ob-open') {
    startOnboarding(true);
    return;
  }
  if (action === 'ob-skip') {
    try {
      localStorage.setItem(onboardingSkipKey(), '1');
    } catch {}
    state.onboarding = null;
    state.view = 'dashboard';
    location.hash = '#/dashboard';
    renderApp();
    return;
  }
  if (action === 'ob-next') {
    collectOnboarding();
    state.onboarding.step = Math.min(4, state.onboarding.step + 1);
    renderOnboarding();
    return;
  }
  if (action === 'ob-prev') {
    collectOnboarding();
    state.onboarding.step = Math.max(1, state.onboarding.step - 1);
    renderOnboarding();
    return;
  }
  if (action === 'ob-mbti-test') {
    collectOnboarding();
    state.onboarding.testMode = !state.onboarding.testMode;
    renderOnboarding();
    return;
  }
  if (action === 'ob-mbti-calc') {
    collectOnboarding();
    const counts = { E: 0, I: 0, S: 0, N: 0, T: 0, F: 0, J: 0, P: 0 };
    MBTI_QUESTIONS.forEach((q, i) => {
      const picked = document.querySelector(`input[name="mbtiq-${i}"]:checked`);
      if (picked && counts[picked.value] !== undefined) counts[picked.value] += 1;
    });
    const pick = (x, y, fallback) => (counts[x] > counts[y] ? x : counts[y] > counts[x] ? y : fallback);
    const mbti = pick('E', 'I', 'I') + pick('S', 'N', 'N') + pick('T', 'F', 'F') + pick('J', 'P', 'P');
    state.onboarding.answers.mbti = mbti;
    state.onboarding.answers.mbtiSource = 'test';
    state.onboarding.testMode = false;
    toast(`简测结果：${mbti}（只作参考）`);
    renderOnboarding();
    return;
  }
  if (action === 'ob-generate' || action === 'ob-regenerate') {
    collectOnboarding();
    el.disabled = true;
    try {
      const res = await api('/api/personality/preview', { method: 'POST', body: JSON.stringify({ answers: state.onboarding.answers }) });
      state.onboarding.card = res.card || '';
      state.onboarding.step = 4;
      renderOnboarding();
      toast(res.source === 'ai' ? '适配卡已生成' : '已按规则生成适配卡');
    } catch (error) {
      toast(error.message, 'error');
      el.disabled = false;
    }
    return;
  }
  if (action === 'ob-save') {
    await saveOnboarding();
    return;
  }
  if (action === 'weather-locate') {
    if (state.locating) return;
    if (!navigator.geolocation) {
      toast('当前浏览器不支持定位');
      return;
    }
    if (!window.isSecureContext) {
      toast('手机定位需要 HTTPS；请用 Tailscale 的 HTTPS 地址打开');
      return;
    }
    state.locating = true;
    renderView();
    const finishLocate = () => {
      state.locating = false;
      renderView();
    };
    navigator.geolocation.getCurrentPosition(async (pos) => {
      try {
        const res = await api('/api/location', {
          method: 'POST',
          body: JSON.stringify({
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            timestamp: new Date().toISOString(),
          }),
        });
        state.presence = res.presence || await api('/api/presence');
        toast(`天气地点已更新：${res.location?.label || '手机位置'}`);
      } catch (error) {
        toast(error.message || '位置更新失败');
      } finally {
        finishLocate();
      }
    }, (error) => {
      finishLocate();
      toast(error.code === 1 ? '定位权限被拒绝' : `定位失败：${error.message || '未知原因'}`);
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
    return;
  }
  if (action === 'loc-tier') {
    const minutes = Number(el.dataset.min);
    if (!locBridgeReady() || typeof window.NormaApp.setLocationTier !== 'function') {
      toast('定位频率要在月痕 App 里设置');
      return;
    }
    try {
      window.NormaApp.setLocationTier(minutes);
      toast(minutes > 0 ? `定位频率已改为 ${minutes} 分钟一次` : '后台定位已关闭');
      renderView();
    } catch (error) {
      toast('设置失败，请重试', 'error');
    }
    return;
  }
  if (action === 'presence-board-open') {
    if (state.boardOpening) return;
    state.boardOpening = true;
    renderView();
    try {
      await api('/api/presence/board/open', { method: 'POST', body: '{}' });
      toast('已通知你的电脑打开采集浏览器，请稍等');
      const startedAt = Date.now();
      const tickOpen = async () => {
        try {
          state.presence = await api('/api/presence');
          if (state.view === 'presence') renderView();
          const board = (state.presence?.adapters || []).find((a) => a.key === 'board');
          if (board?.browser?.running) {
            state.boardOpening = false;
            if (state.view === 'presence') renderView();
            toast('采集浏览器已就绪');
            return;
          }
        } catch {}
        if (Date.now() - startedAt > 90000) {
          state.boardOpening = false;
          if (state.view === 'presence') renderView();
          toast('浏览器还没打开，请确认电脑在线，或双击 board-login.cmd', 'warn');
          return;
        }
        setTimeout(tickOpen, 3000);
      };
      setTimeout(tickOpen, 3000);
    } catch (error) {
      state.boardOpening = false;
      renderView();
      toast(error?.message || '通知失败', 'warn');
    }
    return;
  }

  if (action === 'presence-board-collect') {
    if (state.boardCollecting) return;
    state.boardCollecting = true;
    renderView();
    try {
      await api('/api/presence/board/collect', { method: 'POST', body: '{}' });
      toast('已通知你的电脑采集公文通，电脑上线后执行');
      if (boardCollectTimer) clearTimeout(boardCollectTimer);
      const startedAt = Date.now();
      const tick = async () => {
        try {
          state.presence = await api('/api/presence');
          if (state.view === 'presence') renderView();
          const board = (state.presence?.adapters || []).find((a) => a.key === 'board');
          if (board?.status === 'connected') {
            state.boardCollecting = false;
            if (state.view === 'presence') renderView();
            toast('公文通已经更新');
            return;
          }
        } catch {
          // 下一次再试
        }
        if (Date.now() - startedAt > 180000) {
          state.boardCollecting = false;
          if (state.view === 'presence') renderView();
          toast('采集还没完成，可以过一会儿点“重新检查”', 'error');
          return;
        }
        boardCollectTimer = setTimeout(tick, 5000);
      };
      boardCollectTimer = setTimeout(tick, 5000);
    } catch (error) {
      state.boardCollecting = false;
      renderView();
      toast(error.message, 'error');
    }
    return;
  }
  if (action === 'presence-refresh') {
    el.disabled = true;
    const old = el.textContent;
    el.textContent = '检查中……';
    try {
      state.presence = await api('/api/presence/refresh', { method: 'POST', body: '{}' });
      toast('接入状态已更新');
      renderView();
    } catch (error) {
      toast(error.message, 'error');
      el.disabled = false;
      el.textContent = old;
    }
    return;
  }
  if (action === 'presence-ack') {
    try {
      state.presence = await api('/api/presence/resume/ack', { method: 'POST', body: '{}' });
      renderView();
      toast('好，这段先记下了');
    } catch (error) {
      toast(error.message, 'error');
    }
    return;
  }
  if (action === 'mobile-menu') {
    document.getElementById('sidebar')?.classList.toggle('open');
    return;
  }
  if (action === 'toggle-mic') {
    toggleMic();
    return;
  }
  if (action === 'toggle-voice') {
    setVoiceFlag('on', !state.voice.on);
    toast(state.voice.on ? '语音已开启' : '语音已关闭');
    renderView();
    return;
  }
  if (action === 'stop-voice' || action === 'voice-stop') {
    stopListening();
    stopSpeaking();
    return;
  }
  if (action === 'speak-msg') {
    const msg = state.messages.find((m) => m.id === el.dataset.id);
    if (!msg) return;
    if (voice.speaking && voice.speakingId === msg.id) {
      stopSpeaking();
      return;
    }
    speak(msg.content, { force: true, messageId: msg.id });
    return;
  }
  if (action === 'voice-engine') {
    const engine = el.dataset.engine === 'browser' ? 'browser' : 'clone';
    state.voice.engine = engine;
    saveVoicePrefs();
    if (engine === 'clone') {
      refreshTtsStatus();
      if (voice.clone.available && !voice.clone.ready && !voice.clone.loading) warmTts();
      toast(voice.clone.ready ? '改用月痕的本地音色' : '改用月痕的本地音色，正在准备中');
    } else {
      stopSpeaking();
      toast('改用浏览器自带的声音');
    }
    renderView();
    return;
  }
  if (action === 'tts-warm') {
    warmTts();
    setTimeout(() => updateVoiceUi(), 800);
    return;
  }
  if (action === 'voice-preview') {
    speak('我是月痕。你的事，我都在听。', { force: true });
    return;
  }
  if (action === 'voice-preset') {
    applyVoicePreset(el.dataset.preset);
    speak('按这个音色说话，合适吗？', { force: true });
    return;
  }
  if (action === 'voice-reset') {
    Object.assign(state.voice, VOICE_DEFAULTS);
    saveVoicePrefs();
    renderView();
    toast('语音设置已恢复到默认');
    return;
  }
  if (action === 'logout') {
    await logout();
    return;
  }
  if (action === 'switch-setup') {
    renderAuth('setup');
    return;
  }
  if (action === 'switch-login') {
    renderAuth('login');
    return;
  }
  if (action === 'switch-register') {
    renderAuth('register');
    return;
  }
  if (action === 'generate-brief') {
    const button = el;
    button.disabled = true;
    button.textContent = '生成中……';
    try {
      const response = await api('/api/brief', { method: 'POST', body: JSON.stringify({ force: false }) });
      state.brief = response.brief;
      await refreshUsage();
      toast('今日简报已生成');
      renderView();
    } catch (error) {
      toast(error.message, 'error');
      button.disabled = false;
      button.textContent = '重试';
    }
    return;
  }
  if (action === 'new-task') { openTaskModal(); return; }
  if (action === 'footprint-add') { openFootprintModal(); return; }
  if (action === 'footprint-cancel') {
    el.disabled = true;
    try {
      await api('/api/footprint', { method: 'POST', body: JSON.stringify({ action: 'cancel', id: el.dataset.id }) });
      state.footprint = await api('/api/footprint');
      renderView();
      toast('这条计划先划掉了');
    } catch (error) {
      toast(error.message, 'error');
      el.disabled = false;
    }
    return;
  }
  if (action === 'edit-task') {
    const task = state.tasks.find((t) => t.id === el.dataset.id);
    if (task) openTaskModal(task);
    return;
  }
  if (action === 'toggle-task') {
    const task = state.tasks.find((t) => t.id === el.dataset.id);
    if (!task) return;
    try {
      const response = await api(`/api/tasks/${encodeURIComponent(task.id)}`, { method: 'PATCH', body: JSON.stringify({ done: !task.done }) });
      state.tasks = state.tasks.map((t) => (t.id === task.id ? response.task : t));
      renderView();
      toast(response.task.done ? '已完成。记一笔。' : '已放回未完成。');
    } catch (error) { toast(error.message, 'error'); }
    return;
  }
  if (action === 'delete-task') {
    const task = state.tasks.find((t) => t.id === el.dataset.id);
    if (!task) return;
    if (!confirm(`删除任务「${task.title}」？`)) return;
    try {
      await api(`/api/tasks/${encodeURIComponent(task.id)}`, { method: 'DELETE' });
      state.tasks = state.tasks.filter((t) => t.id !== task.id);
      renderView();
      toast('任务已删除');
    } catch (error) { toast(error.message, 'error'); }
    return;
  }
  if (action === 'new-note') { openNoteModal(); return; }
  if (action === 'edit-note') {
    const note = state.notes.find((n) => n.id === el.dataset.id);
    if (note) openNoteModal(note);
    return;
  }
  if (action === 'delete-note') {
    const note = state.notes.find((n) => n.id === el.dataset.id);
    if (!note) return;
    if (!confirm(`删除资料「${note.title}」？`)) return;
    try {
      await api(`/api/notes/${encodeURIComponent(note.id)}`, { method: 'DELETE' });
      state.notes = state.notes.filter((n) => n.id !== note.id);
      renderView();
      toast('资料已删除');
    } catch (error) { toast(error.message, 'error'); }
    return;
  }
  if (action === 'pin-memory') {
    const memory = state.memories.find((m) => m.id === el.dataset.id);
    if (!memory) return;
    const nextPinned = el.dataset.pinned === '1';
    el.disabled = true;
    try {
      const response = await api(`/api/memory/${encodeURIComponent(memory.id)}`, {
        method: 'PUT',
        body: JSON.stringify({ pinned: nextPinned }),
      });
      state.memories = state.memories.map((item) => item.id === memory.id ? response.memory : item);
      renderView();
      toast(nextPinned ? '已标为重要；她每轮都会带着' : '已取消重要，之后按话题取用');
    } catch (error) {
      toast(error.message, 'error');
      el.disabled = false;
    }
    return;
  }
  if (action === 'delete-memory') {
    const memory = state.memories.find((m) => m.id === el.dataset.id);
    if (!memory) return;
    if (!confirm('删除这条记忆？她之后不会再在对话里使用它。')) return;
    try {
      await api(`/api/memory/${encodeURIComponent(memory.id)}`, { method: 'DELETE' });
      state.memories = state.memories.filter((m) => m.id !== memory.id);
      renderView();
      toast('已删除。她不会问为什么。');
    } catch (error) { toast(error.message, 'error'); }
    return;
  }
  if (action === 'prompt') {
    if (state.view !== 'chat') {
      state.view = 'chat';
      location.hash = '#/chat';
    }
    sendChat(el.dataset.text || '');
    return;
  }
  if (action === 'copy-token') {
    await copyText(state.settings?.bridgeToken || '');
    return;
  }
  if (action === 'watch-start' || action === 'watch-stop') {
    el.disabled = true;
    try {
      await api('/api/bridge/watch', {
        method: 'POST',
        body: JSON.stringify({ enabled: action === 'watch-start' }),
      });
      await refreshBridge();
      toast(action === 'watch-start' ? '实时监听已开启' : '实时监听已停止');
    } catch (error) {
      toast(error.message, 'error');
      el.disabled = false;
    }
    return;
  }
  if (action === 'radar-start' || action === 'radar-stop') {
    el.disabled = true;
    try {
      await api('/api/bridge/radar', {
        method: 'POST',
        body: JSON.stringify({ enabled: action === 'radar-start' }),
      });
      await refreshBridge();
      toast(action === 'radar-start' ? '开始筛选有用消息；闲聊不会打扰你' : '已暂停有用消息筛选');
    } catch (error) {
      toast(error.message, 'error');
      el.disabled = false;
    }
    return;
  }
  if (action === 'radar-scan') {
    el.disabled = true;
    toast('正在检查新消息，可能需要十几秒……');
    try {
      await api('/api/bridge/radar/scan', { method: 'POST' });
      await refreshBridge();
      toast('检查完成');
    } catch (error) {
      toast(error.message, 'error');
      el.disabled = false;
    }
    return;
  }
  if (action === 'radar-ack') {
    el.disabled = true;
    try {
      await api('/api/bridge/radar/ack', { method: 'POST', body: JSON.stringify({ id: el.dataset.id }) });
      await refreshBridge();
      toast('已标记处理');
    } catch (error) {
      toast(error.message, 'error');
      el.disabled = false;
    }
    return;
  }
  if (action === 'radar-ignore') {
    const chatUsername = el.dataset.chat || '';
    if (!chatUsername) return;
    if (!confirm('以后这个聊天的新消息不再提醒？')) return;
    el.disabled = true;
    try {
      await api('/api/bridge/radar/ignore', { method: 'POST', body: JSON.stringify({ chatUsername }) });
      await refreshBridge();
      toast('这个聊天已静音');
    } catch (error) {
      toast(error.message, 'error');
      el.disabled = false;
    }
    return;
  }
  if (action === 'copy-radar') {
    const item = (state.bridge?.radar?.items || []).find((entry) => entry.id === el.dataset.id);
    if (!item) return;
    const text = item.suggestedReply || item.action || item.text || '';
    if (!text) { toast('这条没有可复制的建议', 'error'); return; }
    await copyText(text);
    toast('已复制，去微信里发吧');
    return;
  }
  if (action === 'sync-db') {
    el.disabled = true;
    try {
      const result = await api('/api/bridge/db/sync', { method: 'POST' });
      await refreshBridge();
      toast(`已从数据库刷新 ${result.chats?.length || 0} 个聊天`);
    } catch (error) {
      toast(error.message, 'error');
      el.disabled = false;
    }
    return;
  }
  if (action === 'summarize-chat') {
    el.disabled = true;
    toast('正在总结这个群，可能需要十几秒……');
    try {
      const result = await api('/api/bridge/summarize', {
        method: 'POST',
        body: JSON.stringify({ startWatch: true }),
      });
      await refreshBridge();
      toast(`总结完成（${result.summary?.messageCount || 0} 条背景），已开始监听之后的新消息`);
    } catch (error) {
      toast(error.message, 'error');
      el.disabled = false;
    }
    return;
  }
  if (action === 'read-db') {
    el.disabled = true;
    try {
      const result = await api('/api/bridge/db/read', { method: 'POST' });
      await refreshBridge();
      toast(`已读入 ${result.count} 条（来自微信数据库）`);
    } catch (error) {
      toast(error.message, 'error');
      el.disabled = false;
    }
    return;
  }
  if (action === 'select-chat') {
    el.disabled = true;
    try {
      await api('/api/bridge/select', { method: 'POST', body: JSON.stringify({ chatId: el.dataset.id }) });
      await refreshBridge();
      toast('已接入。现在点“总结并开始监听”。');
    } catch (error) {
      toast(error.message, 'error');
      el.disabled = false;
    }
    return;
  }
  if (action === 'clear-chat') {
    el.disabled = true;
    try {
      await api('/api/bridge/select', { method: 'POST', body: JSON.stringify({ clear: true }) });
      await refreshBridge();
      toast('已停止读取当前聊天。');
    } catch (error) {
      toast(error.message, 'error');
      el.disabled = false;
    }
    return;
  }
  if (action === 'approve-draft') {
    if (!confirm('确认让微信桥发送这条消息？')) return;
    el.disabled = true;
    try {
      await api('/api/bridge/approve', { method: 'POST', body: JSON.stringify({ id: el.dataset.id }) });
      await refreshBridge();
      toast('已确认，等待桥程序发送');
    } catch (error) {
      toast(error.message, 'error');
      el.disabled = false;
    }
    return;
  }
  if (action === 'discard-draft') {
    if (!confirm('丢弃这条草稿？')) return;
    el.disabled = true;
    try {
      await api('/api/bridge/discard', { method: 'POST', body: JSON.stringify({ id: el.dataset.id }) });
      await refreshBridge();
      toast('草稿已丢弃');
    } catch (error) {
      toast(error.message, 'error');
      el.disabled = false;
    }
    return;
  }
  if (action === 'rotate-bridge') {
    if (!confirm('生成新 token 后，旧桥程序会失效。继续？')) return;
    try {
      const response = await api('/api/settings/rotate-bridge', { method: 'POST' });
      state.settings.bridgeToken = response.bridgeToken;
      renderView();
      toast('已生成新 token');
    } catch (error) { toast(error.message, 'error'); }
    return;
  }
  if (action === 'clear-key') {
    if (!confirm('清除 DeepSeek Key？之后会退回离线模式。')) return;
    try {
      const response = await api('/api/settings', { method: 'PUT', body: JSON.stringify({ clearKey: true }) });
      state.settings.hasKey = response.hasKey;
      state.config.hasKey = response.hasKey;
      renderView();
      toast('Key 已清除');
    } catch (error) { toast(error.message, 'error'); }
    return;
  }
  if (action === 'export-data') {
    try { await exportData(); } catch (error) { toast(error.message, 'error'); }
    return;
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeModal();
});

window.addEventListener('hashchange', () => {
  if (!state.user) return;
  const view = location.hash.replace(/^#\//, '') || 'dashboard';
  state.view = VALID_VIEWS.includes(view) ? view : 'dashboard';
  setActiveNav();
  renderView();
});

async function boot() {
  try {
    const snapshot = await api('/api/state');
    state.config = snapshot.config || {};
    if (!snapshot.initialized) {
      renderAuth('setup');
    } else if (!snapshot.user) {
      renderAuth('login');
    } else {
      state.user = snapshot.user;
      await loadAll();
      if (state.personality?.needsOnboarding && !onboardingSkipped()) {
        startOnboarding(false);
      } else {
        renderApp();
      }
      // 打开网页就把月痕的音色准备好（没选克隆音色、或者已经就绪时什么都不做）
      if (cloneEngineOn()) {
        const status = await refreshTtsStatus();
        if (status.available && !status.ready && !status.loading) warmTts({ silent: true });
      }
    }
  } catch (error) {
    renderAuth('login', error.message);
  } finally {
    state.booted = true;
    bootEl.classList.add('hidden');
    appEl.classList.remove('hidden');
  }
}

boot();
