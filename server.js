const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = parseInt(process.env.PORT || '8080', 10);
const HOST = process.env.K_SERVICE || process.env.BIND_ALL ? '0.0.0.0' : '127.0.0.1';

const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(PUBLIC_DIR, 'data');
const STORE_DIR = path.join(__dirname, 'data_store');
const BACKUP_DIR = path.join(__dirname, 'backups');

for (const dir of [STORE_DIR, BACKUP_DIR]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

const STATE_FILE = path.join(STORE_DIR, 'workbench_state.json');

app.use(express.json({ limit: '35mb' }));
app.use(express.static(PUBLIC_DIR));

function readJsonSafe(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    }
  } catch (err) {
    console.error('Failed reading JSON:', filePath, err.message);
  }
  return fallback;
}

function loadInitialState() {
  const existing = readJsonSafe(STATE_FILE, null);
  if (existing && Array.isArray(existing.coreItems) && existing.rulesKb) {
    return existing;
  }
  const coreItems = readJsonSafe(path.join(DATA_DIR, 'core_items.json'), []);
  const ledgerItems = readJsonSafe(path.join(DATA_DIR, 'ledger_items.json'), []);
  const rulesKb = readJsonSafe(path.join(DATA_DIR, 'rules_kb.json'), {});
  const initial = {
    version: '3.0.0',
    updatedAt: new Date().toISOString(),
    revision: 1,
    coreItems,
    ledgerItems,
    rulesKb,
    partyAFeedbacks: [
      {
        id: 'FB-001',
        author: '标准化室（示例引导）',
        dept: '青岛地铁集团标准化室',
        role: '甲方',
        type: '冲突拍板提醒',
        targetId: 'S-01',
        pageRef: 'P16 / P100-120',
        content: '请设计团队优先核对 9 项标准内部色值与白边档位冲突，甲方可在此窗口一键拍板定稿，系统将自动联动更新规程准则库。',
        partyBStatus: '处理中',
        partyBReply: '已收到，待甲方确认唯一潘通对应 HEX 后立即全册统改并导入新图册自动核销。',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
    ],
    inspectionRuns: [
      {
        id: 'RUN-BASE-1126',
        versionName: 'v1.0 · 1126初始送审图册基准检查',
        fileName: '青岛地铁贴附式服务标志图册1126_compressed.pdf',
        inspectedAt: new Date().toISOString(),
        actor: '系统基线引擎',
        summary: {
          pagesScanned: 171,
          templatesChecked: 112,
          coreOpen: coreItems.length,
          ledgerOpen: ledgerItems.length,
          newlyResolved: 0,
          newlyFound: 0,
          allClear: false
        },
        note: '基于 Q/QD I-ZG-102013J-2026《技术规程》完成双源基准校对（含精审问题库与 295 条逐页台账）。'
      }
    ]
  };
  fs.writeFileSync(STATE_FILE, JSON.stringify(initial, null, 2), 'utf-8');
  writeBackupSnapshot(initial, 'init_baseline');
  return initial;
}

function writeBackupSnapshot(stateObj, reason = 'auto') {
  try {
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const latestPath = path.join(BACKUP_DIR, 'latest_full_backup.json');
    const snapPath = path.join(BACKUP_DIR, `backup_${ts}_${reason}.json`);
    const payload = JSON.stringify(stateObj, null, 2);
    fs.writeFileSync(latestPath, payload, 'utf-8');
    fs.writeFileSync(snapPath, payload, 'utf-8');

    // Prune older snapshots beyond 30 files to keep disk tidy
    const files = fs.readdirSync(BACKUP_DIR)
      .filter(f => f.startsWith('backup_') && f.endsWith('.json'))
      .sort();
    while (files.length > 30) {
      const oldest = files.shift();
      fs.unlinkSync(path.join(BACKUP_DIR, oldest));
    }
  } catch (err) {
    console.error('Backup write error:', err.message);
  }
}

let appState = null;
function getState() {
  if (!appState) appState = loadInitialState();
  return appState;
}

// SSE connected clients for real-time Party A <-> Party B sync
const sseClients = new Set();
function broadcastUpdate(eventType, meta = {}) {
  const st = getState();
  const msg = `data: ${JSON.stringify({ type: eventType, revision: st.revision, updatedAt: st.updatedAt, meta })}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(msg);
    } catch (_) {
      sseClients.delete(res);
    }
  }
}

function persistState(reason = 'update', meta = {}) {
  const st = getState();
  st.revision = (st.revision || 1) + 1;
  st.updatedAt = new Date().toISOString();
  fs.writeFileSync(STATE_FILE, JSON.stringify(st, null, 2), 'utf-8');
  writeBackupSnapshot(st, reason);
  broadcastUpdate(reason, meta);
  return st;
}

app.get('/api/health', (req, res) => {
  const st = getState();
  res.json({ ok: true, revision: st.revision, updatedAt: st.updatedAt });
});

app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  const st = getState();
  res.write(`data: ${JSON.stringify({ type: 'connected', revision: st.revision, updatedAt: st.updatedAt })}\n\n`);
  sseClients.add(res);
  req.on('close', () => sseClients.delete(res));
});

app.get('/api/state', (req, res) => {
  res.json(getState());
});

// Sync full or partial state update (item status, comments, feedback, rules, inspection results)
app.post('/api/sync', (req, res) => {
  const st = getState();
  const body = req.body || {};
  const reason = body.reason || 'sync';

  if (Array.isArray(body.coreItems)) st.coreItems = body.coreItems;
  if (Array.isArray(body.ledgerItems)) st.ledgerItems = body.ledgerItems;
  if (body.rulesKb && typeof body.rulesKb === 'object') st.rulesKb = body.rulesKb;
  if (Array.isArray(body.partyAFeedbacks)) st.partyAFeedbacks = body.partyAFeedbacks;
  if (Array.isArray(body.inspectionRuns)) st.inspectionRuns = body.inspectionRuns;

  persistState(reason, { actor: body.actor || '' });
  res.json({ ok: true, revision: st.revision, updatedAt: st.updatedAt });
});

// List & download local server disk backups
app.get('/api/backups', (req, res) => {
  try {
    const files = fs.readdirSync(BACKUP_DIR)
      .filter(f => f.endsWith('.json'))
      .map(f => {
        const stat = fs.statSync(path.join(BACKUP_DIR, f));
        return { name: f, sizeBytes: stat.size, mtime: stat.mtime.toISOString() };
      })
      .sort((a, b) => b.mtime.localeCompare(a.mtime));
    res.json({ ok: true, backupDir: BACKUP_DIR, files });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/backups/create', (req, res) => {
  const st = getState();
  const tag = (req.body?.tag || 'manual').replace(/[^a-zA-Z0-9_-]/g, '');
  writeBackupSnapshot(st, tag || 'manual');
  res.json({ ok: true, backupDir: BACKUP_DIR, updatedAt: st.updatedAt });
});

app.get('/api/backups/download/:name', (req, res) => {
  const safeName = path.basename(req.params.name);
  const target = path.join(BACKUP_DIR, safeName);
  if (!fs.existsSync(target)) return res.status(404).send('Backup not found');
  res.download(target, safeName);
});

app.listen(PORT, HOST, () => {
  console.log(`Server listening at http://localhost:${PORT}`);
});
