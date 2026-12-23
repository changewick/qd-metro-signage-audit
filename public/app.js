/**
 * app.js - 青岛地铁贴附式标识图册 · 智能审核、规程准则库与甲乙协同平台 (v3.0)
 */

const LOCAL_STORAGE_KEY = 'qd_metro_signage_v3_state';
const ROLE_STORAGE_KEY = 'qd_metro_signage_v3_actor';

const DIM_META = [
  { key: 'color', label: '🎨 颜色不对', desc: '混色/倒挂/色偏', color: 'bg-rose-50 text-rose-600 border-rose-200', bar: '#EF4444' },
  { key: 'radius', label: '⭕ 圆角R不对', desc: '超限/错档/漏标', color: 'bg-amber-50 text-amber-700 border-amber-200', bar: '#F59E0B' },
  { key: 'border', label: '⬜ 白边B不对', desc: '非标值/错档/漏标', color: 'bg-sky-50 text-sky-700 border-sky-200', bar: '#0EA5E9' },
  { key: 'font', label: '🔤 字体字高不对', desc: '字体后缀/<4mm禁线', color: 'bg-indigo-50 text-indigo-700 border-indigo-200', bar: '#6366F1' },
  { key: 'dim', label: '📐 尺寸网格不对', desc: '标尺冲突/模板错抄', color: 'bg-teal-50 text-teal-700 border-teal-200', bar: '#14B8A6' },
  { key: 'content', label: '🧩 图文分类文案', desc: '错贴/错放/错别字/缺项', color: 'bg-purple-50 text-purple-700 border-purple-200', bar: '#8B5CF6' }
];

// 9项核心冲突甲方一键拍板预设方案
const CONFLICT_DECISION_OPTIONS = [
  {
    id: 'S-01', title: 'S-01 位置标志主色 PANTONE 288 CP 四色值冲突', catId: 'location',
    desc: '图册P16写 #002D72，图册P100-120与规程表A.7写 #143B77，规程5.2.4.2写 #1E3B73',
    choices: [
      { label: '拍板采用规程5.2.4.2 (#1E3B73)', hex: '#1E3B73' },
      { label: '拍板采用附录表A.7 (#143B77)', hex: '#143B77' },
      { label: '拍板采用潘通直转 (#002D72)', hex: '#002D72' }
    ]
  },
  {
    id: 'S-02', title: 'S-02 安检标志主色 PANTONE 288 CP 统一口径', catId: 'security',
    desc: '图册P19写小写 #002d72，P166与规程写 #1E3B73',
    choices: [
      { label: '与位置标志统一为 #1E3B73', hex: '#1E3B73' },
      { label: '统一为 #002D72 (大写)', hex: '#002D72' }
    ]
  },
  {
    id: 'S-03', title: 'S-03 无障碍标志专属粉 PANTONE 2046 色值冲突（涉及15页）', catId: 'accessible',
    desc: '规程正文5.2.6.2写 #CF578A，表A.9与图册第4.5章全章15页均写 #D6618B',
    choices: [
      { label: '按规程正文统改为 #CF578A', hex: '#CF578A' },
      { label: '认可现有图集15页 #D6618B 为准', hex: '#D6618B' }
    ]
  },
  {
    id: 'S-04', title: 'S-04 综合信息标志主副色层级倒挂（P17及4.4全章）', catId: 'info',
    desc: '图册将15度灰标为主色、墨绿#225240标为副色，违反5.3.3主色主导原则',
    choices: [
      { label: '拍板墨绿 #225240 为主色、15度灰为底色', hex: '#225240' }
    ]
  },
  {
    id: 'S-05', title: 'S-05 大型贴（短边600~1000mm）白边 B 分级值冲突',
    desc: '规程6.2.1.2条文写分级值 4/10/20/40mm，但规程表2与图册表写大型贴 B=30mm',
    choices: [
      { label: '按规程表2拍板：大型贴 B=30mm', largeB: 30 },
      { label: '按6.2.1.2条文拍板：大型贴 B=20mm', largeB: 20 }
    ]
  },
  {
    id: 'FONT-GBK', title: '全册112页中文字体后缀「方正兰亭准黑_GBK vs 方正兰亭准黑简体」裁定',
    desc: '台账检出112款样板均写“方正兰亭准黑_GBK”，规程6.3.1.1写“方正兰亭准黑简体”',
    choices: [
      { label: '严格按规程统改文字表述为“方正兰亭准黑简体”', allowGbk: false },
      { label: '认可 _GBK 为同一授权字库（纳入白名单免改）', allowGbk: true }
    ]
  }
];

// 全局运行时状态
let state = {
  version: '3.0.0',
  revision: 1,
  updatedAt: '',
  coreItems: [],
  ledgerItems: [],
  rulesKb: { engineRules: {}, clauses: [], appendixTables: [], signCatalog: [], revisionHistory: [] },
  partyAFeedbacks: [],
  inspectionRuns: []
};
let baselinePages = [];
let hasLiveBackend = false;
let localBackupDirHandle = null;

// UI 状态
let actor = { role: '甲方', name: '' };
let currentView = 'overview';
let inspectDataset = 'core'; // 'core' | 'ledger' | 'byPage'
let cardVisualStyle = 'real'; // 'real' | 'svg'
let inspectMode = 'cards'; // 'cards' | 'table'
let activeDimTag = 'ALL';
let selectedIds = new Set();

let currentDrawerRef = null; // { dataset: 'core'|'ledger', id: string, activePage: number }
let drawerVisualTab = 'real'; // 'real' | 'svg'
let rulesSubTab = 'engine';
let cmpState = { baseRows: null, baseName: '工作台当前基准', revRows: null, revName: '', results: [], filter: 'ALL' };
let lastValResult = null;

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function showToast(msg, type = 'info') {
  const box = document.getElementById('toast-container');
  const el = document.createElement('div');
  const cls = type === 'error' ? 'bg-rose-600' : type === 'warn' ? 'bg-amber-500' : type === 'success' ? 'bg-emerald-600' : 'bg-slate-800';
  el.className = `${cls} text-white px-4 py-2.5 rounded-xl shadow-lg text-xs font-medium transition-opacity duration-300 pointer-events-auto`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, 3000);
}

// =========================================================================
// 1. 初始化加载、实时后端 SSE 同步、URL 压缩协同包与本机文件夹自动落盘备份
// =========================================================================
async function initApp() {
  loadActorPrefs();

  // Load baseline pages fingerprint for rule re-evaluation
  try {
    const bpRes = await fetch('data/baseline_pages.json');
    if (bpRes.ok) baselinePages = await bpRes.json();
  } catch (_) {}

  // Try connecting to Node/Cloud Run backend first
  let loadedFromServer = false;
  try {
    const res = await fetch('/api/state', { cache: 'no-store' });
    if (res.ok) {
      const srv = await res.json();
      if (srv && Array.isArray(srv.coreItems) && srv.coreItems.length) {
        state = srv;
        hasLiveBackend = true;
        loadedFromServer = true;
        setupBackendSSE();
      }
    }
  } catch (_) {
    hasLiveBackend = false;
  }

  // Fallback for static hosting (e.g. GitHub Pages): load static JSON + localStorage cache
  if (!loadedFromServer) {
    const cached = readLocalCache();
    if (cached && Array.isArray(cached.coreItems) && cached.coreItems.length) {
      state = cached;
    } else {
      const [cRes, lRes, rRes] = await Promise.all([
        fetch('data/core_items.json'),
        fetch('data/ledger_items.json'),
        fetch('data/rules_kb.json')
      ]);
      state.coreItems = await cRes.json();
      state.ledgerItems = await lRes.json();
      state.rulesKb = await rRes.json();
      state.partyAFeedbacks = [
        {
          id: 'FB-001',
          author: '标准化室（系统引导）',
          role: '甲方',
          type: '标准冲突拍板',
          targetId: 'S-01',
          pageRef: 'P16 / P100-120',
          content: '请设计方优先核对 9 项标准内部色值与白边冲突；甲方可在【甲乙协同】页一键拍板定稿，系统将自动更新规程准则库。',
          partyBStatus: '处理中',
          partyBReply: '收到！待甲方拍板确认后立即全册统改并导入新版 PDF 自动复检核销。',
          createdAt: new Date().toISOString()
        }
      ];
      state.inspectionRuns = [
        {
          id: 'RUN-BASE-1126',
          versionName: 'v1.0 · 1126送审图册初始基准核验',
          fileName: '青岛地铁贴附式服务标志图册1126_compressed.pdf',
          inspectedAt: new Date().toISOString(),
          actor: '系统基准引擎',
          summary: {
            pagesScanned: 171,
            templatesChecked: 112,
            coreOpen: state.coreItems.length,
            ledgerOpen: state.ledgerItems.length,
            newlyResolved: 0,
            allClear: false
          }
        }
      ];
      saveLocalCache();
    }
  }

  // Check if URL has #sync=... collaboration delta from WeChat/client share link!
  await checkAndApplyUrlSyncDelta();

  updateSyncBadgeUI();
  populateValidatorCategories();
  refreshAllViews();
}

function setupBackendSSE() {
  try {
    const es = new EventSource('/api/events');
    es.onmessage = async (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.revision && msg.revision > (state.revision || 0)) {
          const res = await fetch('/api/state', { cache: 'no-store' });
          if (res.ok) {
            state = await res.json();
            saveLocalCache();
            refreshAllViews();
            showToast(`已实时同步最新协同更新 ${msg.meta?.actor ? '(' + msg.meta.actor + ')' : ''}`, 'info');
          }
        }
      } catch (_) {}
    };
  } catch (_) {}
}

function readLocalCache() {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) { return null; }
}

function saveLocalCache() {
  try {
    // Strip transient large dataURLs if needed to avoid 5MB localStorage quota overflow
    const slim = {
      ...state,
      coreItems: state.coreItems.map(it => ({ ...it, newIconDataUrl: undefined })),
      ledgerItems: state.ledgerItems.map(it => ({ ...it, newIconDataUrl: undefined }))
    };
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(slim));
  } catch (err) {
    console.warn('localStorage cache skipped:', err.message);
  }
}

async function persistAndSync(reason = 'update') {
  state.updatedAt = new Date().toISOString();
  state.revision = (state.revision || 1) + 1;
  saveLocalCache();

  const timeStr = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const badge = document.getElementById('autosave-badge');
  if (badge) badge.textContent = `已自动保存 ${timeStr}`;
  const lastBk = document.getElementById('last-backup-time');
  if (lastBk) lastBk.textContent = `最近自动备份：${timeStr}`;

  // 1. Push to live Node/Cloud backend if connected
  if (hasLiveBackend) {
    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason,
          actor: getActorDisplay(),
          coreItems: state.coreItems,
          ledgerItems: state.ledgerItems,
          rulesKb: state.rulesKb,
          partyAFeedbacks: state.partyAFeedbacks,
          inspectionRuns: state.inspectionRuns
        })
      });
      if (res.ok) {
        const d = await res.json();
        state.revision = d.revision;
      }
    } catch (_) {}
  }

  // 2. Write directly to bound local computer folder if user bound one (Requirement 9!)
  if (localBackupDirHandle) {
    await writeToBoundLocalFolder(reason);
  }

  updateTopCounters();
  checkGlobalAllResolvedBanner();
}

async function bindLocalBackupFolder() {
  if (!window.showDirectoryPicker) {
    showToast('当前浏览器不支持直接挂载文件夹，已为您触发全量备份文件下载', 'warn');
    quickDownloadFullBackup();
    return;
  }
  try {
    localBackupDirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
    const dirName = localBackupDirHandle.name;
    document.getElementById('local-folder-badge').textContent = `🟢 本机自动备份中：${dirName}/`;
    document.getElementById('local-folder-badge').className = 'cursor-pointer text-[11px] text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-300 font-semibold';
    const dEl = document.getElementById('local-dir-name');
    if (dEl) dEl.textContent = `已连接本机文件夹「${dirName}」（每次修改自动实时写入硬盘）`;
    await writeToBoundLocalFolder('initial_bind');
    showToast(`已成功绑定本机文件夹「${dirName}」，后续所有变更将自动备份到该目录！`, 'success');
  } catch (err) {
    if (err.name !== 'AbortError') showToast('绑定文件夹失败：' + err.message, 'error');
  }
}

async function writeToBoundLocalFolder(reason = 'auto') {
  if (!localBackupDirHandle) return;
  try {
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), reason, state }, null, 2);
    const latestHandle = await localBackupDirHandle.getFileHandle('青岛地铁标识审核后端实时备份_latest.json', { create: true });
    const w1 = await latestHandle.createWritable();
    await w1.write(payload);
    await w1.close();

    const dateTag = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const snapHandle = await localBackupDirHandle.getFileHandle(`备份快照_${dateTag}.json`, { create: true });
    const w2 = await snapHandle.createWritable();
    await w2.write(payload);
    await w2.close();
  } catch (err) {
    console.warn('Auto folder write error:', err.message);
  }
}

function quickDownloadFullBackup() {
  const today = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const payload = JSON.stringify({ backupVersion: '3.0', exportedAt: new Date().toISOString(), state }, null, 2);
  downloadBlob(payload, `青岛地铁标识审核全量后端数据备份_${today}.json`, 'application/json');
  showToast('已将全量后端数据库（含沟通记录、准则库、295台账与复检历史）备份到本机！', 'success');
}

function importFullBackupJSON(e) {
  const f = e.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = async (ev) => {
    try {
      const parsed = JSON.parse(ev.target.result);
      const st = parsed.state || parsed;
      if (Array.isArray(st.coreItems) && st.coreItems.length) {
        state = { ...state, ...st };
        await persistAndSync('restore_backup');
        populateValidatorCategories();
        refreshAllViews();
        showToast(`成功恢复备份数据（核心 ${state.coreItems.length} 条 + 台账 ${state.ledgerItems.length} 条）`, 'success');
      } else {
        showToast('备份文件格式不正确', 'error');
      }
    } catch (err) {
      showToast('备份文件解析失败', 'error');
    }
  };
  r.readAsText(f);
  e.target.value = '';
}

async function loadServerBackupList() {
  const box = document.getElementById('server-backups-box');
  box.classList.remove('hidden');
  if (!hasLiveBackend) {
    box.innerHTML = `<div class="text-xs text-slate-500">当前为纯静态在线访问模式，请直接使用上方「绑定电脑本地备份文件夹」或「立即下载全量后端数据备份」。在本地运行 <code>npm start</code> 时此处会自动列出服务器硬盘 <code>./backups/</code> 快照。</div>`;
    return;
  }
  try {
    const res = await fetch('/api/backups');
    const data = await res.json();
    box.innerHTML = `
      <div class="flex items-center justify-between mb-3">
        <h4 class="font-bold text-slate-800 text-xs">服务器本机硬盘备份目录：<code>${esc(data.backupDir)}</code>（共 ${data.files.length} 份快照）</h4>
        <button onclick="fetch('/api/backups/create',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tag:'manual'})}).then(()=>loadServerBackupList())" class="px-2.5 py-1 rounded bg-[#1677FF] text-white text-xs">+ 立即新建硬盘快照</button>
      </div>
      <div class="space-y-1.5 max-h-[220px] overflow-y-auto text-xs">
        ${data.files.map(f => `
          <div class="flex items-center justify-between py-1.5 px-3 rounded-lg bg-slate-50 border border-slate-100">
            <span class="font-mono text-slate-700">${esc(f.name)}</span>
            <div class="flex items-center gap-3">
              <span class="text-slate-400">${(f.sizeBytes / 1024).toFixed(1)} KB</span>
              <a href="/api/backups/download/${encodeURIComponent(f.name)}" class="text-[#1677FF] hover:underline font-semibold">下载</a>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  } catch (err) {
    box.innerHTML = `<div class="text-xs text-rose-600">读取服务端备份列表失败</div>`;
  }
}

// =========================================================================
// 2. 角色免口令切换与跨电脑微信协同链接 (#sync=GzipDelta)
// =========================================================================
function loadActorPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(ROLE_STORAGE_KEY) || '{}');
    if (saved.role) actor.role = saved.role;
    if (saved.name) actor.name = saved.name;
  } catch (_) {}
  document.getElementById('actor-name-input').value = actor.name || '';
  updateRoleUI();
}

function setRole(r) {
  actor.role = r;
  localStorage.setItem(ROLE_STORAGE_KEY, JSON.stringify(actor));
  updateRoleUI();
  showToast(`已切换为「${r}视角」${actor.name ? '（' + actor.name + '）' : ''}`);
}

function saveActorName() {
  actor.name = document.getElementById('actor-name-input').value.trim();
  localStorage.setItem(ROLE_STORAGE_KEY, JSON.stringify(actor));
  updateRoleUI();
}

function getActorDisplay() {
  return `${actor.role}${actor.name ? '·' + actor.name : ''}`;
}

function updateRoleUI() {
  const btnA = document.getElementById('role-btn-a');
  const btnB = document.getElementById('role-btn-b');
  if (actor.role === '甲方') {
    btnA.className = 'px-2.5 py-1 rounded-lg font-bold bg-amber-500 text-white shadow-sm transition';
    btnB.className = 'px-2.5 py-1 rounded-lg font-medium text-slate-600 hover:text-slate-900 transition';
  } else {
    btnB.className = 'px-2.5 py-1 rounded-lg font-bold bg-[#1677FF] text-white shadow-sm transition';
    btnA.className = 'px-2.5 py-1 rounded-lg font-medium text-slate-600 hover:text-slate-900 transition';
  }
  const hint = document.getElementById('dr-chat-role-hint');
  if (hint) hint.textContent = `当前发言身份：${getActorDisplay()}`;
  const fba = document.getElementById('fb-author');
  if (fba && !fba.value && actor.name) fba.value = actor.name;
  const mfba = document.getElementById('m-fb-author');
  if (mfba && !mfba.value && actor.name) mfba.value = actor.name;
}

function updateSyncBadgeUI() {
  const dot = document.getElementById('sync-status-dot');
  const lbl = document.getElementById('sync-status-label');
  if (hasLiveBackend) {
    dot.className = 'w-2 h-2 rounded-full bg-emerald-500';
    lbl.textContent = '实时云同步 & 分享链接';
  } else {
    dot.className = 'w-2 h-2 rounded-full bg-blue-500';
    lbl.textContent = '生成客户协同链接';
  }
}

function buildCompactDelta() {
  const itemChanges = [];
  const collect = (arr, ds) => {
    arr.forEach(it => {
      if ((it.comments && it.comments.length) || it.clientNote || it.partyADecision || it.status === '已解决' || it.status === '特例放行' || it.status === '已改待复检') {
        itemChanges.push({
          ds, id: it.id, st: it.status, nt: it.clientNote,
          ad: it.partyADecision, cm: it.comments
        });
      }
    });
  };
  collect(state.coreItems, 'c');
  collect(state.ledgerItems, 'l');
  return {
    v: 3,
    t: Date.now(),
    fb: state.partyAFeedbacks,
    er: state.rulesKb?.engineRules,
    ic: itemChanges
  };
}

async function encodeGzipBase64Url(obj) {
  const str = JSON.stringify(obj);
  if (typeof CompressionStream !== 'undefined') {
    const stream = new Blob([str]).stream().pipeThrough(new CompressionStream('gzip'));
    const buf = await new Response(stream).arrayBuffer();
    const bytes = new Uint8Array(buf);
    let bin = '';
    bytes.forEach(b => bin += String.fromCharCode(b));
    return 'gz_' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  return 'raw_' + encodeURIComponent(str);
}

async function decodeGzipBase64Url(token) {
  if (token.startsWith('gz_') && typeof DecompressionStream !== 'undefined') {
    let b64 = token.slice(3).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const txt = await new Response(stream).text();
    return JSON.parse(txt);
  }
  if (token.startsWith('raw_')) return JSON.parse(decodeURIComponent(token.slice(4)));
  return null;
}

async function openShareSyncModal() {
  document.getElementById('share-sync-modal').classList.remove('hidden');
  const banner = document.getElementById('share-mode-banner');
  banner.innerHTML = hasLiveBackend
    ? `🟢 <strong>当前已连接实时同步后端</strong>：所有打开此网址的甲乙双方成员均可实时自动看到彼此的意见、留言与准则修改。您也可以复制下方快照链接发给离线客户。`
    : `🌐 <strong>线上免费免服务器协同模式</strong>：下方链接已自动将当前全部<strong>甲方意见、对话留言、冲突拍板与准则修订</strong>压缩编码进网址中，直接发微信给客户或乙方打开即自动同步合并！`;
  const token = await encodeGzipBase64Url(buildCompactDelta());
  const baseUrl = window.location.href.split('#')[0];
  document.getElementById('share-sync-url').value = `${baseUrl}#sync=${token}`;
}

function copyShareSyncUrl() {
  const inp = document.getElementById('share-sync-url');
  inp.select();
  navigator.clipboard.writeText(inp.value);
  showToast('已复制专属协同链接！可直接粘贴发微信给客户或团队成员', 'success');
}

async function checkAndApplyUrlSyncDelta() {
  const hash = window.location.hash || '';
  if (!hash.startsWith('#sync=')) return;
  try {
    const delta = await decodeGzipBase64Url(hash.slice(6));
    if (delta && delta.v === 3) {
      mergeDeltaIntoState(delta);
      history.replaceState(null, '', window.location.pathname + window.location.search);
      await persistAndSync('merge_url_sync');
      showToast('已成功从协同链接合并对方发来的最新意见与审核记录！', 'success');
    }
  } catch (err) {
    console.warn('Sync link decode failed:', err);
  }
}

function mergeDeltaIntoState(delta) {
  if (Array.isArray(delta.fb)) {
    const map = new Map(state.partyAFeedbacks.map(f => [f.id, f]));
    delta.fb.forEach(f => map.set(f.id, f));
    state.partyAFeedbacks = Array.from(map.values());
  }
  if (delta.er && state.rulesKb) {
    state.rulesKb.engineRules = delta.er;
  }
  if (Array.isArray(delta.ic)) {
    const cMap = new Map(state.coreItems.map(i => [i.id, i]));
    const lMap = new Map(state.ledgerItems.map(i => [i.id, i]));
    delta.ic.forEach(ch => {
      const target = ch.ds === 'c' ? cMap.get(ch.id) : lMap.get(ch.id);
      if (target) {
        if (ch.st) target.status = ch.st;
        if (ch.nt) target.clientNote = ch.nt;
        if (ch.ad) target.partyADecision = ch.ad;
        if (Array.isArray(ch.cm) && ch.cm.length) {
          const existingKeys = new Set((target.comments || []).map(c => `${c.time}_${c.author}_${c.text}`));
          target.comments = target.comments || [];
          ch.cm.forEach(c => {
            const k = `${c.time}_${c.author}_${c.text}`;
            if (!existingKeys.has(k)) target.comments.push(c);
          });
        }
      }
    });
  }
}

function exportCollabPacket() {
  const pkt = buildCompactDelta();
  downloadBlob(JSON.stringify(pkt, null, 2), `青岛地铁甲乙意见协同包_${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
  showToast('已导出轻量意见协同包 (.json)', 'success');
}

function importCollabPacket(e) {
  const f = e.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = async (ev) => {
    try {
      const delta = JSON.parse(ev.target.result);
      if (delta.state) {
        state = delta.state;
      } else {
        mergeDeltaIntoState(delta);
      }
      await persistAndSync('import_collab_packet');
      refreshAllViews();
      document.getElementById('share-sync-modal').classList.add('hidden');
      showToast('已成功合并对方发来的全部意见与修改记录！', 'success');
    } catch (_) {
      showToast('协同包解析失败', 'error');
    }
  };
  r.readAsText(f);
  e.target.value = '';
}

// =========================================================================
// 3. 视图切换与全局状态刷新
// =========================================================================
function switchView(view) {
  currentView = view;
  document.querySelectorAll('.view-section').forEach(s => s.classList.add('hidden'));
  document.getElementById(`view-${view}`).classList.remove('hidden');
  document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
  document.getElementById(`nav-${view}`)?.classList.add('active');
  refreshCurrentView();
}

function refreshAllViews() {
  updateTopCounters();
  checkGlobalAllResolvedBanner();
  renderOverview();
  renderInspect();
  if (currentView === 'rules') renderRulesView();
  if (currentView === 'recheck') renderRecheckHistory();
  if (currentView === 'collab') renderCollabView();
  if (currentView === 'validator') runValidator();
  if (currentView === 'export') renderExportSummary();
}

function refreshCurrentView() {
  updateTopCounters();
  checkGlobalAllResolvedBanner();
  if (currentView === 'overview') renderOverview();
  else if (currentView === 'inspect') renderInspect();
  else if (currentView === 'rules') renderRulesView();
  else if (currentView === 'recheck') renderRecheckHistory();
  else if (currentView === 'collab') renderCollabView();
  else if (currentView === 'validator') runValidator();
  else if (currentView === 'export') renderExportSummary();
}

function updateTopCounters() {
  const openFb = (state.partyAFeedbacks || []).filter(f => f.partyBStatus !== '已闭环').length;
  const fbBadge = document.getElementById('top-fb-count');
  if (fbBadge) fbBadge.textContent = state.partyAFeedbacks.length;
  const navBadge = document.getElementById('nav-collab-badge');
  if (navBadge) {
    navBadge.textContent = openFb;
    navBadge.classList.toggle('hidden', openFb === 0);
  }
  const cCore = document.getElementById('cnt-ds-core');
  if (cCore) cCore.textContent = state.coreItems.length;
  const cLed = document.getElementById('cnt-ds-ledger');
  if (cLed) cLed.textContent = state.ledgerItems.length;
}

function isItemResolvedOrExempt(it) {
  return it.status === '已解决' || it.status === '特例放行' || it.status === '误报跳过';
}

function checkGlobalAllResolvedBanner() {
  const coreRemaining = state.coreItems.filter(i => !isItemResolvedOrExempt(i)).length;
  const banner = document.getElementById('all-resolved-banner');
  if (banner) {
    banner.classList.toggle('hidden', !(state.coreItems.length > 0 && coreRemaining === 0));
  }
}

function sevBadge(sev, grade) {
  const g = grade ? `/${grade}级` : '';
  if (sev === 'P0') return `<span class="px-1.5 py-0.5 rounded bg-rose-50 text-rose-600 border border-rose-200 font-bold text-[10px]">P0必改${g}</span>`;
  if (sev === 'P1') return `<span class="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-semibold text-[10px]">P1核对${g}</span>`;
  if (sev === 'P2') return `<span class="px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 border border-blue-200 font-semibold text-[10px]">P2待定${g}</span>`;
  return `<span class="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 font-bold text-[10px]">标准冲突</span>`;
}

function statusClass(st) {
  if (st === '已解决') return 'bg-emerald-600 text-white border-emerald-600';
  if (st === '已改待复检') return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  if (st === '确认要改') return 'bg-rose-50 text-rose-700 border-rose-200';
  if (st === '特例放行') return 'bg-teal-50 text-teal-700 border-teal-200';
  if (st === '误报跳过') return 'bg-slate-100 text-slate-500 border-slate-200';
  if (st === '待标准归口确认') return 'bg-purple-50 text-purple-700 border-purple-200';
  return 'bg-amber-50 text-amber-700 border-amber-200';
}

// =========================================================================
// 4. 视图 1：审核总览 (Overview)
// =========================================================================
function renderOverview() {
  const coreTotal = state.coreItems.length;
  const coreResolved = state.coreItems.filter(i => i.status === '已解决').length;
  const coreOpen = state.coreItems.filter(i => !isItemResolvedOrExempt(i)).length;
  const ledgerTotal = state.ledgerItems.length;
  const ledgerResolved = state.ledgerItems.filter(i => i.status === '已解决').length;
  const conflictsOpen = state.coreItems.filter(i => i.severity === '冲突' && !isItemResolvedOrExempt(i)).length;
  const chatCnt = state.coreItems.reduce((s, i) => s + (i.comments?.length || 0), 0) +
                  state.ledgerItems.reduce((s, i) => s + (i.comments?.length || 0), 0) +
                  state.partyAFeedbacks.length;

  const kpis = [
    { label: '核心精审总问题', val: coreTotal, sub: `当前待解决 ${coreOpen} 项`, c: 'text-slate-900', act: "setInspectDataset('core');switchView('inspect')" },
    { label: '全量逐页校对台账', val: ledgerTotal, sub: `覆盖112款标志 (已解决 ${ledgerResolved})`, c: 'text-[#1677FF]', act: "setInspectDataset('ledger');switchView('inspect')" },
    { label: '✅ 复检已解决核销', val: coreResolved + ledgerResolved, sub: `核心已消 ${coreResolved} / 台账已消 ${ledgerResolved}`, c: 'text-emerald-600', act: "jumpToInspect({status:'已解决'})" },
    { label: '标准冲突待拍板', val: conflictsOpen, sub: '点击进入甲方一键拍板', c: 'text-purple-600', act: "switchView('collab')" },
    { label: '甲乙协同意见&留言', val: chatCnt, sub: `甲方意见单 ${state.partyAFeedbacks.length} 条`, c: 'text-amber-600', act: "switchView('collab')" },
    { label: '规程准则库收录', val: state.rulesKb.clauses?.length || 156, sub: '点击直接查阅或在线更改准则', c: 'text-indigo-600', act: "switchView('rules')" }
  ];

  document.getElementById('ov-kpi-grid').innerHTML = kpis.map((k, idx) => `
    <div onclick="${k.act}" class="${idx > 0 ? 'md:pl-4' : ''} pt-2 md:pt-0 cursor-pointer group">
      <div class="text-xs text-slate-400 group-hover:text-[#1677FF]">${k.label}</div>
      <div class="text-2xl font-bold ${k.c} mt-1">${k.val}</div>
      <div class="text-[11px] text-slate-400 mt-1">${k.sub}</div>
    </div>
  `).join('');

  document.getElementById('ov-dim-cards').innerHTML = DIM_META.map(d => {
    const coreCnt = state.coreItems.filter(i => i.tags?.includes(d.key) && i.status !== '已解决').length;
    const ledCnt = state.ledgerItems.filter(i => i.tags?.includes(d.key) && i.status !== '已解决').length;
    return `
      <div onclick="jumpToInspect({tag:'${d.key}'})" class="bg-white rounded-2xl p-3.5 shadow-sm border border-slate-100 hover:border-[#1677FF] hover:shadow-md cursor-pointer transition">
        <div class="flex items-center justify-between mb-1.5">
          <span class="text-xs font-bold text-slate-800">${d.label}</span>
          <span class="px-2 py-0.5 rounded-full text-xs font-bold border ${d.color}">${coreCnt}</span>
        </div>
        <div class="text-[11px] text-slate-400 flex justify-between">
          <span>${d.desc}</span>
          <span>台账 ${ledCnt}条</span>
        </div>
      </div>
    `;
  }).join('');

  // 171-page Heatmap Matrix combining core + ledger status
  const pageMap = {};
  const register = (it) => {
    const p = it.albumPage;
    if (!p) return;
    if (!pageMap[p]) pageMap[p] = [];
    pageMap[p].push(it);
  };
  state.coreItems.forEach(register);
  state.ledgerItems.forEach(register);

  let cells = '';
  for (let p = 1; p <= 171; p++) {
    const arr = pageMap[p];
    if (!arr || !arr.length) {
      cells += `<div onmouseenter="previewMatrixPage(${p})" onclick="jumpToInspect({search:'P${p}'})" class="h-6 rounded bg-slate-100/80 hover:bg-blue-50 text-[10px] text-slate-400 flex items-center justify-center cursor-pointer">${p}</div>`;
    } else {
      const unresolved = arr.filter(x => !isItemResolvedOrExempt(x));
      let cls = 'bg-emerald-500 text-white hover:bg-emerald-600';
      if (unresolved.length > 0) {
        const hasP0 = unresolved.some(x => x.severity === 'P0' || x.ledgerGrade === 'A');
        const hasConf = unresolved.some(x => x.severity === '冲突');
        cls = hasP0 ? 'bg-rose-500 text-white hover:bg-rose-600' : hasConf ? 'bg-purple-500 text-white hover:bg-purple-600' : 'bg-amber-400 text-slate-900 hover:bg-amber-500';
      }
      cells += `<button onmouseenter="previewMatrixPage(${p})" onclick="jumpToInspect({search:'P${p}'})" class="h-6 rounded ${cls} text-[10px] font-bold flex items-center justify-center transition shadow-sm">${p}</button>`;
    }
  }
  document.getElementById('ov-page-matrix').innerHTML = cells;

  // Dim bars
  const maxDim = Math.max(...DIM_META.map(d => state.coreItems.filter(i => i.tags?.includes(d.key)).length), 1);
  document.getElementById('ov-dim-bars').innerHTML = DIM_META.map(d => {
    const cnt = state.coreItems.filter(i => i.tags?.includes(d.key)).length;
    const resCnt = state.coreItems.filter(i => i.tags?.includes(d.key) && i.status === '已解决').length;
    const pct = Math.round((cnt / maxDim) * 100);
    return `
      <div onclick="jumpToInspect({tag:'${d.key}'})" class="cursor-pointer group">
        <div class="flex justify-between text-xs mb-1">
          <span class="text-slate-700 group-hover:text-[#1677FF] font-medium">${d.label}</span>
          <span class="font-bold text-slate-800">${cnt} 项 <span class="text-emerald-600 font-normal">(已解 ${resCnt})</span></span>
        </div>
        <div class="h-2 bg-slate-100 rounded-full overflow-hidden">
          <div class="h-full rounded-full transition-all" style="width:${pct}%;background:${d.bar}"></div>
        </div>
      </div>
    `;
  }).join('');

  // Recent Collab & Inspection Feed
  const feedItems = [];
  (state.partyAFeedbacks || []).slice().reverse().slice(0, 4).forEach(fb => {
    feedItems.push(`<div class="p-2.5 rounded-xl bg-amber-50/60 border border-amber-200/70"><strong>[甲方意见 · ${esc(fb.author)}]</strong> ${esc(fb.content.slice(0, 56))} <span class="text-[#1677FF]">(${esc(fb.partyBStatus)})</span></div>`);
  });
  (state.inspectionRuns || []).slice().reverse().slice(0, 3).forEach(run => {
    feedItems.push(`<div class="p-2.5 rounded-xl bg-indigo-50/60 border border-indigo-200/70"><strong>[图册检查 · ${esc(run.versionName)}]</strong> 核销解决 ${run.summary?.newlyResolved || 0} 项，剩余核心待改 ${run.summary?.coreOpen ?? '-'} 项</div>`);
  });
  document.getElementById('ov-recent-feed').innerHTML = feedItems.join('') || `<div class="text-slate-400 py-4 text-center">暂无动态</div>`;
}

function previewMatrixPage(p) {
  const coreArr = state.coreItems.filter(i => i.albumPage === p || (i.relatedPages && i.relatedPages.includes(p)));
  const ledArr = state.ledgerItems.filter(i => i.albumPage === p);
  const box = document.getElementById('ov-matrix-preview');
  const summary = [...coreArr, ...ledArr].slice(0, 4).map(x => `<span class="mr-2"><strong>[${esc(x.id)}]</strong> ${esc(x.checkDim || x.signName)} (${esc(x.status)})</span>`).join('');
  box.innerHTML = `
    <img src="assets/icons/p${p}.webp" class="w-16 h-12 object-contain rounded-lg border border-slate-200 bg-white shrink-0" onerror="this.style.display='none'" />
    <div class="flex-1 min-w-0">
      <div class="font-bold text-[#1677FF]">图册第 P${p} 页 · 核心问题 ${coreArr.length} 项 / 逐页台账 ${ledArr.length} 项</div>
      <div class="text-[11px] text-slate-600 truncate mt-0.5">${summary || '该页无检出问题，点击可查看原页'}</div>
    </div>
  `;
}

// =========================================================================
// 5. 视图 2：视觉巡检台 (Real Cropped Complete Sign Icons + Red Error Boxes!)
// =========================================================================
function setInspectDataset(ds) {
  inspectDataset = ds;
  selectedIds.clear();
  ['core', 'ledger', 'byPage'].forEach(k => {
    const btn = document.getElementById(`ds-btn-${k}`);
    if (btn) btn.className = k === ds ? 'px-3 py-1.5 rounded-lg font-bold bg-white text-[#1677FF] shadow-sm transition' : 'px-3 py-1.5 rounded-lg font-medium text-slate-600 hover:text-slate-900 transition';
  });
  renderInspect();
}

function setCardVisualStyle(style) {
  cardVisualStyle = style;
  document.getElementById('vis-real-btn').className = style === 'real' ? 'px-2.5 py-1 rounded-md font-semibold bg-[#1677FF] text-white shadow-sm transition' : 'px-2.5 py-1 rounded-md font-medium text-slate-600 hover:text-slate-900 transition';
  document.getElementById('vis-svg-btn').className = style === 'svg' ? 'px-2.5 py-1 rounded-md font-semibold bg-[#1677FF] text-white shadow-sm transition' : 'px-2.5 py-1 rounded-md font-medium text-slate-600 hover:text-slate-900 transition';
  renderInspect();
}

function setInspectMode(m) {
  inspectMode = m;
  document.getElementById('mode-cards-btn').className = m === 'cards' ? 'px-2.5 py-1 rounded-md font-medium bg-white text-[#1677FF] shadow-sm transition' : 'px-2.5 py-1 rounded-md font-medium text-slate-500 hover:text-slate-800 transition';
  document.getElementById('mode-table-btn').className = m === 'table' ? 'px-2.5 py-1 rounded-md font-medium bg-white text-[#1677FF] shadow-sm transition' : 'px-2.5 py-1 rounded-md font-medium text-slate-500 hover:text-slate-800 transition';
  document.getElementById('ins-cards-container').classList.toggle('hidden', m !== 'cards');
  document.getElementById('ins-table-container').classList.toggle('hidden', m !== 'table');
  renderInspect();
}

function jumpToInspect({ tag = 'ALL', search = '', sev = 'ALL', status = 'ALL', ds = null } = {}) {
  if (ds) inspectDataset = ds;
  activeDimTag = tag;
  document.getElementById('ins-search').value = search;
  document.getElementById('ins-sev').value = sev;
  document.getElementById('ins-status').value = status;
  switchView('inspect');
}

function getActiveDatasetArray() {
  return inspectDataset === 'ledger' ? state.ledgerItems : state.coreItems;
}

function getFilteredInspectItems() {
  const src = getActiveDatasetArray();
  const q = (document.getElementById('ins-search')?.value || '').trim().toLowerCase();
  const sev = document.getElementById('ins-sev')?.value || 'ALL';
  const st = document.getElementById('ins-status')?.value || 'ALL';
  const hasChat = document.getElementById('ins-has-chat')?.checked || false;

  return src.filter(i => {
    if (activeDimTag !== 'ALL' && !(i.tags || []).includes(activeDimTag)) return false;
    if (sev !== 'ALL' && i.severity !== sev) return false;
    if (st === 'UNRESOLVED' && isItemResolvedOrExempt(i)) return false;
    else if (st !== 'ALL' && st !== 'UNRESOLVED' && i.status !== st) return false;
    if (hasChat && !(i.comments && i.comments.length > 0) && !i.clientNote && !i.partyADecision) return false;
    if (q) {
      const pMatch = q.match(/^p(\d+)$/);
      if (pMatch) {
        const targetP = parseInt(pMatch[1], 10);
        return i.albumPage === targetP || (i.relatedPages && i.relatedPages.includes(targetP));
      }
      const hay = `${i.id} p${i.albumPage} ${i.albumPageLabel} ${i.signName} ${i.category} ${i.checkDim || ''} ${i.stdClause} ${i.albumActual} ${i.stdRule} ${i.whyModify} ${i.fixAction}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderRealIconWithRedBoxes(it) {
  const imgSrc = it.newIconDataUrl || it.iconUrl || `assets/icons/p${it.albumPage || 1}.webp`;
  const isResolved = it.status === '已解决';
  const boxesHtml = isResolved
    ? `<div class="absolute top-2 right-2 px-2.5 py-1 rounded-full bg-emerald-600 text-white font-bold text-[11px] shadow">✅ 最新图册复检已解决</div>`
    : (it.iconBboxes || []).map(b => `
        <div class="err-bbox" style="left:${b.x}%;top:${b.y}%;width:${b.w}%;height:${b.h}%;">
          <span class="err-bbox-tag">✕ ${esc(b.label)}</span>
        </div>
      `).join('');

  const badTxt = it.visual?.badText || (it.albumActual || '').slice(0, 22);
  const goodTxt = it.visual?.goodText || (it.stdRule || '').slice(0, 22);
  const actSwatch = it.visual?.actualHex ? `<span class="inline-block w-3 h-3 rounded-sm border border-white/60 shrink-0" style="background:${esc(it.visual.actualHex)}"></span>` : '';
  const stdSwatch = it.visual?.stdHex ? `<span class="inline-block w-3 h-3 rounded-sm border border-white/60 shrink-0" style="background:${esc(it.visual.stdHex)}"></span>` : '';

  return `
    <div class="rounded-xl border ${isResolved ? 'border-emerald-300 bg-emerald-50/20' : 'border-rose-200/90 bg-slate-50/60'} overflow-hidden">
      <div class="relative w-full h-44 bg-white flex items-center justify-center p-2 overflow-hidden">
        <img src="${esc(imgSrc)}" alt="${esc(it.signName)}" loading="lazy" class="max-h-full max-w-full object-contain" />
        ${boxesHtml}
        <span class="absolute bottom-1.5 right-2 px-1.5 py-0.5 rounded bg-slate-900/65 text-white text-[10px]">点击双书原页对照 🔍</span>
      </div>
      <div class="grid grid-cols-2 divide-x divide-slate-200 border-t border-slate-200 text-[11px]">
        <div class="px-2.5 py-1.5 bg-rose-50/70 text-rose-800 flex items-center gap-1.5 truncate" title="图册现状：${esc(it.albumActual)}">
          ${actSwatch}<span class="font-bold shrink-0">✕ 错：</span><span class="truncate">${esc(badTxt)}</span>
        </div>
        <div class="px-2.5 py-1.5 bg-emerald-50/70 text-emerald-800 flex items-center gap-1.5 truncate" title="规程要求：${esc(it.stdRule)}">
          ${stdSwatch}<span class="font-bold shrink-0">✓ 准：</span><span class="truncate">${esc(goodTxt)}</span>
        </div>
      </div>
    </div>
  `;
}

function renderInspect() {
  const baseArr = getActiveDatasetArray();
  const pills = [
    { key: 'ALL', label: '全部问题', cnt: baseArr.length },
    ...DIM_META.map(d => ({ key: d.key, label: d.label, cnt: baseArr.filter(i => (i.tags || []).includes(d.key)).length })),
    { key: 'conflict', label: '⚠️ 标准冲突', cnt: baseArr.filter(i => i.severity === '冲突' || (i.tags || []).includes('conflict')).length }
  ];
  document.getElementById('inspect-pills').innerHTML = pills.map(p => `
    <button onclick="activeDimTag='${p.key}';renderInspect()" class="pill-btn ${activeDimTag === p.key ? 'active' : ''} px-3 py-1.5 rounded-full text-xs font-medium border border-slate-200 bg-white text-slate-600 hover:border-[#1677FF] transition">
      ${p.label} <span class="ml-1 opacity-75">(${p.cnt})</span>
    </button>
  `).join('');

  // Mode 3: By Page Aggregation (112 Sign Templates)
  if (inspectDataset === 'byPage') {
    renderByPageGallery();
    return;
  }

  const list = getFilteredInspectItems();
  document.getElementById('ins-count').textContent = list.length;
  const dsKey = inspectDataset === 'ledger' ? 'ledger' : 'core';

  if (inspectMode === 'cards') {
    const cBox = document.getElementById('ins-cards-container');
    if (!list.length) {
      cBox.innerHTML = `<div class="col-span-full bg-white rounded-2xl p-12 text-center text-slate-400 border border-slate-100">当前筛选条件下无待检条目 🎉</div>`;
    } else {
      cBox.innerHTML = list.map(it => {
        const chatLen = it.comments?.length || 0;
        const lastChat = chatLen ? it.comments[chatLen - 1] : null;
        return `
          <div class="bg-white rounded-2xl p-4 shadow-sm border ${it.status === '已解决' ? 'border-emerald-300 ring-1 ring-emerald-200' : 'border-slate-100'} hover:border-blue-300 hover:shadow-md transition flex flex-col justify-between gap-2.5">
            <div>
              <div class="flex items-start justify-between gap-2 mb-2">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <input type="checkbox" ${selectedIds.has(it.id) ? 'checked' : ''} onchange="toggleSelectInspect('${it.id}', this.checked)" class="rounded border-slate-300" />
                  <span class="font-bold text-slate-900 text-xs">${esc(it.id)}</span>
                  ${sevBadge(it.severity, it.ledgerGrade)}
                  <span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">${esc(it.albumPageLabel)}</span>
                </div>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusClass(it.status)} shrink-0">${esc(it.status)}</span>
              </div>
              <div class="font-bold text-slate-800 text-[13px] mb-2 truncate" title="${esc(it.signName)}">
                ${esc(it.signName)} ${it.checkDim ? `<span class="text-rose-600 font-semibold text-xs">· ${esc(it.checkDim)}</span>` : ''}
              </div>

              <!-- 完整高清标志实图+红框标错 或 SVG剖面 -->
              <div onclick="openDrawer('${it.id}','${dsKey}')" class="cursor-pointer mb-2.5">
                ${cardVisualStyle === 'real' ? renderRealIconWithRedBoxes(it) : renderIssueSVG(it, 'card')}
              </div>

              <div class="text-[11px] text-slate-600 leading-relaxed line-clamp-2" title="${esc(it.whyModify)}">
                <strong class="text-amber-800">错因解析：</strong>${esc(it.whyModify)}
              </div>
              <div class="text-[11px] text-[#1677FF] mt-1 truncate">
                📖 规程依据：${esc(it.stdPageLabel)}（条款 ${esc(it.stdClause)}）
              </div>
              ${lastChat ? `<div class="mt-2 px-2.5 py-1.5 rounded-lg bg-blue-50/70 border border-blue-100 text-[11px] text-slate-700 truncate">💬 <strong>${esc(lastChat.author)}：</strong>${esc(lastChat.text)}</div>` : ''}
            </div>

            <div class="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-1.5">
              <div class="flex items-center gap-1">
                <button onclick="quickDecide('${it.id}','确认要改','${dsKey}')" class="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white text-[11px] font-medium transition">要改</button>
                <button onclick="quickDecide('${it.id}','已解决','${dsKey}')" class="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white text-[11px] font-medium transition">✓已解决</button>
                <button onclick="quickDecide('${it.id}','特例放行','${dsKey}')" class="px-2 py-1 rounded-lg bg-slate-100 hover:bg-teal-600 text-slate-600 hover:text-white text-[11px] font-medium transition">特例</button>
              </div>
              <button onclick="openDrawer('${it.id}','${dsKey}')" class="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-[#1677FF] text-[#1677FF] hover:text-white text-[11px] font-semibold transition">
                双书对照 & 沟通 ${chatLen ? `(${chatLen})` : '→'}
              </button>
            </div>
          </div>
        `;
      }).join('');
    }
  } else {
    document.getElementById('ins-tbody').innerHTML = list.map(it => `
      <tr class="hover:bg-blue-50/30 transition">
        <td class="py-2.5 px-3 text-center"><input type="checkbox" ${selectedIds.has(it.id) ? 'checked' : ''} onchange="toggleSelectInspect('${it.id}', this.checked)" class="rounded border-slate-300" /></td>
        <td class="py-2.5 px-3"><div class="font-bold text-slate-800">${esc(it.id)}</div><div class="mt-1">${sevBadge(it.severity, it.ledgerGrade)}</div></td>
        <td class="py-2.5 px-3">
          <img onclick="openDrawer('${it.id}','${dsKey}')" src="${esc(it.newIconDataUrl || it.iconUrl)}" class="w-20 h-14 object-contain bg-white border border-rose-200 rounded-lg p-1 cursor-pointer" loading="lazy" />
        </td>
        <td class="py-2.5 px-3"><div class="font-bold text-slate-800">${esc(it.signName)}</div><div class="text-[11px] text-rose-600 mt-0.5">${esc(it.albumPageLabel)} ${esc(it.checkDim || '')}</div></td>
        <td class="py-2.5 px-3"><div class="font-medium text-[#1677FF]">${esc(it.stdPageLabel)} (${esc(it.stdClause)})</div><div class="text-[11px] text-emerald-700 mt-0.5">${esc(it.stdRule)}</div></td>
        <td class="py-2.5 px-3 text-slate-600 max-w-[260px]"><div class="text-rose-700 font-medium">${esc(it.albumActual)}</div><div class="text-[11px] text-slate-500 mt-0.5">${esc(it.whyModify)}</div></td>
        <td class="py-2.5 px-3">
          <select onchange="quickDecide('${it.id}', this.value, '${dsKey}')" class="w-full text-[11px] font-semibold rounded-lg px-2 py-1.5 border ${statusClass(it.status)}">
            ${['待复审', '确认要改', '已改待复检', '已解决', '特例放行', '待标准归口确认', '误报跳过'].map(o => `<option value="${o}" ${it.status === o ? 'selected' : ''}>${o}</option>`).join('')}
          </select>
          ${it.comments?.length ? `<div class="text-[10px] text-[#1677FF] mt-1">💬 ${it.comments.length} 条甲乙留言</div>` : ''}
        </td>
        <td class="py-2.5 px-3 text-center"><button onclick="openDrawer('${it.id}','${dsKey}')" class="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-[#1677FF] text-[#1677FF] hover:text-white text-[11px] font-semibold">精审沟通</button></td>
      </tr>
    `).join('') || `<tr><td colspan="8" class="py-10 text-center text-slate-400">无匹配条目</td></tr>`;
  }
  updateBatchBar();
}

function renderByPageGallery() {
  const q = (document.getElementById('ins-search')?.value || '').trim().toLowerCase();
  const catalog = state.rulesKb?.signCatalog || [];
  const filtered = catalog.filter(sc => !q || `p${sc.albumPage} ${sc.signName} ${sc.category}`.toLowerCase().includes(q));
  document.getElementById('ins-count').textContent = filtered.length;
  document.getElementById('ins-cards-container').classList.remove('hidden');
  document.getElementById('ins-table-container').classList.add('hidden');

  document.getElementById('ins-cards-container').innerHTML = filtered.map(sc => {
    const pIssues = [
      ...state.coreItems.filter(i => i.albumPage === sc.albumPage),
      ...state.ledgerItems.filter(i => i.albumPage === sc.albumPage)
    ];
    const openIssues = pIssues.filter(i => !isItemResolvedOrExempt(i));
    const firstId = pIssues[0]?.id;
    const firstDs = state.coreItems.some(i => i.id === firstId) ? 'core' : 'ledger';
    return `
      <div class="bg-white rounded-2xl p-4 shadow-sm border ${openIssues.length === 0 ? 'border-emerald-300' : 'border-slate-200'} flex flex-col justify-between gap-3">
        <div>
          <div class="flex items-center justify-between mb-2">
            <span class="px-2 py-0.5 rounded bg-blue-50 text-[#1677FF] font-bold text-xs">图册 P${sc.albumPage}</span>
            <span class="px-2 py-0.5 rounded-full text-[11px] font-bold ${openIssues.length === 0 ? 'bg-emerald-600 text-white' : 'bg-rose-50 text-rose-600 border border-rose-200'}">
              ${openIssues.length === 0 ? '✅ 本页问题已清零' : `待处理 ${openIssues.length} 项`}
            </span>
          </div>
          <div class="font-bold text-slate-800 text-sm mb-2 truncate">${esc(sc.signName)}</div>
          <div onclick="${firstId ? `openDrawer('${firstId}','${firstDs}')` : `openLightbox('图册 P${sc.albumPage}','assets/album/p${sc.albumPage}.webp')`}" class="relative h-44 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-center p-2 cursor-pointer">
            <img src="${esc(sc.iconUrl)}" class="max-h-full max-w-full object-contain" loading="lazy" />
          </div>
          <div class="mt-2.5 space-y-1 max-h-[96px] overflow-y-auto">
            ${pIssues.map(iss => `
              <div onclick="openDrawer('${iss.id}','${state.coreItems.some(c => c.id === iss.id) ? 'core' : 'ledger'}')" class="cursor-pointer px-2 py-1 rounded bg-slate-50 hover:bg-blue-50 flex items-center justify-between text-[11px]">
                <span class="truncate"><strong>[${esc(iss.id)}]</strong> ${esc(iss.checkDim || iss.albumActual.slice(0, 18))}</span>
                <span class="font-semibold ${iss.status === '已解决' ? 'text-emerald-600' : 'text-rose-600'} shrink-0 ml-1">${esc(iss.status)}</span>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }).join('');
}

async function quickDecide(id, st, ds = 'core') {
  const arr = ds === 'ledger' ? state.ledgerItems : state.coreItems;
  const it = arr.find(x => x.id === id);
  if (!it) return;
  it.status = st;
  await persistAndSync('quick_decide');
  renderInspect();
  renderOverview();
  showToast(`${id} 已更新为「${st}」`, 'success');
}

function toggleSelectInspect(id, checked) {
  if (checked) selectedIds.add(id); else selectedIds.delete(id);
  updateBatchBar();
}
function toggleSelectAllInspect(checked) {
  getFilteredInspectItems().forEach(i => checked ? selectedIds.add(i.id) : selectedIds.delete(i.id));
  renderInspect();
}
function updateBatchBar() {
  const bar = document.getElementById('ins-batch-bar');
  document.getElementById('ins-sel-count').textContent = selectedIds.size;
  bar.classList.toggle('hidden', selectedIds.size === 0);
  bar.classList.toggle('inline-flex', selectedIds.size > 0);
}
async function batchSetStatus(st) {
  const arr = getActiveDatasetArray();
  arr.forEach(i => { if (selectedIds.has(i.id)) i.status = st; });
  const n = selectedIds.size;
  selectedIds.clear();
  document.getElementById('ins-select-all').checked = false;
  await persistAndSync('batch_status');
  renderInspect();
  renderOverview();
  showToast(`已将 ${n} 项批量设为「${st}」`, 'success');
}
function resetInspectFilters() {
  activeDimTag = 'ALL';
  document.getElementById('ins-search').value = '';
  document.getElementById('ins-sev').value = 'ALL';
  document.getElementById('ins-status').value = 'ALL';
  document.getElementById('ins-has-chat').checked = false;
  renderInspect();
}

// =========================================================================
// 6. 右侧双书精审 + 完整标志红框 + 甲乙实时对话抽屉
// =========================================================================
function findItemByRef(ref) {
  if (!ref) return null;
  const arr = ref.dataset === 'ledger' ? state.ledgerItems : state.coreItems;
  return arr.find(x => x.id === ref.id) || null;
}

function openDrawer(id, dataset = 'core', pageOverride = null) {
  const arr = dataset === 'ledger' ? state.ledgerItems : state.coreItems;
  const it = arr.find(x => x.id === id);
  if (!it) return;
  const activePage = pageOverride || it.albumPage || 1;
  currentDrawerRef = { dataset, id, activePage };

  document.getElementById('dr-id').textContent = it.id;
  document.getElementById('dr-sev').innerHTML = sevBadge(it.severity, it.ledgerGrade);
  document.getElementById('dr-name').textContent = `${it.signName}${it.checkDim ? ' · ' + it.checkDim : ''}`;
  document.getElementById('dr-cur-status-pill').innerHTML = `<span class="px-2.5 py-0.5 rounded-full text-xs font-bold border ${statusClass(it.status)}">${esc(it.status)}</span>`;

  document.getElementById('dr-album-page').textContent = it.albumPageLabel;
  document.getElementById('dr-std-page').textContent = `${it.stdPageLabel} (条款 ${it.stdClause})`;
  document.getElementById('dr-album-actual').textContent = it.albumActual;
  document.getElementById('dr-std-rule').textContent = it.stdRule;
  document.getElementById('dr-why').textContent = it.whyModify;
  document.getElementById('dr-fix').textContent = it.fixAction;
  document.getElementById('dr-include-client').checked = !!it.includeInClientReport;
  document.getElementById('dr-client-note').value = it.clientNote || '';

  // Multi-page switcher bar if item spans multiple pages (e.g. P146-P165)
  const mpBar = document.getElementById('dr-multipage-bar');
  const pages = it.relatedPages && it.relatedPages.length > 1 ? it.relatedPages : [];
  if (pages.length > 1) {
    mpBar.classList.remove('hidden');
    mpBar.classList.add('flex');
    mpBar.innerHTML = `<span class="text-[11px] font-bold text-[#1677FF] mr-1">本条涉及多页标志，点击切换查看各页原图：</span>` +
      pages.map(p => `<button onclick="openDrawer('${it.id}','${dataset}',${p})" class="px-2 py-0.5 rounded text-[11px] font-semibold ${p === activePage ? 'bg-[#1677FF] text-white' : 'bg-white text-slate-700 border border-blue-200 hover:bg-blue-50'}">P${p}</button>`).join('');
  } else {
    mpBar.classList.add('hidden');
    mpBar.classList.remove('flex');
  }

  // Render full album page with pulsing red highlight boxes
  document.getElementById('dr-real-alb-p').textContent = `图册第 P${activePage} 页`;
  document.getElementById('dr-real-std-p').textContent = `规程第 P${it.stdPage || 11} 页`;

  const boxes = (activePage === it.albumPage && it.status !== '已解决') ? (it.fullBboxes || []) : [];
  document.getElementById('dr-alb-img-wrap').innerHTML = `
    <img src="assets/album/p${activePage}.webp" class="w-full h-auto block" />
    ${boxes.map(b => `
      <div class="err-bbox" style="left:${b.x}%;top:${b.y}%;width:${b.w}%;height:${b.h}%;">
        <span class="err-bbox-tag">✕ ${esc(b.label)}</span>
      </div>
    `).join('')}
  `;

  // Closeup icon strip (plus new rechecked icon if uploaded)
  const iconSrc = (activePage === it.albumPage && it.newIconDataUrl) ? it.newIconDataUrl : `assets/icons/p${activePage}.webp`;
  document.getElementById('dr-icon-closeup-strip').innerHTML = `
    <img src="${esc(iconSrc)}" class="w-24 h-16 object-contain rounded-lg border border-slate-200 bg-slate-50 p-1 shrink-0" />
    <div class="min-w-0 flex-1">
      <div class="font-bold text-slate-800 text-[11px]">完整标志高清切片特写（P${activePage}）</div>
      <div class="text-[11px] text-rose-600 truncate mt-0.5">错处：${esc(it.albumActual)}</div>
      <div class="text-[11px] text-emerald-700 truncate">标准：${esc(it.stdRule)}</div>
    </div>
  `;

  // Standard PDF original page / Appendix A table illustration
  document.getElementById('dr-std-img-wrap').innerHTML = `<img src="assets/std/p${it.stdPage || 11}.webp" class="w-full h-auto block" />`;

  // SVG schematic fallback
  document.getElementById('dr-visual-svg-box').innerHTML = renderIssueSVG(it, 'drawer');
  renderDrawerChat(it);
  updateRoleUI();

  document.getElementById('drawer-backdrop').classList.remove('hidden');
  document.getElementById('audit-drawer').classList.add('open');
}

function closeDrawer() {
  document.getElementById('audit-drawer').classList.remove('open');
  document.getElementById('drawer-backdrop').classList.add('hidden');
  currentDrawerRef = null;
}

function setDrawerVisualTab(tab) {
  drawerVisualTab = tab;
  document.getElementById('dr-tab-real').className = tab === 'real' ? 'px-2.5 py-1 rounded bg-white text-[#1677FF] font-semibold shadow-sm' : 'px-2.5 py-1 rounded text-slate-500 hover:text-slate-800 font-medium';
  document.getElementById('dr-tab-svg').className = tab === 'svg' ? 'px-2.5 py-1 rounded bg-white text-[#1677FF] font-semibold shadow-sm' : 'px-2.5 py-1 rounded text-slate-500 hover:text-slate-800 font-medium';
  document.getElementById('dr-visual-real-box').classList.toggle('hidden', tab !== 'real');
  document.getElementById('dr-visual-svg-box').classList.toggle('hidden', tab !== 'svg');
}

async function updateDrawerMeta() {
  const it = findItemByRef(currentDrawerRef);
  if (!it) return;
  it.includeInClientReport = document.getElementById('dr-include-client').checked;
  it.clientNote = document.getElementById('dr-client-note').value;
  await persistAndSync('drawer_note');
}

async function decideStatus(st) {
  const it = findItemByRef(currentDrawerRef);
  if (!it) return;
  it.status = st;
  it.includeInClientReport = document.getElementById('dr-include-client').checked;
  it.clientNote = document.getElementById('dr-client-note').value;
  await persistAndSync('drawer_decide');
  document.getElementById('dr-cur-status-pill').innerHTML = `<span class="px-2.5 py-0.5 rounded-full text-xs font-bold border ${statusClass(it.status)}">${esc(it.status)}</span>`;
  renderInspect();
  renderOverview();
  showToast(`${it.id} 已标记为「${st}」`, 'success');
}

function renderDrawerChat(it) {
  const box = document.getElementById('dr-chat-list');
  const list = it.comments || [];
  if (!list.length) {
    box.innerHTML = `<div class="text-center py-4 text-slate-400">暂无留言，甲方可直接输入修改指示，乙方可在此回复改图情况</div>`;
    return;
  }
  box.innerHTML = list.map(c => {
    const isPartyA = (c.role || '').includes('甲方');
    return `
      <div class="p-2.5 rounded-xl ${isPartyA ? 'bg-amber-50 border border-amber-200' : 'bg-white border border-blue-200'}">
        <div class="flex items-center justify-between text-[11px] mb-1">
          <span class="font-bold ${isPartyA ? 'text-amber-800' : 'text-[#1677FF]'}">${isPartyA ? '👤' : '🛠️'} ${esc(c.author)}</span>
          <span class="text-slate-400">${esc(c.time)}</span>
        </div>
        <div class="text-slate-800 leading-relaxed">${esc(c.text)}</div>
      </div>
    `;
  }).join('');
  box.scrollTop = box.scrollHeight;
}

async function sendDrawerChat() {
  const it = findItemByRef(currentDrawerRef);
  if (!it) return;
  const inp = document.getElementById('dr-chat-input');
  const text = inp.value.trim();
  if (!text) return;
  it.comments = it.comments || [];
  it.comments.push({
    role: actor.role,
    author: getActorDisplay(),
    text,
    time: new Date().toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
  });
  inp.value = '';
  renderDrawerChat(it);
  await persistAndSync('card_chat');
  renderInspect();
  showToast('留言已发送并同步至后端备份', 'success');
}

function stepDrawer(delta) {
  if (!currentDrawerRef) return;
  const list = getFilteredInspectItems();
  const idx = list.findIndex(x => x.id === currentDrawerRef.id);
  if (idx === -1) return;
  const next = idx + delta;
  if (next >= 0 && next < list.length) openDrawer(list[next].id, currentDrawerRef.dataset);
}

function zoomCurrentAlbumImg() {
  const it = findItemByRef(currentDrawerRef);
  if (!it) return;
  const p = currentDrawerRef.activePage || it.albumPage || 1;
  openLightbox(`《图册》第 P${p} 页高清完整版面 — ${it.signName}`, `assets/album/p${p}.webp`, p === it.albumPage ? it.fullBboxes : []);
}

function zoomCurrentStdImg() {
  const it = findItemByRef(currentDrawerRef);
  if (!it) return;
  openLightbox(`《技术规程》第 P${it.stdPage} 页（条款 ${it.stdClause}）`, `assets/std/p${it.stdPage || 11}.webp`);
}

function openLightbox(title, imgUrl, bboxes = []) {
  document.getElementById('lightbox-title').textContent = title;
  document.getElementById('lightbox-body').innerHTML = `
    <div class="relative inline-block">
      <img src="${esc(imgUrl)}" class="max-w-[90vw] max-h-[82vh] w-auto h-auto block rounded-xl" />
      ${(bboxes || []).map(b => `
        <div class="err-bbox" style="left:${b.x}%;top:${b.y}%;width:${b.w}%;height:${b.h}%;">
          <span class="err-bbox-tag">✕ ${esc(b.label)}</span>
        </div>
      `).join('')}
    </div>
  `;
  document.getElementById('img-lightbox').classList.remove('hidden');
}

function closeLightbox() {
  document.getElementById('img-lightbox').classList.add('hidden');
}

function jumpFromDrawerToRule() {
  const it = findItemByRef(currentDrawerRef);
  const clause = (it?.stdClause || '').split('/')[0].trim();
  closeDrawer();
  switchView('rules');
  if (clause && !clause.includes('表A')) {
    setRulesSubTab('clauses');
    document.getElementById('rule-search-input').value = clause;
    renderRulesClauses();
  } else if (clause.includes('表A')) {
    setRulesSubTab('appendix');
  }
}

// =========================================================================
// 7. 视图 3：规程准则库查阅与在线修改 (需求 3)
// =========================================================================
function setRulesSubTab(tab) {
  rulesSubTab = tab;
  ['engine', 'clauses', 'appendix'].forEach(k => {
    document.getElementById(`rtab-${k}`).className = k === tab
      ? 'px-3 py-1.5 rounded-lg font-bold bg-white text-[#1677FF] shadow-sm'
      : 'px-3 py-1.5 rounded-lg font-medium text-slate-600 hover:text-slate-900';
    document.getElementById(`rules-box-${k}`).classList.toggle('hidden', k !== tab);
  });
  renderRulesView();
}

function renderRulesView() {
  if (rulesSubTab === 'engine') renderRulesEngineTables();
  else if (rulesSubTab === 'clauses') renderRulesClauses();
  else renderRulesAppendix();
}

function renderRulesEngineTables() {
  const er = state.rulesKb.engineRules;
  const cats = er.categories || [];
  const rTiers = er.radiusTiers || [];
  const bTiers = er.borderTiers || [];
  const typo = er.typography || { cnFonts: ['方正兰亭准黑简体'], enFonts: ['Helvetica', 'Helvetica Bold'], minCnHeightMm: 5, minEnHeightMm: 4 };

  document.getElementById('rules-box-engine').innerHTML = `
    <!-- 11大类色彩标准在线编辑表 -->
    <div class="bg-white rounded-2xl p-5 shadow-sm border border-slate-100">
      <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h3 class="font-bold text-slate-800 text-[15px]">1. 七大功能分类及安全子项专属色彩准则表（规程 5.2 · 直接改色值实时生效）</h3>
          <p class="text-xs text-slate-400">直接修改主色 HEX、潘通色号或使用规则并点击「保存准则变更」，系统将自动记录修订并同步至复检引擎</p>
        </div>
        <button onclick="saveEngineRulesFromDOM()" class="px-4 py-2 rounded-xl bg-[#1677FF] hover:bg-[#4096FF] text-white text-xs font-bold shadow-sm">💾 保存参数修改并联动复检引擎</button>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse text-xs">
          <thead>
            <tr class="bg-slate-50 border-b border-slate-200 text-slate-500">
              <th class="py-2.5 px-3">标志类别</th>
              <th class="py-2.5 px-3">条款</th>
              <th class="py-2.5 px-3">潘通色号 (可改)</th>
              <th class="py-2.5 px-3">CMYK (可改)</th>
              <th class="py-2.5 px-3">标准主色 HEX (可改)</th>
              <th class="py-2.5 px-3">核心规则说明 (可改)</th>
              <th class="py-2.5 px-3">原页</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${cats.map((c, idx) => `
              <tr class="hover:bg-blue-50/30">
                <td class="py-2 px-3 font-bold text-slate-800">${esc(c.name)}</td>
                <td class="py-2 px-3 text-[#1677FF] font-mono">${esc(c.clause)}</td>
                <td class="py-2 px-3"><input data-cat-idx="${idx}" data-field="pantone" value="${esc(c.pantone)}" class="border border-slate-200 rounded px-2 py-1 w-36" /></td>
                <td class="py-2 px-3"><input data-cat-idx="${idx}" data-field="cmyk" value="${esc(c.cmyk)}" class="border border-slate-200 rounded px-2 py-1 w-36 font-mono text-[11px]" /></td>
                <td class="py-2 px-3">
                  <div class="flex items-center gap-1.5">
                    <span class="w-5 h-5 rounded border border-slate-300 shrink-0" style="background:${esc(c.primaryHex)}"></span>
                    <input data-cat-idx="${idx}" data-field="primaryHex" value="${esc(c.primaryHex)}" class="border border-slate-200 rounded px-2 py-1 w-24 font-mono font-bold" />
                  </div>
                </td>
                <td class="py-2 px-3"><input data-cat-idx="${idx}" data-field="ruleNote" value="${esc(c.ruleNote)}" class="border border-slate-200 rounded px-2 py-1 w-full min-w-[240px]" /></td>
                <td class="py-2 px-3"><button onclick="openLightbox('规程 P${c.stdPage}','assets/std/p${c.stdPage}.webp')" class="text-[#1677FF] hover:underline">P${c.stdPage}</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <!-- 圆角表1 + 白边表2 + 字体红线 -->
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <div class="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-3 text-xs">
        <div class="flex items-center justify-between">
          <h3 class="font-bold text-slate-800 text-sm">2. 圆角半径 R 标准（规程 6.1 表1）</h3>
          <button onclick="openLightbox('规程 P11 表1 固定圆角标准表','assets/std/p11.webp')" class="text-[#1677FF] hover:underline">看规程原页</button>
        </div>
        <div class="space-y-2">
          ${rTiers.map((t, idx) => `
            <div class="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-100">
              <span><strong>${esc(t.tier)}</strong> (${t.minShortMm}~${t.maxShortMm}mm)</span>
              <div class="flex items-center gap-1">R = <input type="number" data-rtier-idx="${idx}" value="${t.stdR}" class="w-16 border rounded px-2 py-1 font-bold text-right" /> mm</div>
            </div>
          `).join('')}
          <div class="flex items-center justify-between pt-2 border-t text-slate-600">
            <span>强制限值区间 (6.1.1.4)：</span>
            <div><input id="er-min-r" type="number" value="${er.radiusLimits?.minR ?? 10}" class="w-14 border rounded px-1.5 py-1 text-center" /> ~ <input id="er-max-r" type="number" value="${er.radiusLimits?.maxR ?? 30}" class="w-14 border rounded px-1.5 py-1 text-center" /> mm</div>
          </div>
        </div>
      </div>

      <div class="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-3 text-xs">
        <div class="flex items-center justify-between">
          <h3 class="font-bold text-slate-800 text-sm">3. 白边宽度 B 标准（规程 6.2 表2）</h3>
          <button onclick="openLightbox('规程 P12 表2 固定白边标准表','assets/std/p12.webp')" class="text-[#1677FF] hover:underline">看规程原页</button>
        </div>
        <div class="space-y-2">
          ${bTiers.map((t, idx) => `
            <div class="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-100">
              <span><strong>${esc(t.tier)}</strong> (${t.minShortMm}~${t.maxShortMm}mm)</span>
              <div class="flex items-center gap-1">B = <input type="number" data-btier-idx="${idx}" value="${t.stdB}" class="w-16 border rounded px-2 py-1 font-bold text-right" /> mm</div>
            </div>
          `).join('')}
          <div class="flex items-center justify-between pt-2 border-t text-slate-600">
            <span>允许固定值集合：</span>
            <input id="er-allowed-b" type="text" value="${(er.borderLimits?.allowedValues || [4,10,15,20,30,40]).join(',')}" class="w-36 border rounded px-2 py-1 font-mono" />
          </div>
        </div>
      </div>

      <div class="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-3 text-xs">
        <div class="flex items-center justify-between">
          <h3 class="font-bold text-slate-800 text-sm">4. 字体白名单与字高红线（规程 6.3）</h3>
          <button onclick="openLightbox('规程 P12 6.3 文字与字体规范','assets/std/p12.webp')" class="text-[#1677FF] hover:underline">看规程原页</button>
        </div>
        <div>
          <label class="block text-slate-600 mb-1">允许中文字体名称（逗号分隔，若加入 <code>方正兰亭准黑_GBK</code> 可一键放行112条字体后缀）：</label>
          <input id="er-cn-fonts" type="text" value="${esc((typo.cnFonts || []).join(', '))}" class="w-full border rounded-lg px-2.5 py-1.5" />
        </div>
        <div>
          <label class="block text-slate-600 mb-1">允许英文字体名称（逗号分隔）：</label>
          <input id="er-en-fonts" type="text" value="${esc((typo.enFonts || []).join(', '))}" class="w-full border rounded-lg px-2.5 py-1.5" />
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div><label class="block text-slate-600 mb-1">中文字高禁线(mm)</label><input id="er-min-cnh" type="number" step="0.1" value="${typo.minCnHeightMm ?? 5}" class="w-full border rounded-lg px-2.5 py-1.5 font-bold" /></div>
          <div><label class="block text-slate-600 mb-1">英文字高禁线(mm)</label><input id="er-min-enh" type="number" step="0.1" value="${typo.minEnHeightMm ?? 4}" class="w-full border rounded-lg px-2.5 py-1.5 font-bold" /></div>
        </div>
        <button onclick="saveEngineRulesFromDOM(true)" class="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm">
          💾 保存准则并立即对全册 365 条问题重新核销
        </button>
      </div>
    </div>

    <!-- 准则修订历史 -->
    <div class="bg-white rounded-2xl p-5 shadow-sm border border-slate-100">
      <h4 class="font-bold text-slate-800 text-xs mb-2">📝 规程准则在线修订留痕记录</h4>
      <div class="space-y-1.5 text-xs text-slate-600 max-h-[150px] overflow-y-auto">
        ${(state.rulesKb.revisionHistory || []).slice().reverse().map(h => `<div><span class="font-mono text-slate-400 mr-2">[${esc(h.time)}]</span><strong>${esc(h.actor)}：</strong>${esc(h.summary)}</div>`).join('')}
      </div>
    </div>
  `;
}

async function saveEngineRulesFromDOM(alsoRecheck = false) {
  const er = state.rulesKb.engineRules;
  document.querySelectorAll('[data-cat-idx]').forEach(inp => {
    const idx = parseInt(inp.dataset.catIdx, 10);
    const f = inp.dataset.field;
    if (er.categories[idx]) {
      er.categories[idx][f] = f === 'primaryHex' ? inp.value.trim().toUpperCase() : inp.value.trim();
    }
  });
  document.querySelectorAll('[data-rtier-idx]').forEach(inp => {
    const idx = parseInt(inp.dataset.rtierIdx, 10);
    if (er.radiusTiers[idx]) er.radiusTiers[idx].stdR = parseFloat(inp.value) || 10;
  });
  document.querySelectorAll('[data-btier-idx]').forEach(inp => {
    const idx = parseInt(inp.dataset.btierIdx, 10);
    if (er.borderTiers[idx]) er.borderTiers[idx].stdB = parseFloat(inp.value) || 4;
  });
  er.radiusLimits.minR = parseFloat(document.getElementById('er-min-r').value) || 10;
  er.radiusLimits.maxR = parseFloat(document.getElementById('er-max-r').value) || 30;
  er.borderLimits.allowedValues = document.getElementById('er-allowed-b').value.split(',').map(x => parseFloat(x.trim())).filter(x => !isNaN(x));
  er.typography.cnFonts = document.getElementById('er-cn-fonts').value.split(',').map(x => x.trim()).filter(Boolean);
  er.typography.enFonts = document.getElementById('er-en-fonts').value.split(',').map(x => x.trim()).filter(Boolean);
  er.typography.minCnHeightMm = parseFloat(document.getElementById('er-min-cnh').value) || 5;
  er.typography.minEnHeightMm = parseFloat(document.getElementById('er-min-enh').value) || 4;

  state.rulesKb.revisionHistory = state.rulesKb.revisionHistory || [];
  state.rulesKb.revisionHistory.push({
    time: new Date().toLocaleString('zh-CN'),
    actor: getActorDisplay(),
    summary: '在线更新了《技术规程》核心执行参数矩阵（色彩/圆角/白边/字体标准）'
  });

  populateValidatorCategories();
  if (alsoRecheck) {
    await reEvaluateCurrentBaselineWithRules();
  } else {
    await persistAndSync('save_engine_rules');
    renderRulesEngineTables();
    showToast('规程准则参数已保存并实时生效！', 'success');
  }
}

function renderRulesClauses() {
  const q = (document.getElementById('rule-search-input')?.value || '').trim().toLowerCase();
  const chap = document.getElementById('rule-chap-select')?.value || 'ALL';
  const list = (state.rulesKb.clauses || []).filter(c => {
    if (chap !== 'ALL' && c.chapter !== chap) return false;
    if (q && !`${c.clause} ${c.chapter} ${c.content} ${c.editableNote || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });

  document.getElementById('rules-clauses-list').innerHTML = list.map(c => `
    <div class="bg-white rounded-2xl p-4 shadow-sm border border-slate-100 flex flex-col justify-between gap-2.5 text-xs">
      <div>
        <div class="flex items-center justify-between gap-2 mb-1.5">
          <div class="flex items-center gap-2">
            <span class="px-2 py-0.5 rounded bg-blue-50 text-[#1677FF] font-mono font-bold">${esc(c.clause)}</span>
            <span class="text-slate-400 text-[11px]">${esc(c.chapter)}</span>
          </div>
          <button onclick="openLightbox('《技术规程》第 P${c.stdPage} 页原文','assets/std/p${c.stdPage}.webp')" class="text-[#1677FF] hover:underline font-medium">📖 规程原页 P${c.stdPage}</button>
        </div>
        <textarea id="cl-txt-${esc(c.id)}" rows="3" class="w-full border border-slate-200 rounded-xl p-2.5 text-slate-700 leading-relaxed focus:outline-none focus:border-[#1677FF]">${esc(c.content)}</textarea>
      </div>
      <div class="flex items-center gap-2">
        <input id="cl-note-${esc(c.id)}" type="text" value="${esc(c.editableNote || '')}" placeholder="添加执行口径备注或甲方修订说明..." class="flex-1 border border-slate-200 rounded-lg px-2.5 py-1.5 bg-slate-50" />
        <button onclick="saveSingleClause('${esc(c.id)}')" class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-semibold shrink-0">保存条文</button>
      </div>
    </div>
  `).join('') || `<div class="col-span-full text-center py-10 text-slate-400 bg-white rounded-2xl">未检索到匹配条文</div>`;
}

async function saveSingleClause(clId) {
  const c = (state.rulesKb.clauses || []).find(x => x.id === clId);
  if (!c) return;
  c.content = document.getElementById(`cl-txt-${clId}`).value.trim();
  c.editableNote = document.getElementById(`cl-note-${clId}`).value.trim();
  state.rulesKb.revisionHistory.push({
    time: new Date().toLocaleString('zh-CN'),
    actor: getActorDisplay(),
    summary: `修订了规程条款 ${c.clause}`
  });
  await persistAndSync('edit_clause');
  showToast(`条款 ${c.clause} 修改已保存！`, 'success');
}

function openAddClauseModal() {
  const code = prompt('请输入新增补充准则编号（例如 8.8 或 补充-01）：', '补充-01');
  if (!code) return;
  const content = prompt('请输入准则具体条文内容：', '');
  if (!content) return;
  state.rulesKb.clauses.unshift({
    id: `CL-${Date.now()}`,
    clause: code.trim(),
    chapter: '8 分类设计规范（示例）',
    title: content.slice(0, 24),
    content: content.trim(),
    stdPage: 19,
    editableNote: `由 ${getActorDisplay()} 新增`
  });
  persistAndSync('add_clause');
  renderRulesClauses();
  showToast(`已新增准则条款 ${code}`, 'success');
}

function renderRulesAppendix() {
  const tables = state.rulesKb.appendixTables || [];
  const catalog = state.rulesKb.signCatalog || [];
  document.getElementById('rules-box-appendix').innerHTML = `
    <div class="bg-white rounded-2xl p-5 shadow-sm border border-slate-100">
      <h3 class="font-bold text-slate-800 text-[15px] mb-1">附录 A（表A.1 ~ 表A.11）官方标准图例原页查阅（P20 ~ P74）</h3>
      <p class="text-xs text-slate-400 mb-3">点击任意页码按钮即可全屏高清查看《技术规程》附录 A 对应标志标准图例与尺寸参数表</p>
      <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 text-xs">
        ${tables.map(t => {
          let btns = '';
          for (let p = t.startPage; p <= t.endPage; p++) {
            btns += `<button onclick="openLightbox('${esc(t.tableId)} ${esc(t.title)} (规程 P${p})','assets/std/p${p}.webp')" class="px-2 py-1 rounded bg-slate-100 hover:bg-[#1677FF] hover:text-white font-mono text-[11px] transition">P${p}</button>`;
          }
          return `
            <div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/40 space-y-2">
              <div class="flex items-center justify-between">
                <span class="font-bold text-slate-800">${esc(t.tableId)} · ${esc(t.title)}</span>
                <span class="w-4 h-4 rounded-full border border-slate-300" style="background:${esc(t.primaryHex)}"></span>
              </div>
              <div class="flex flex-wrap gap-1">${btns}</div>
            </div>
          `;
        }).join('')}
      </div>
    </div>

    <div class="bg-white rounded-2xl p-5 shadow-sm border border-slate-100">
      <h3 class="font-bold text-slate-800 text-[15px] mb-3">全册 112 款标志样板标准基准参数速查与在线微调表</h3>
      <div class="overflow-x-auto max-h-[520px]">
        <table class="w-full text-left border-collapse text-xs">
          <thead class="sticky top-0 bg-slate-100">
            <tr class="text-slate-600">
              <th class="py-2 px-3">图册页</th>
              <th class="py-2 px-3">图标预览</th>
              <th class="py-2 px-3">标志名称</th>
              <th class="py-2 px-3">所属分类</th>
              <th class="py-2 px-3">基准尺寸(mm)</th>
              <th class="py-2 px-3">标准圆角R</th>
              <th class="py-2 px-3">标准白边B</th>
              <th class="py-2 px-3">规程表原页</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${catalog.map(s => `
              <tr class="hover:bg-blue-50/30">
                <td class="py-2 px-3 font-bold">P${s.albumPage}</td>
                <td class="py-2 px-3"><img onclick="openLightbox('图册 P${s.albumPage} ${esc(s.signName)}','assets/album/p${s.albumPage}.webp')" src="${esc(s.iconUrl)}" class="w-16 h-11 object-contain bg-white border rounded p-0.5 cursor-pointer" loading="lazy" /></td>
                <td class="py-2 px-3 font-semibold text-slate-800">${esc(s.signName)}</td>
                <td class="py-2 px-3 text-slate-500">${esc(s.category)}</td>
                <td class="py-2 px-3 font-mono">${s.stdW || '-'} × ${s.stdH || '-'}</td>
                <td class="py-2 px-3 font-mono">R=${s.stdR}mm</td>
                <td class="py-2 px-3 font-mono">B=${s.stdB}mm</td>
                <td class="py-2 px-3"><button onclick="openLightbox('规程附录A P${s.stdPage}','${esc(s.stdImgUrl)}')" class="text-[#1677FF] hover:underline">规程 P${s.stdPage}</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// =========================================================================
// 8. 视图 4：导入最新《图册》PDF 自动检查与“已解决”核销引擎 (需求 4 & 8)
// =========================================================================
async function handleNewAlbumPdfRecheck(event) {
  const file = event.target.files[0];
  if (!file) return;
  const pBox = document.getElementById('recheck-progress-box');
  const pTxt = document.getElementById('recheck-progress-text');
  const pPct = document.getElementById('recheck-progress-pct');
  const pBar = document.getElementById('recheck-progress-bar');
  pBox.classList.remove('hidden');

  try {
    const { totalPages, pagesMap } = await parseUploadedAlbumPDF(file, (cur, tot, msg) => {
      const pct = Math.round((cur / tot) * 100);
      pTxt.textContent = msg;
      pPct.textContent = `${pct}%`;
      pBar.style.width = `${pct}%`;
    });

    applyRecheckEvaluation(pagesMap, file.name, totalPages);
  } catch (err) {
    console.error(err);
    showToast('新图册 PDF 解析失败：' + err.message, 'error');
  } finally {
    event.target.value = '';
  }
}

async function applyRecheckEvaluation(pagesMap, fileName, totalPages) {
  const er = state.rulesKb.engineRules;
  let newlyResolvedCore = 0;
  let newlyResolvedLedger = 0;
  const resolvedNames = [];

  const evaluateList = (arr, isCore) => {
    arr.forEach(it => {
      const pData = pagesMap.get(it.albumPage);
      if (pData && pData.newIconDataUrl) {
        it.newIconDataUrl = pData.newIconDataUrl;
      }
      if (it.status === '已解决') return;
      if (checkItemResolvedOnPage(it, pData, er)) {
        it.status = '已解决';
        it.resolvedInVersion = fileName;
        if (isCore) {
          newlyResolvedCore++;
          resolvedNames.push(`${it.id} ${it.signName}`);
        } else {
          newlyResolvedLedger++;
        }
      }
    });
  };

  evaluateList(state.coreItems, true);
  evaluateList(state.ledgerItems, false);

  const coreOpen = state.coreItems.filter(i => !isItemResolvedOrExempt(i)).length;
  const ledgerOpen = state.ledgerItems.filter(i => !isItemResolvedOrExempt(i)).length;
  const allClear = coreOpen === 0;

  const runRecord = {
    id: `RUN-${Date.now()}`,
    versionName: `修订复检 · ${fileName}`,
    fileName,
    inspectedAt: new Date().toISOString(),
    actor: getActorDisplay(),
    summary: {
      pagesScanned: totalPages,
      coreOpen,
      ledgerOpen,
      newlyResolved: newlyResolvedCore + newlyResolvedLedger,
      newlyResolvedCore,
      newlyResolvedLedger,
      allClear
    },
    resolvedSample: resolvedNames.slice(0, 12)
  };
  state.inspectionRuns.push(runRecord);

  await persistAndSync('pdf_recheck');
  renderLatestRecheckReport(runRecord);
  renderRecheckHistory();
  refreshAllViews();

  if (allClear) {
    document.getElementById('celebration-modal').classList.remove('hidden');
  } else if (newlyResolvedCore + newlyResolvedLedger > 0) {
    showToast(`复检完成！自动核销“✅ 已解决” ${newlyResolvedCore + newlyResolvedLedger} 项，剩余核心待改 ${coreOpen} 项`, 'success');
  } else {
    showToast(`复检完成：扫描 ${totalPages} 页，暂未检测到历史错误消除，剩余核心待改 ${coreOpen} 项`, 'warn');
  }
}

async function reEvaluateCurrentBaselineWithRules() {
  if (!baselinePages.length) {
    showToast('基线页数据加载中，请稍后再试', 'warn');
    return;
  }
  const map = new Map();
  baselinePages.forEach(p => {
    map.set(p.page, {
      ...p,
      rawText: `${p.headerTitle || ''} ${p.signName || ''} ${p.specCategory || ''} ${p.dimText || ''} ${p.rText || ''} ${p.bText || ''} ${p.textRule || ''} ${p.extRule || ''} ${(p.hexList || []).join(' ')}`
    });
  });
  await applyRecheckEvaluation(map, '按最新修订准则重算当前图册', baselinePages.length);
}

async function runSimulatedRecheck(mode) {
  let newlyResolved = 0;
  if (mode === 'partial') {
    // Simulate fixing top P0 typos, borders, and accessible pink
    state.coreItems.forEach(it => {
      if (!isItemResolvedOrExempt(it) && (it.tags?.includes('color') || it.id.startsWith('M-0'))) {
        it.status = '已解决';
        it.resolvedInVersion = '模拟修订版图册_v2.pdf';
        newlyResolved++;
      }
    });
    state.ledgerItems.forEach(it => {
      if (!isItemResolvedOrExempt(it) && it.ledgerGrade === 'A') {
        it.status = '已解决';
        it.resolvedInVersion = '模拟修订版图册_v2.pdf';
        newlyResolved++;
      }
    });
  } else {
    // All clear!
    state.coreItems.forEach(it => {
      if (!isItemResolvedOrExempt(it)) {
        it.status = '已解决';
        it.resolvedInVersion = '青岛地铁贴附式标识图册_定稿清零版.pdf';
        newlyResolved++;
      }
    });
    state.ledgerItems.forEach(it => {
      if (!isItemResolvedOrExempt(it)) {
        it.status = '已解决';
        it.resolvedInVersion = '青岛地铁贴附式标识图册_定稿清零版.pdf';
        newlyResolved++;
      }
    });
  }

  const coreOpen = state.coreItems.filter(i => !isItemResolvedOrExempt(i)).length;
  const ledgerOpen = state.ledgerItems.filter(i => !isItemResolvedOrExempt(i)).length;
  const runRecord = {
    id: `RUN-SIM-${Date.now()}`,
    versionName: mode === 'all_clear' ? '定稿复检演示 · 全部问题清零版' : '阶段复检演示 · 部分问题修复版',
    fileName: mode === 'all_clear' ? '青岛地铁标识图册_最终定稿版.pdf' : '青岛地铁标识图册_阶段修改v2.pdf',
    inspectedAt: new Date().toISOString(),
    actor: getActorDisplay(),
    summary: {
      pagesScanned: 171,
      coreOpen,
      ledgerOpen,
      newlyResolved,
      allClear: coreOpen === 0
    }
  };
  state.inspectionRuns.push(runRecord);
  await persistAndSync('simulated_recheck');
  renderLatestRecheckReport(runRecord);
  renderRecheckHistory();
  refreshAllViews();

  if (coreOpen === 0) {
    document.getElementById('celebration-modal').classList.remove('hidden');
  } else {
    showToast(`阶段复检完成：自动标记“✅ 已解决” ${newlyResolved} 项！`, 'success');
  }
}

function renderLatestRecheckReport(run) {
  const box = document.getElementById('recheck-latest-report');
  box.classList.remove('hidden');
  const s = run.summary || {};
  box.innerHTML = `
    <div class="rounded-2xl p-5 border-2 ${s.allClear ? 'border-emerald-400 bg-emerald-50/50' : 'border-indigo-200 bg-white'} shadow-sm space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="font-bold text-slate-900 text-base">
          ${s.allClear ? '🎉 最新复检结论：所有问题均已解决！全册 100% 合规通过！' : `🔍 最新复检报告：本次自动核销“✅ 已解决” ${s.newlyResolved} 项`}
        </div>
        <button onclick="switchView('inspect')" class="px-3.5 py-1.5 rounded-xl bg-[#1677FF] text-white text-xs font-bold">去巡检台查看结果 →</button>
      </div>
      <div class="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
        <div class="p-3 rounded-xl bg-white border"><div class="text-slate-400">扫描总页数</div><div class="text-lg font-bold mt-0.5">${s.pagesScanned} 页</div></div>
        <div class="p-3 rounded-xl bg-white border"><div class="text-emerald-600">本次新增已解决</div><div class="text-lg font-bold text-emerald-600 mt-0.5">+${s.newlyResolved} 项</div></div>
        <div class="p-3 rounded-xl bg-white border"><div class="text-rose-600">核心剩余未解决</div><div class="text-lg font-bold text-rose-600 mt-0.5">${s.coreOpen} 项</div></div>
        <div class="p-3 rounded-xl bg-white border"><div class="text-amber-600">逐页台账剩余待核</div><div class="text-lg font-bold text-amber-600 mt-0.5">${s.ledgerOpen} 项</div></div>
      </div>
    </div>
  `;
}

function renderRecheckHistory() {
  const list = (state.inspectionRuns || []).slice().reverse();
  document.getElementById('recheck-history-list').innerHTML = list.map(r => {
    const s = r.summary || {};
    return `
      <div class="p-3.5 rounded-xl border ${s.allClear ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200 bg-slate-50/50'} flex flex-wrap items-center justify-between gap-2 text-xs">
        <div>
          <div class="font-bold text-slate-800">${s.allClear ? '🎉 ' : '📄 '}${esc(r.versionName)} <span class="font-normal text-slate-400 ml-2">${new Date(r.inspectedAt).toLocaleString('zh-CN')}</span></div>
          <div class="text-slate-500 mt-0.5">文件：${esc(r.fileName)} · 操作人：${esc(r.actor || '系统')}</div>
        </div>
        <div class="flex items-center gap-3 font-semibold">
          <span class="text-emerald-600">本次解决 +${s.newlyResolved || 0}</span>
          <span class="${s.coreOpen === 0 ? 'text-emerald-700' : 'text-rose-600'}">核心待改：${s.coreOpen ?? '-'}</span>
          <span class="text-slate-600">台账待核：${s.ledgerOpen ?? '-'}</span>
        </div>
      </div>
    `;
  }).join('');
}

// =========================================================================
// 9. 视图 5：甲乙双方交互沟通 + 甲方提意见窗口 + 9项冲突一键拍板 (需求 1 & 5)
// =========================================================================
function openFeedbackModal() {
  updateRoleUI();
  document.getElementById('feedback-modal').classList.remove('hidden');
}
function closeFeedbackModal() {
  document.getElementById('feedback-modal').classList.add('hidden');
}

async function submitPartyAFeedback(from = 'page') {
  const prefix = from === 'modal' ? 'm-fb-' : 'fb-';
  const authorVal = document.getElementById(prefix + 'author').value.trim() || getActorDisplay();
  const typeVal = document.getElementById(prefix + 'type').value;
  const pageVal = document.getElementById(prefix + 'page').value.trim();
  const targetVal = document.getElementById(prefix + 'target').value.trim().toUpperCase();
  const contentVal = document.getElementById(prefix + 'content').value.trim();

  if (!contentVal) {
    showToast('请填写甲方具体意见内容', 'warn');
    return;
  }

  const fb = {
    id: `FB-${String(state.partyAFeedbacks.length + 1).padStart(3, '0')}`,
    author: authorVal,
    role: '甲方',
    type: typeVal,
    pageRef: pageVal || '全局/多页',
    targetId: targetVal,
    content: contentVal,
    partyBStatus: '待处理',
    partyBReply: '',
    createdAt: new Date().toISOString()
  };
  state.partyAFeedbacks.unshift(fb);

  // Also link comment directly onto target audit card if targetId matches!
  if (targetVal) {
    const item = state.coreItems.find(x => x.id === targetVal) || state.ledgerItems.find(x => x.id === targetVal);
    if (item) {
      item.comments = item.comments || [];
      item.comments.push({
        role: '甲方',
        author: `甲方·${authorVal}`,
        text: `[甲方意见单 ${fb.id}] ${contentVal}`,
        time: new Date().toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      });
    }
  }

  document.getElementById(prefix + 'content').value = '';
  if (from === 'modal') closeFeedbackModal();
  await persistAndSync('submit_party_a_feedback');
  if (currentView === 'collab') renderCollabView();
  renderOverview();
  showToast(`甲方意见 ${fb.id} 已提交！乙方可在整改台账中实时查看并记录更改`, 'success');
}

async function applyConflictDecision(confId, choiceIdx) {
  const conf = CONFLICT_DECISION_OPTIONS.find(c => c.id === confId);
  if (!conf) return;
  const choice = conf.choices[choiceIdx];
  if (!choice) return;

  const er = state.rulesKb.engineRules;
  if (conf.catId && choice.hex) {
    const cat = er.categories.find(c => c.id === conf.catId);
    if (cat) cat.primaryHex = choice.hex;
  }
  if (choice.largeB) {
    const bt = er.borderTiers.find(t => t.tier === '大型贴');
    if (bt) bt.stdB = choice.largeB;
  }
  if (typeof choice.allowGbk === 'boolean') {
    const set = new Set(er.typography.cnFonts || ['方正兰亭准黑简体']);
    if (choice.allowGbk) set.add('方正兰亭准黑_GBK');
    else set.delete('方正兰亭准黑_GBK');
    er.typography.cnFonts = Array.from(set);
  }

  // Record in revision history & feedback ledger & update conflict item
  const decisionSummary = `${conf.title} → 甲方拍板：${choice.label}`;
  state.rulesKb.revisionHistory.push({
    time: new Date().toLocaleString('zh-CN'),
    actor: getActorDisplay(),
    summary: decisionSummary
  });
  state.partyAFeedbacks.unshift({
    id: `FB-${String(state.partyAFeedbacks.length + 1).padStart(3, '0')}`,
    author: getActorDisplay(),
    role: '甲方',
    type: '标准冲突拍板',
    pageRef: confId,
    targetId: confId,
    content: decisionSummary,
    partyBStatus: '已拍板待改图',
    partyBReply: '系统已自动同步更新《规程准则库》标准参数',
    createdAt: new Date().toISOString()
  });

  const cItem = state.coreItems.find(x => x.id === confId);
  if (cItem) {
    cItem.partyADecision = choice.label;
    cItem.status = '确认要改';
    cItem.comments = cItem.comments || [];
    cItem.comments.push({
      role: '甲方',
      author: getActorDisplay(),
      text: `⚖️ 已拍板定稿：${choice.label}（准则库已自动更新）`,
      time: new Date().toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    });
  }

  // If allowGbk was chosen, immediately re-evaluate so the 112 GBK rows resolve automatically!
  if (choice.allowGbk || choice.hex === '#D6618B') {
    await reEvaluateCurrentBaselineWithRules();
  } else {
    await persistAndSync('conflict_decision');
  }
  renderCollabView();
  showToast(`拍板生效！「${choice.label}」已写入准则库与整改台账`, 'success');
}

async function updateFeedbackProgress(fbId) {
  const fb = state.partyAFeedbacks.find(x => x.id === fbId);
  if (!fb) return;
  fb.partyBStatus = document.getElementById(`fb-st-${fbId}`).value;
  fb.partyBReply = document.getElementById(`fb-rep-${fbId}`).value.trim();
  await persistAndSync('update_fb_progress');
  showToast(`已更新 ${fbId} 乙方整改记录`, 'success');
}

function renderCollabView() {
  // 1. Conflict cards
  document.getElementById('collab-conflict-cards').innerHTML = CONFLICT_DECISION_OPTIONS.map(c => {
    const cItem = state.coreItems.find(x => x.id === c.id);
    const decided = cItem?.partyADecision || '';
    return `
      <div class="p-3.5 rounded-xl border ${decided ? 'border-emerald-300 bg-emerald-50/30' : 'border-slate-200 bg-slate-50/50'} space-y-2 text-xs">
        <div class="flex items-center justify-between gap-2">
          <span class="font-bold text-slate-800">${esc(c.title)}</span>
          ${decided ? `<span class="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">已拍板</span>` : `<span class="px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 text-[10px] font-bold">待拍板</span>`}
        </div>
        <div class="text-slate-500 leading-relaxed">${esc(c.desc)}</div>
        ${decided ? `<div class="text-emerald-700 font-semibold">✓ 当前拍板结论：${esc(decided)}</div>` : ''}
        <div class="flex flex-wrap gap-1.5 pt-1">
          ${c.choices.map((ch, idx) => `
            <button onclick="applyConflictDecision('${c.id}', ${idx})" class="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#1677FF] text-slate-700 hover:text-white border border-slate-300 hover:border-[#1677FF] font-semibold transition flex items-center gap-1.5">
              ${ch.hex ? `<span class="w-3 h-3 rounded-sm border" style="background:${ch.hex}"></span>` : ''}
              <span>${esc(ch.label)}</span>
            </button>
          `).join('')}
        </div>
      </div>
    `;
  }).join('');

  // 2. Party A Feedback & Party B Modification Record List
  document.getElementById('collab-feedback-list').innerHTML = (state.partyAFeedbacks || []).map(fb => `
    <div class="p-4 rounded-2xl border ${fb.partyBStatus === '已闭环' ? 'border-emerald-200 bg-emerald-50/20' : 'border-slate-200 bg-slate-50/40'} space-y-2.5 text-xs">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="font-bold text-slate-900">${esc(fb.id)}</span>
          <span class="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold text-[11px]">${esc(fb.type)}</span>
          <span class="text-slate-600 font-medium">👤 ${esc(fb.author)}</span>
          ${fb.pageRef ? `<span class="text-rose-600 font-mono">${esc(fb.pageRef)}</span>` : ''}
          ${fb.targetId && state.coreItems.some(x => x.id === fb.targetId) ? `<button onclick="openDrawer('${esc(fb.targetId)}','core')" class="text-[#1677FF] hover:underline">查看关联标志(${esc(fb.targetId)})</button>` : ''}
        </div>
        <span class="text-[11px] text-slate-400">${new Date(fb.createdAt).toLocaleString('zh-CN')}</span>
      </div>
      <div class="p-2.5 rounded-xl bg-white border border-slate-200/80 text-slate-800 leading-relaxed font-medium">
        甲方意见：${esc(fb.content)}
      </div>
      <div class="flex flex-wrap items-center gap-2 pt-1">
        <span class="font-bold text-[#1677FF]">🛠️ 乙方记录更改：</span>
        <select id="fb-st-${esc(fb.id)}" onchange="updateFeedbackProgress('${esc(fb.id)}')" class="border border-slate-300 rounded-lg px-2 py-1.5 bg-white font-semibold">
          ${['待处理', '处理中', '已拍板待改图', '乙方已改待复检', '已闭环'].map(s => `<option value="${s}" ${fb.partyBStatus === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
        <input id="fb-rep-${esc(fb.id)}" type="text" value="${esc(fb.partyBReply || '')}" placeholder="乙方在此填写修改落实情况、替换色值或新版页码..." class="flex-1 min-w-[200px] border border-slate-300 rounded-lg px-3 py-1.5 bg-white" />
        <button onclick="updateFeedbackProgress('${esc(fb.id)}')" class="px-3 py-1.5 rounded-lg bg-[#1677FF] hover:bg-[#4096FF] text-white font-semibold">保存记录</button>
      </div>
    </div>
  `).join('') || `<div class="text-center py-8 text-slate-400">暂无甲方意见记录</div>`;

  // 3. Card-level chats aggregation
  const allChats = [];
  const collectChats = (arr, ds) => {
    arr.forEach(it => {
      (it.comments || []).forEach(c => allChats.push({ id: it.id, signName: it.signName, page: it.albumPageLabel, ds, ...c }));
    });
  };
  collectChats(state.coreItems, 'core');
  collectChats(state.ledgerItems, 'ledger');

  document.getElementById('collab-card-chats').innerHTML = allChats.reverse().map(c => `
    <div onclick="openDrawer('${c.id}','${c.ds}')" class="p-3 rounded-xl border border-slate-200 hover:border-[#1677FF] bg-white cursor-pointer flex items-start justify-between gap-3 text-xs transition">
      <div>
        <div class="font-bold text-slate-800">[${esc(c.id)}] ${esc(c.signName)} <span class="text-slate-400 font-normal">(${esc(c.page)})</span></div>
        <div class="mt-1 text-slate-700"><strong class="text-[#1677FF]">${esc(c.author)}：</strong>${esc(c.text)}</div>
      </div>
      <span class="text-[11px] text-slate-400 shrink-0">${esc(c.time)}</span>
    </div>
  `).join('') || `<div class="text-center py-6 text-slate-400 text-xs">在任意标志精审抽屉中发送的对话将自动汇总于此</div>`;
}

// =========================================================================
// 10. 视图 6 & 7：Excel 导入对比 (4项防呆) & 动态单标校验器
// =========================================================================
const BAD_PATTERNS = ['停止倚靠', '紧急解说', '形变上理', '改设备', 'sheelchair', 'Emergent Exit', 'No professional doors', 'please contact call', '39.6xmm', '#002d72', '#14377'];

function normalizeRow(raw) {
  const get = (...ks) => {
    for (const k of ks) for (const rk of Object.keys(raw)) if (rk.trim() === k) return String(raw[rk] ?? '').trim();
    return '';
  };
  return {
    id: get('编号', '序号', 'ID', 'id'),
    severity: get('分级', '级别', '严重级') || 'P1',
    status: get('人工复审结论', '处理状态', '复审结论', '状态') || '待复审',
    clientNote: get('客户说明/特例理由', '备注', '复审备注')
  };
}

function handleExcelUpload(e, side) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const wb = XLSX.read(new Uint8Array(ev.target.result), { type: 'array' });
      const sn = wb.SheetNames.find(n => n.includes('明细') || n.includes('清单')) || wb.SheetNames[0];
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { defval: '' }).map(normalizeRow).filter(r => r.id);
      if (!rows.length) { showToast('未解析到有效编号列', 'error'); return; }
      if (side === 'base') {
        cmpState.baseRows = rows;
        document.getElementById('cmp-base-badge').textContent = `${file.name} (${rows.length}条)`;
      } else {
        cmpState.revRows = rows;
        document.getElementById('cmp-rev-badge').textContent = `${file.name} (${rows.length}条)`;
      }
      if (cmpState.revRows) runDiff();
      showToast(`成功载入 ${file.name} (${rows.length}条)`, 'success');
    } catch (_) {
      showToast('Excel 解析失败', 'error');
    }
  };
  reader.readAsArrayBuffer(file);
  e.target.value = '';
}

function loadSimulatedCompare() {
  const sim = state.coreItems.map(i => ({ id: i.id, severity: i.severity, status: i.status, clientNote: i.clientNote || '' }));
  if (sim[0]) Object.assign(sim[0], { status: '确认要改', clientNote: '甲方拍板按 #1E3B73 统改' });
  if (sim[10]) Object.assign(sim[10], { status: '特例放行', clientNote: '' });
  if (sim[25]) Object.assign(sim[25], { status: '确认要改', clientNote: '残留错误 sheelchair 待查' });
  sim.push({ id: 'NEW-01', severity: 'P1', status: '确认要改', clientNote: '甲方新增：出入口增设防滑提示贴' });
  cmpState.revRows = sim;
  document.getElementById('cmp-rev-badge').textContent = `模拟修订版.xlsx (${sim.length}条)`;
  runDiff();
}

function runDiff() {
  const bMap = new Map((cmpState.baseRows || state.coreItems).map(r => [r.id, r]));
  const rMap = new Map((cmpState.revRows || []).map(r => [r.id, r]));
  const ids = Array.from(new Set([...bMap.keys(), ...rMap.keys()]));
  cmpState.results = ids.map(id => {
    const b = bMap.get(id), r = rMap.get(id), risks = [];
    if (r) {
      const sev = r.severity || b?.severity || 'P1';
      if ((sev === 'P0' || sev === 'A') && r.status === '待复审') risks.push('P0/A级必改项仍为“待复审”');
      if (r.status === '特例放行' && !r.clientNote) risks.push('设为“特例放行”但未填理由');
      BAD_PATTERNS.forEach(bp => { if ((r.clientNote || '').includes(bp)) risks.push(`备注仍残留错字「${bp}」`); });
    }
    let type = 'UNCHANGED';
    if (!b && r) { type = 'ADDED'; risks.push('修订表新增条目'); }
    else if (b && !r) type = 'REMOVED';
    else if (b && r && (b.status !== r.status || (b.clientNote || '') !== (r.clientNote || ''))) type = 'CHANGED';
    return { id, type, b, r, risks };
  });
  document.getElementById('cmp-result-box').classList.remove('hidden');
  renderDiffTable();
}

function setCmpFilter(f) {
  cmpState.filter = f;
  renderDiffTable();
}

function renderDiffTable() {
  const res = cmpState.results;
  document.getElementById('cmp-st-all').textContent = res.length;
  document.getElementById('cmp-st-chg').textContent = res.filter(x => x.type === 'CHANGED').length;
  document.getElementById('cmp-st-rsk').textContent = res.filter(x => x.risks.length > 0).length;
  document.getElementById('cmp-st-add').textContent = res.filter(x => x.type === 'ADDED' || x.type === 'REMOVED').length;
  document.getElementById('cmp-st-unc').textContent = res.filter(x => x.type === 'UNCHANGED').length;

  let list = res;
  if (cmpState.filter === 'CHANGED') list = res.filter(x => x.type === 'CHANGED');
  else if (cmpState.filter === 'RISK') list = res.filter(x => x.risks.length > 0);
  else if (cmpState.filter === 'ADDED') list = res.filter(x => x.type === 'ADDED' || x.type === 'REMOVED');
  else if (cmpState.filter === 'UNCHANGED') list = res.filter(x => x.type === 'UNCHANGED');

  document.getElementById('cmp-tbody').innerHTML = list.map(x => {
    const b = x.b || {}, r = x.r || {};
    const stHtml = b.status !== r.status ? `<span class="diff-old">${esc(b.status || '无')}</span> → <span class="diff-new">${esc(r.status || '无')}</span>` : esc(r.status || b.status);
    const ntHtml = (b.clientNote || '') !== (r.clientNote || '') ? `<span class="diff-old">${esc(b.clientNote || '空')}</span> → <span class="diff-new">${esc(r.clientNote || '空')}</span>` : esc(r.clientNote || '-');
    const rkHtml = x.risks.length ? x.risks.map(k => `<div class="text-rose-600 font-medium">⚠ ${esc(k)}</div>`).join('') : `<span class="text-emerald-600">✓ 合规</span>`;
    return `<tr><td class="py-2.5 px-3 font-bold">${esc(x.id)}</td><td class="py-2.5 px-3">${x.type}</td><td class="py-2.5 px-3">${stHtml}</td><td class="py-2.5 px-3">${ntHtml}</td><td class="py-2.5 px-3">${rkHtml}</td></tr>`;
  }).join('');
}

async function syncCompareToWorkbench() {
  if (!cmpState.revRows) return;
  const rMap = new Map(cmpState.revRows.map(r => [r.id, r]));
  let n = 0;
  [...state.coreItems, ...state.ledgerItems].forEach(it => {
    const r = rMap.get(it.id);
    if (r) { it.status = r.status || it.status; it.clientNote = r.clientNote ?? it.clientNote; n++; }
  });
  await persistAndSync('sync_excel_diff');
  refreshAllViews();
  showToast(`已将 ${n} 条 Excel 修订结果写回工作台并自动备份`, 'success');
}

function exportDiffReportExcel() {
  if (!cmpState.results.length) return;
  const wb = XLSX.utils.book_new();
  const rows = cmpState.results.map(x => ({
    '编号': x.id, '变更类型': x.type, '原状态': x.b?.status || '', '新状态': x.r?.status || '',
    '原备注': x.b?.clientNote || '', '新备注': x.r?.clientNote || '', '防呆风险': x.risks.join('；') || '无'
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), '差异对比报告');
  XLSX.writeFile(wb, `青岛地铁标识Excel差异报告_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

// Validator powered dynamically by rulesKb.engineRules
function populateValidatorCategories() {
  const sel = document.getElementById('val-cat');
  if (!sel || !state.rulesKb?.engineRules?.categories) return;
  const cur = sel.value || 'safety-forbid';
  sel.innerHTML = state.rulesKb.engineRules.categories.map(c =>
    `<option value="${esc(c.id)}" ${c.id === cur ? 'selected' : ''}>${esc(c.name)} (${esc(c.pantone)} / ${esc(c.primaryHex)})</option>`
  ).join('');
}

function onValidatorCatChange() {
  const er = state.rulesKb.engineRules;
  const cat = (er.categories || []).find(c => c.id === document.getElementById('val-cat').value);
  if (cat) document.getElementById('val-hex').value = cat.primaryHex;
  runValidator();
}

function runValidator() {
  const er = state.rulesKb?.engineRules;
  if (!er || !er.categories) return;
  const cat = er.categories.find(c => c.id === document.getElementById('val-cat').value) || er.categories[0];
  const name = document.getElementById('val-name').value.trim() || '未命名标志';
  const page = parseInt(document.getElementById('val-page').value, 10) || 1;
  const hex = document.getElementById('val-hex').value.trim().toUpperCase();
  const hex2 = document.getElementById('val-hex2').value.trim().toUpperCase();
  const w = parseFloat(document.getElementById('val-w').value) || 0;
  const h = parseFloat(document.getElementById('val-h').value) || 0;
  const r = parseFloat(document.getElementById('val-r').value) || 0;
  const b = parseFloat(document.getElementById('val-b').value) || 0;
  const cnf = document.getElementById('val-cnf').value.trim();
  const cnh = parseFloat(document.getElementById('val-cnh').value) || 0;
  const enf = document.getElementById('val-enf').value.trim();
  const enh = parseFloat(document.getElementById('val-enh').value) || 0;
  const cnt = document.getElementById('val-cnt').value.trim();
  const ent = document.getElementById('val-ent').value.trim();

  const shortE = Math.min(w, h);
  const { tierName, stdR, stdB } = getExpectedRadiusAndBorder(shortE, er);
  const rLim = er.radiusLimits || { minR: 10, maxR: 30 };
  const bLim = er.borderLimits || { minB: 4, maxB: 40 };
  const typo = er.typography || { cnFonts: ['方正兰亭准黑简体'], enFonts: ['Helvetica', 'Helvetica Bold'], minCnHeightMm: 5, minEnHeightMm: 4 };

  const checks = [
    { ok: hex === cat.primaryHex, tag: 'color', title: `主色核验（准则库最新标准：${cat.pantone} ${cat.primaryHex}）`, detail: hex === cat.primaryHex ? '主色完全合规' : `当前 ${hex} 与准则库 ${cat.name} 主色 ${cat.primaryHex} 不符` },
    { ok: r === stdR && r >= rLim.minR && r <= rLim.maxR, tag: 'radius', title: `圆角 R 核验（短边 ${shortE}mm → ${tierName}，标准 R=${stdR}mm，限值 ${rLim.minR}~${rLim.maxR}mm）`, detail: r === stdR ? '圆角合规' : `当前 R=${r}mm 不符合 ${tierName} R=${stdR}mm` },
    { ok: b === stdB && b >= bLim.minB && b <= bLim.maxB, tag: 'border', title: `白边 B 核验（${tierName} 标准 B=${stdB}mm）`, detail: b === stdB ? '白边合规' : `当前 B=${b}mm 不符合 ${tierName} B=${stdB}mm` },
    { ok: typo.cnFonts.includes(cnf) && typo.enFonts.includes(enf), tag: 'font', title: `字体白名单（允许：${typo.cnFonts.join('/')} & ${typo.enFonts.join('/')}）`, detail: (typo.cnFonts.includes(cnf) && typo.enFonts.includes(enf)) ? '中英文字体均在白名单内' : `当前「${cnf} / ${enf}」不在准则库允许名单中` },
    { ok: cnh >= typo.minCnHeightMm && enh >= typo.minEnHeightMm, tag: 'font', title: `最小字高禁线（中文≥${typo.minCnHeightMm}mm，英文≥${typo.minEnHeightMm}mm）`, detail: (cnh >= typo.minCnHeightMm && enh >= typo.minEnHeightMm) ? '字高合规' : `字高低于最低红线` },
    { ok: !/[。！!]$/.test(cnt) && !/[.!。！，]$/.test(ent), tag: 'content', title: '双语标点规范（短语末尾不加标点）', detail: (!/[。！!]$/.test(cnt) && !/[.!。！，]$/.test(ent)) ? '标点合规' : '短语末尾存在多余标点' }
  ];

  const fails = checks.filter(c => !c.ok);
  const badge = document.getElementById('val-badge');
  badge.textContent = fails.length ? `检出 ${fails.length} 项不合规` : '✓ 全部符合最新准则库标准';
  badge.className = fails.length ? 'text-xs px-2.5 py-1 rounded-full font-semibold bg-rose-50 text-rose-600' : 'text-xs px-2.5 py-1 rounded-full font-semibold bg-emerald-50 text-emerald-700';

  const mockVisual = {
    visualType: fails.length && fails[0].tag === 'radius' ? 'radius' : (fails.length && fails[0].tag === 'border' ? 'border' : 'color'),
    w, h, actualHex: hex, stdHex: cat.primaryHex, actualHex2: hex2, stdHex2: '#FFFFFF',
    actualR: r, stdR, actualB: b, stdB,
    badText: `${cnt} (${hex})`, goodText: `${cnt} (${cat.primaryHex})`
  };
  document.getElementById('val-svg-compare').innerHTML = renderIssueSVG({ visual: mockVisual }, 'drawer');
  document.getElementById('val-rules').innerHTML = checks.map(c => `
    <div class="p-2.5 rounded-xl border ${c.ok ? 'border-slate-100 bg-slate-50/50' : 'border-rose-200 bg-rose-50/40'} flex items-start gap-2">
      <span class="font-bold ${c.ok ? 'text-emerald-600' : 'text-rose-600'}">${c.ok ? '✓' : '✕'}</span>
      <div><div class="font-semibold text-slate-800">${esc(c.title)}</div><div class="text-slate-500">${esc(c.detail)}</div></div>
    </div>
  `).join('');

  lastValResult = { name, page, cat, hex, w, h, r, b, stdR, stdB, fails, mockVisual };
}

async function addValidatorToAudit() {
  if (!lastValResult) return;
  const v = lastValResult;
  const newId = `V-${String(state.coreItems.filter(i => i.id.startsWith('V-')).length + 1).padStart(2, '0')}`;
  state.coreItems.unshift({
    id: newId,
    severity: v.fails.length ? 'P0' : 'P2',
    ledgerGrade: v.fails.length ? 'A' : 'C',
    tags: v.fails.length ? Array.from(new Set(v.fails.map(f => f.tag))) : ['content'],
    albumPage: v.page,
    albumPageLabel: `图册 P${v.page} (校验器录入)`,
    relatedPages: [v.page],
    signName: v.name,
    category: v.cat.name,
    stdPage: v.cat.stdPage || 11,
    stdPageLabel: `规程 ${v.cat.clause}`,
    stdClause: v.cat.clause,
    albumActual: `尺寸 ${v.w}×${v.h}mm，主色 ${v.hex}，R=${v.r}mm，B=${v.b}mm`,
    stdRule: `${v.cat.name}主色 ${v.cat.primaryHex}，R=${v.stdR}mm，B=${v.stdB}mm`,
    whyModify: v.fails.map(f => f.detail).join('；') || '人工录入复核项',
    fixAction: `调整主色为 ${v.cat.primaryHex}，R=${v.stdR}mm，B=${v.stdB}mm`,
    visual: v.mockVisual,
    iconUrl: `assets/icons/p${Math.min(171, Math.max(1, v.page))}.webp`,
    albumImgUrl: `assets/album/p${Math.min(171, Math.max(1, v.page))}.webp`,
    stdImgUrl: `assets/std/p${v.cat.stdPage || 11}.webp`,
    fullBboxes: [],
    iconBboxes: [],
    status: '确认要改',
    includeInClientReport: true,
    clientNote: `由 ${getActorDisplay()} 通过校验器添加`,
    comments: []
  });
  await persistAndSync('add_from_validator');
  showToast(`已将 ${newId} 加入核心审核清单`, 'success');
}

// =========================================================================
// 11. 视图 8：客户交付 Word + 6-Sheet 全量 Excel 导出 (含甲乙沟通记录与295台账)
// =========================================================================
function getExportTargetItems() {
  const scope = document.getElementById('exp-scope')?.value || 'CLIENT_REC';
  if (scope === 'CLIENT_REC') return state.coreItems.filter(i => !isItemResolvedOrExempt(i));
  if (scope === 'ALL_CORE') return state.coreItems;
  return [...state.coreItems, ...state.ledgerItems];
}

function renderExportSummary() {
  const target = getExportTargetItems();
  const el = document.getElementById('exp-scope-count');
  if (el) el.textContent = `预计导出 ${target.length} 条`;
}

function exportClientWord() {
  const list = getExportTargetItems();
  const today = new Date().toISOString().slice(0, 10);
  const resolvedCnt = state.coreItems.filter(i => i.status === '已解决').length;

  const fbRows = (state.partyAFeedbacks || []).map((f, i) => `
    <tr>
      <td style="text-align:center;">${i + 1}</td>
      <td><strong>${esc(f.id)}</strong><br/>${esc(f.type)}</td>
      <td>${esc(f.author)}</td>
      <td>${esc(f.pageRef || '-')} ${esc(f.targetId || '')}</td>
      <td>${esc(f.content)}</td>
      <td><strong>${esc(f.partyBStatus)}</strong><br/>${esc(f.partyBReply || '')}</td>
    </tr>
  `).join('');

  const rowsHtml = list.map((it, idx) => {
    const chatStr = (it.comments || []).map(c => `[${esc(c.author)}] ${esc(c.text)}`).join('<br/>');
    return `
      <tr>
        <td style="text-align:center;font-weight:bold;">${idx + 1}</td>
        <td style="font-weight:bold;">${esc(it.id)}<br/>[${esc(it.severity)}]</td>
        <td><strong>${esc(it.signName)}</strong><br/><span style="color:#666;">${esc(it.albumPageLabel)}</span></td>
        <td>${esc(it.albumActual)}</td>
        <td><strong>${esc(it.stdPageLabel)}</strong> (${esc(it.stdClause)})<br/>${esc(it.stdRule)}</td>
        <td>${esc(it.whyModify)}</td>
        <td style="color:#166534;font-weight:bold;">${esc(it.fixAction)}</td>
        <td><strong>${esc(it.status)}</strong>${it.clientNote ? '<br/>备注：' + esc(it.clientNote) : ''}${chatStr ? '<br/><span style="color:#1677FF;">' + chatStr + '</span>' : ''}</td>
      </tr>
    `;
  }).join('');

  const docHtml = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
    <head><meta charset="utf-8"><title>青岛地铁贴附式标识图册审核与甲乙协同确认报告</title>
    <style>
      @page { size: A4 landscape; margin: 1.4cm; }
      body { font-family: "Microsoft YaHei", "SimSun", sans-serif; font-size: 9.5pt; color: #1E293B; }
      .cover { text-align: center; padding: 70px 20px; page-break-after: always; border: 2px solid #1677FF; }
      h1 { font-size: 22pt; color: #0F2D34; }
      h2 { font-size: 13pt; color: #1677FF; border-bottom: 2px solid #1677FF; padding-bottom: 4px; margin-top: 18px; }
      table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 8.5pt; }
      th { background: #1677FF; color: #FFFFFF; padding: 5px; border: 1px solid #CBD5E1; text-align: left; }
      td { padding: 5px; border: 1px solid #CBD5E1; vertical-align: top; line-height: 1.4; }
    </style></head>
    <body>
      <div class="cover">
        <p style="font-size:12pt;color:#1677FF;font-weight:bold;">QINGDAO METRO · 标准化合规审查与甲乙协同定稿件</p>
        <h1>青岛地铁城市轨道交通车站和车辆贴附式标识图册<br/>合规审核、甲方意见与整改核销报告</h1>
        <p>审查依据：《城市轨道交通车站和车辆贴附式标识技术规程》（Q/QD I-ZG-102013J-2026）</p>
        <p>核心精审总计：${state.coreItems.length} 项（已解决核销 ${resolvedCnt} 项）｜ 全量逐页校对台账：${state.ledgerItems.length} 项 ｜ 甲方指导意见：${state.partyAFeedbacks.length} 条</p>
        <p style="margin-top:40px;color:#64748B;">导出日期：${today}</p>
      </div>
      <h2>一、甲方指导意见与乙方整改落实闭环表</h2>
      <table>
        <thead><tr><th style="width:4%;">序</th><th style="width:12%;">意见编号/类型</th><th style="width:12%;">提出人</th><th style="width:12%;">关联页码/编号</th><th style="width:32%;">甲方意见内容</th><th style="width:28%;">乙方处理状态与修改记录</th></tr></thead>
        <tbody>${fbRows}</tbody>
      </table>
      <h2>二、双源对照审核与复检核销明细表（共 ${list.length} 项）</h2>
      <table>
        <thead><tr><th style="width:4%;">序</th><th style="width:8%;">编号</th><th style="width:12%;">标志与页码</th><th style="width:14%;">图册问题现状</th><th style="width:16%;">规程依据与要求</th><th style="width:15%;">错因解析</th><th style="width:15%;">具体修改方案</th><th style="width:16%;">当前状态与甲乙沟通记录</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <h2>三、甲乙双方签字确认栏</h2>
      <table><tr><td style="width:33%;height:60px;"><strong>乙方编校/设计负责人签字：</strong><br/><br/>日期：</td><td style="width:33%;height:60px;"><strong>甲方项目负责人确认：</strong><br/><br/>日期：</td><td style="width:34%;height:60px;"><strong>青岛地铁标准化室审批：</strong><br/><br/>日期：</td></tr></table>
    </body></html>
  `;
  downloadBlob('\uFEFF' + docHtml, `青岛地铁贴附式标识审核与甲乙协同报告_${today}.doc`, 'application/msword;charset=utf-8');
  showToast('已导出含甲乙沟通记录的客户汇报版 Word (.doc)', 'success');
}

function exportFullExcel() {
  if (typeof XLSX === 'undefined') return;
  const mapItem = it => ({
    '编号': it.id,
    '分级': it.severity,
    '台账级别': it.ledgerGrade || '',
    '检查维度': it.checkDim || (it.tags || []).join(','),
    '图册页码': it.albumPageLabel,
    '标志名称': it.signName,
    '所属分类': it.fullCategory || it.category,
    '规程条款': it.stdClause,
    '规程要求': it.stdRule,
    '图册现状': it.albumActual,
    '错因解析': it.whyModify,
    '修改方案': it.fixAction,
    '当前状态': it.status,
    '甲方拍板结论': it.partyADecision || '',
    '乙方整改备注': it.clientNote || '',
    '甲乙沟通留言': (it.comments || []).map(c => `${c.author}:${c.text}`).join(' | ')
  });

  const wb = XLSX.utils.book_new();
  const summary = [
    { '统计项': '核心精审总条目', '数量': state.coreItems.length },
    { '统计项': '核心已解决条目', '数量': state.coreItems.filter(i => i.status === '已解决').length },
    { '统计项': '全量逐页校对台账条目', '数量': state.ledgerItems.length },
    { '统计项': '台账已解决条目', '数量': state.ledgerItems.filter(i => i.status === '已解决').length },
    { '统计项': '甲方意见单总数', '数量': state.partyAFeedbacks.length }
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), '1_审核与核销总览');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(state.coreItems.filter(i => i.severity === '冲突').map(mapItem)), '2_标准内部冲突拍板');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(state.coreItems.map(mapItem)), '3_核心精审明细(70条)');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(state.ledgerItems.map(mapItem)), '4_全量逐页校对台账(295条)');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((state.partyAFeedbacks || []).map(f => ({
    '意见编号': f.id, '提出人': f.author, '意见类别': f.type, '关联页码': f.pageRef,
    '关联编号': f.targetId, '甲方意见内容': f.content, '乙方处理状态': f.partyBStatus, '乙方修改记录': f.partyBReply, '提交时间': f.createdAt
  }))), '5_甲方意见与乙方记录');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([...state.coreItems, ...state.ledgerItems].filter(i => i.status === '特例放行').map(mapItem)), '6_特例放行白名单');

  XLSX.writeFile(wb, `青岛地铁贴附式标识全量审核与协同总表_${new Date().toISOString().slice(0, 10)}.xlsx`);
  showToast('已导出 6 工作表全量 Excel（含 70 核心项 + 295 逐页台账 + 甲乙沟通表）', 'success');
}

function exportCollabExcel() {
  if (typeof XLSX === 'undefined') return;
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((state.partyAFeedbacks || []).map(f => ({
    '编号': f.id, '提出人': f.author, '类型': f.type, '关联页码': f.pageRef, '关联问题': f.targetId,
    '甲方指导意见': f.content, '乙方状态': f.partyBStatus, '乙方修改记录': f.partyBReply, '时间': f.createdAt
  }))), '甲方意见与乙方整改台账');
  XLSX.writeFile(wb, `青岛地铁甲乙沟通与整改台账_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

async function confirmReset() {
  localStorage.removeItem(LOCAL_STORAGE_KEY);
  document.getElementById('reset-modal').classList.add('hidden');
  const [cRes, lRes, rRes] = await Promise.all([
    fetch('data/core_items.json'),
    fetch('data/ledger_items.json'),
    fetch('data/rules_kb.json')
  ]);
  state.coreItems = await cRes.json();
  state.ledgerItems = await lRes.json();
  state.rulesKb = await rRes.json();
  await persistAndSync('reset_baseline');
  refreshAllViews();
  showToast('已重置回初始双源基准状态');
}

function downloadBlob(content, filename, mime) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: mime }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

// 抽屉快捷键支持
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!document.getElementById('img-lightbox').classList.contains('hidden')) { closeLightbox(); return; }
    if (currentDrawerRef) closeDrawer();
    return;
  }
  if (!currentDrawerRef) return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'j') stepDrawer(1);
  else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'k') stepDrawer(-1);
});

window.addEventListener('DOMContentLoaded', initApp);
