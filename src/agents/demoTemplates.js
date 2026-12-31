/**
 * Built-in interactive demo applications used ONLY when no LLM API key is configured.
 * Every template integrates with window.AtomsDB for real server-side persistence.
 */

function buildExpenseTrackerTemplate(isDark = false) {
  const themeVars = isDark
    ? `--bg:#0f172a;--card:#1e293b;--text:#f8fafc;--muted:#94a3b8;--border:#334155;--accent:#6366f1;--accent-soft:rgba(99,102,241,0.16);`
    : `--bg:#f8fafc;--card:#ffffff;--text:#0f172a;--muted:#64748b;--border:#e2e8f0;--accent:#4f46e5;--accent-soft:#eef2ff;`;

  return {
    appTitle: '极简收支记账本',
    summary: isDark
      ? '已为「极简收支记账本」切换为深色主题，保留全部收支记录、分类统计与云端持久化能力。'
      : '已生成「极简收支记账本」，支持新增收入/支出、分类筛选、实时结余统计、CSV 导出与云端持久化保存。',
    prd: `### 产品目标\n帮助个人快速记录日常收入与支出，实时掌握月度结余与消费结构。\n\n### 核心功能\n- 顶部总收入、总支出、净结余三指标统计卡片\n- 快速记账表单（类型、金额、分类、备注、日期）\n- 按收支类型筛选与关键词搜索\n- 分类支出占比可视化进度条与一键导出 CSV\n- 接入 \`AtomsDB\` 自动云端保存，刷新页面数据不丢失`,
    architecture: `### 前端架构\n- **视图层**：顶部 KPI 栏 + 左侧记账表单 & 分类占比 + 右侧流水明细列表\n- **状态管理**：集中式 \`state\` 对象驱动重渲染，所有文本均做 XSS 转义\n- **持久化键**：\`ledger_records\` 存储全量账目数组`,
    storageKeys: ['ledger_records'],
    files: {
      'index.html': `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>极简收支记账本</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <div class="container">
    <header class="header">
      <div>
        <h1>极简收支记账本</h1>
        <p class="subtitle">所有账目实时保存到云端数据库，刷新不丢失</p>
      </div>
      <button id="exportBtn" class="btn-secondary">导出 CSV</button>
    </header>

    <section class="kpi-grid">
      <div class="card kpi">
        <span class="label">净结余</span>
        <strong id="kpiBalance" class="value">¥0.00</strong>
      </div>
      <div class="card kpi">
        <span class="label">总收入</span>
        <strong id="kpiIncome" class="value income">+¥0.00</strong>
      </div>
      <div class="card kpi">
        <span class="label">总支出</span>
        <strong id="kpiExpense" class="value expense">-¥0.00</strong>
      </div>
    </section>

    <main class="layout">
      <aside class="left-col">
        <form id="recordForm" class="card form-card">
          <h2>记一笔</h2>
          <div class="seg-control">
            <button type="button" class="seg active" data-type="expense">支出</button>
            <button type="button" class="seg" data-type="income">收入</button>
          </div>
          <label>金额 (¥)
            <input id="amountInput" type="number" step="0.01" min="0.01" placeholder="例如 38.50" required />
          </label>
          <label>分类
            <select id="categoryInput">
              <option value="餐饮">餐饮美食</option>
              <option value="交通">交通出行</option>
              <option value="住房">住房水电</option>
              <option value="购物">日用购物</option>
              <option value="娱乐">休闲娱乐</option>
              <option value="工资">工资奖金</option>
              <option value="其他">其他</option>
            </select>
          </label>
          <label>备注
            <input id="noteInput" type="text" placeholder="写点说明，如：午饭 / 地铁" maxlength="40" />
          </label>
          <label>日期
            <input id="dateInput" type="date" required />
          </label>
          <button type="submit" class="btn-primary">保存账目</button>
        </form>

        <div class="card breakdown-card">
          <h2>支出结构</h2>
          <div id="categoryBars" class="bars"></div>
        </div>
      </aside>

      <section class="card list-card">
        <div class="list-toolbar">
          <div class="tabs">
            <button class="tab active" data-filter="all">全部</button>
            <button class="tab" data-filter="expense">支出</button>
            <button class="tab" data-filter="income">收入</button>
          </div>
          <input id="searchInput" class="search" type="search" placeholder="搜索备注或分类..." />
        </div>
        <div id="recordList" class="record-list"></div>
      </section>
    </main>
  </div>
  <div id="toast" class="toast"></div>
  <script src="app.js"></script>
</body>
</html>`,
      'styles.css': `:root { ${themeVars} --green:#10b981; --red:#ef4444; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--text); padding: 24px 16px; line-height: 1.5; }
.container { max-width: 1020px; margin: 0 auto; }
.header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; gap: 12px; }
h1 { font-size: 22px; font-weight: 700; }
h2 { font-size: 15px; font-weight: 600; margin-bottom: 14px; }
.subtitle { font-size: 13px; color: var(--muted); }
.card { background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 18px; box-shadow: 0 1px 3px rgba(0,0,0,0.04); }
.kpi-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-bottom: 18px; }
.kpi .label { font-size: 12px; color: var(--muted); display: block; margin-bottom: 6px; }
.kpi .value { font-size: 24px; font-weight: 700; }
.value.income { color: var(--green); }
.value.expense { color: var(--red); }
.layout { display: grid; grid-template-columns: 320px 1fr; gap: 18px; align-items: start; }
.left-col { display: flex; flex-direction: column; gap: 16px; }
.form-card { display: flex; flex-direction: column; gap: 12px; }
.form-card label { display: flex; flex-direction: column; gap: 5px; font-size: 12px; color: var(--muted); }
.form-card input, .form-card select, .search { background: var(--bg); color: var(--text); border: 1px solid var(--border); border-radius: 9px; padding: 9px 11px; font-size: 14px; outline: none; }
.form-card input:focus, .form-card select:focus, .search:focus { border-color: var(--accent); }
.seg-control { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; background: var(--bg); padding: 4px; border-radius: 10px; }
.seg { border: none; background: transparent; color: var(--muted); padding: 7px; border-radius: 7px; cursor: pointer; font-weight: 600; }
.seg.active { background: var(--accent); color: #fff; }
.btn-primary { background: var(--accent); color: #fff; border: none; border-radius: 10px; padding: 10px 14px; font-size: 14px; font-weight: 600; cursor: pointer; }
.btn-primary:hover { opacity: 0.92; }
.btn-secondary { background: var(--card); color: var(--text); border: 1px solid var(--border); border-radius: 9px; padding: 8px 14px; font-size: 13px; font-weight: 500; cursor: pointer; }
.list-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 14px; flex-wrap: wrap; }
.tabs { display: flex; gap: 6px; }
.tab { border: 1px solid var(--border); background: transparent; color: var(--muted); padding: 5px 12px; border-radius: 99px; font-size: 13px; cursor: pointer; }
.tab.active { background: var(--accent-soft); color: var(--accent); border-color: var(--accent); font-weight: 600; }
.record-list { display: flex; flex-direction: column; gap: 10px; }
.record-item { display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; border: 1px solid var(--border); border-radius: 11px; background: var(--bg); }
.record-left { display: flex; align-items: center; gap: 12px; }
.badge { padding: 4px 9px; border-radius: 7px; font-size: 12px; font-weight: 600; background: var(--accent-soft); color: var(--accent); }
.record-note { font-size: 14px; font-weight: 500; }
.record-date { font-size: 12px; color: var(--muted); }
.record-right { display: flex; align-items: center; gap: 12px; }
.amount { font-weight: 700; font-size: 15px; }
.amount.income { color: var(--green); }
.amount.expense { color: var(--red); }
.del-btn { border: none; background: transparent; color: var(--muted); cursor: pointer; font-size: 13px; padding: 4px 6px; border-radius: 6px; }
.del-btn:hover { color: var(--red); background: rgba(239,68,68,0.1); }
.bars { display: flex; flex-direction: column; gap: 10px; }
.bar-row { display: flex; flex-direction: column; gap: 4px; font-size: 12px; }
.bar-meta { display: flex; justify-content: space-between; color: var(--muted); }
.bar-track { height: 7px; border-radius: 99px; background: var(--bg); overflow: hidden; }
.bar-fill { height: 100%; background: var(--accent); border-radius: 99px; }
.empty { text-align: center; padding: 36px 12px; color: var(--muted); font-size: 14px; }
.toast { position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%) translateY(20px); background: #0f172a; color: #fff; padding: 8px 16px; border-radius: 99px; font-size: 13px; opacity: 0; transition: all 0.2s; pointer-events: none; }
.toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }
@media (max-width: 780px) { .layout { grid-template-columns: 1fr; } .kpi-grid { grid-template-columns: 1fr; } }`,
      'app.js': `const STORAGE_KEY = 'ledger_records';
const DEFAULT_RECORDS = [
  { id: 'r1', type: 'income', amount: 18500, category: '工资', note: '月度薪资入账', date: new Date().toISOString().slice(0, 10) },
  { id: 'r2', type: 'expense', amount: 42.5, category: '餐饮', note: '团队午餐', date: new Date().toISOString().slice(0, 10) },
  { id: 'r3', type: 'expense', amount: 3200, category: '住房', note: '本月房租', date: new Date().toISOString().slice(0, 10) },
  { id: 'r4', type: 'expense', amount: 168, category: '交通', note: '地铁月卡充值', date: new Date().toISOString().slice(0, 10) }
];

let state = { records: [], type: 'expense', filter: 'all', query: '' };

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (m) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2000);
}

async function saveRecords() {
  await window.AtomsDB.set(STORAGE_KEY, state.records);
}

function render() {
  const income = state.records.filter(r => r.type === 'income').reduce((s, r) => s + Number(r.amount), 0);
  const expense = state.records.filter(r => r.type === 'expense').reduce((s, r) => s + Number(r.amount), 0);
  document.getElementById('kpiIncome').textContent = '+¥' + income.toFixed(2);
  document.getElementById('kpiExpense').textContent = '-¥' + expense.toFixed(2);
  document.getElementById('kpiBalance').textContent = '¥' + (income - expense).toFixed(2);

  // Category breakdown
  const catMap = {};
  state.records.filter(r => r.type === 'expense').forEach(r => {
    catMap[r.category] = (catMap[r.category] || 0) + Number(r.amount);
  });
  const barsEl = document.getElementById('categoryBars');
  const entries = Object.entries(catMap).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) {
    barsEl.innerHTML = '<div class="empty">暂无支出数据</div>';
  } else {
    barsEl.innerHTML = entries.map(([cat, val]) => {
      const pct = expense > 0 ? Math.round((val / expense) * 100) : 0;
      return \`<div class="bar-row"><div class="bar-meta"><span>\${escapeHtml(cat)}</span><span>¥\${val.toFixed(2)} (\${pct}%)</span></div><div class="bar-track"><div class="bar-fill" style="width:\${pct}%"></div></div></div>\`;
    }).join('');
  }

  // Filtered list
  const q = state.query.trim().toLowerCase();
  const filtered = state.records.filter(r => {
    if (state.filter !== 'all' && r.type !== state.filter) return false;
    if (q && !r.category.toLowerCase().includes(q) && !(r.note || '').toLowerCase().includes(q)) return false;
    return true;
  });

  const listEl = document.getElementById('recordList');
  if (filtered.length === 0) {
    listEl.innerHTML = '<div class="empty">暂无匹配账目，在左侧记一笔吧</div>';
    return;
  }

  listEl.innerHTML = filtered.map(r => \`
    <div class="record-item">
      <div class="record-left">
        <span class="badge">\${escapeHtml(r.category)}</span>
        <div>
          <div class="record-note">\${escapeHtml(r.note || r.category)}</div>
          <div class="record-date">\${escapeHtml(r.date)}</div>
        </div>
      </div>
      <div class="record-right">
        <span class="amount \${r.type}">\${r.type === 'income' ? '+' : '-'}¥\${Number(r.amount).toFixed(2)}</span>
        <button class="del-btn" data-id="\${escapeHtml(r.id)}">删除</button>
      </div>
    </div>\`).join('');
}

async function init() {
  document.getElementById('dateInput').value = new Date().toISOString().slice(0, 10);
  const saved = await window.AtomsDB.get(STORAGE_KEY, null);
  if (Array.isArray(saved)) {
    state.records = saved;
  } else {
    state.records = DEFAULT_RECORDS;
    await saveRecords();
  }
  render();

  document.querySelectorAll('.seg').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.seg').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.type = btn.dataset.type;
    });
  });

  document.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.filter = btn.dataset.filter;
      render();
    });
  });

  document.getElementById('searchInput').addEventListener('input', (e) => {
    state.query = e.target.value;
    render();
  });

  document.getElementById('recordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = parseFloat(document.getElementById('amountInput').value);
    if (!amount || amount <= 0) return;
    const item = {
      id: 'r_' + Date.now(),
      type: state.type,
      amount,
      category: document.getElementById('categoryInput').value,
      note: document.getElementById('noteInput').value.trim(),
      date: document.getElementById('dateInput').value
    };
    state.records.unshift(item);
    await saveRecords();
    document.getElementById('amountInput').value = '';
    document.getElementById('noteInput').value = '';
    render();
    showToast('已保存到云端');
  });

  document.getElementById('recordList').addEventListener('click', async (e) => {
    const btn = e.target.closest('.del-btn');
    if (!btn) return;
    state.records = state.records.filter(r => r.id !== btn.dataset.id);
    await saveRecords();
    render();
    showToast('已删除');
  });

  document.getElementById('exportBtn').addEventListener('click', () => {
    const rows = [['日期','类型','分类','金额','备注'], ...state.records.map(r => [r.date, r.type === 'income' ? '收入' : '支出', r.category, r.amount, r.note || ''])];
    const csv = '\\uFEFF' + rows.map(row => row.map(cell => '"' + String(cell).replace(/"/g, '""') + '"').join(',')).join('\\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'ledger-export.csv';
    a.click();
    showToast('已导出 CSV');
  });
}

init();`,
    },
  };
}

function buildKanbanTemplate(isDark = false) {
  const themeVars = isDark
    ? `--bg:#0b1120;--col:#111827;--card:#1f2937;--text:#f9fafb;--muted:#9ca3af;--border:#374151;--accent:#3b82f6;`
    : `--bg:#f1f5f9;--col:#e2e8f0;--card:#ffffff;--text:#0f172a;--muted:#64748b;--border:#cbd5e1;--accent:#2563eb;`;

  return {
    appTitle: '敏捷任务看板',
    summary: isDark
      ? '已为「敏捷任务看板」切换至深色视觉风格，保留拖拽/状态流转、优先级筛选与云端持久化。'
      : '已生成「敏捷任务看板」，支持待办/进行中/已完成三列流转、优先级标签、搜索过滤与云端持久化。',
    prd: `### 产品目标\n为个人与小团队提供直观的三列敏捷看板，追踪任务进度并持久化状态。\n\n### 核心功能\n- 待办 / 进行中 / 已完成 三列任务看板\n- 新增任务（标题、优先级、标签）与一键流转状态\n- 支持原生 HTML5 拖拽跨列移动任务\n- 按优先级过滤与实时进度统计\n- 自动通过 \`AtomsDB\` 持久化看板数据`,
    architecture: `### 前端架构\n- **视图层**：顶部进度条 + 快速创建栏 + 三列响应式看板\n- **交互**：支持按钮流转与拖拽移动双模式，移动端同样顺手\n- **持久化键**：\`kanban_tasks\``,
    storageKeys: ['kanban_tasks'],
    files: {
      'index.html': `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>敏捷任务看板</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <div class="app">
    <header class="topbar">
      <div>
        <h1>敏捷任务看板</h1>
        <p id="progressText" class="muted">加载中...</p>
      </div>
      <div class="filters">
        <select id="priorityFilter">
          <option value="all">全部优先级</option>
          <option value="high">高优先级</option>
          <option value="medium">中优先级</option>
          <option value="low">低优先级</option>
        </select>
      </div>
    </header>

    <form id="addForm" class="add-bar">
      <input id="titleInput" type="text" placeholder="输入新任务标题，回车快速创建..." required maxlength="80" />
      <select id="priorityInput">
        <option value="high">高优先级</option>
        <option value="medium" selected>中优先级</option>
        <option value="low">低优先级</option>
      </select>
      <input id="tagInput" type="text" placeholder="标签（如：前端）" maxlength="16" />
      <button type="submit">添加任务</button>
    </form>

    <main class="board">
      <section class="column" data-status="todo">
        <div class="col-header"><span>待办</span><span class="count" id="count-todo">0</span></div>
        <div class="col-body" id="col-todo"></div>
      </section>
      <section class="column" data-status="doing">
        <div class="col-header"><span>进行中</span><span class="count" id="count-doing">0</span></div>
        <div class="col-body" id="col-doing"></div>
      </section>
      <section class="column" data-status="done">
        <div class="col-header"><span>已完成</span><span class="count" id="count-done">0</span></div>
        <div class="col-body" id="col-done"></div>
      </section>
    </main>
  </div>
  <script src="app.js"></script>
</body>
</html>`,
      'styles.css': `:root { ${themeVars} }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: var(--bg); color: var(--text); padding: 20px; }
.app { max-width: 1120px; margin: 0 auto; }
.topbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; gap: 12px; }
h1 { font-size: 21px; font-weight: 700; }
.muted { font-size: 13px; color: var(--muted); }
.add-bar { display: grid; grid-template-columns: 1fr 120px 130px 110px; gap: 10px; margin-bottom: 18px; }
input, select { background: var(--card); color: var(--text); border: 1px solid var(--border); border-radius: 10px; padding: 9px 12px; font-size: 14px; outline: none; }
button { background: var(--accent); color: #fff; border: none; border-radius: 10px; padding: 9px 14px; font-weight: 600; cursor: pointer; }
.board { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
.column { background: var(--col); border-radius: 14px; padding: 12px; min-height: 420px; display: flex; flex-direction: column; }
.col-header { display: flex; justify-content: space-between; align-items: center; font-weight: 700; font-size: 14px; margin-bottom: 12px; padding: 0 4px; }
.count { background: var(--card); color: var(--muted); padding: 2px 8px; border-radius: 99px; font-size: 12px; }
.col-body { display: flex; flex-direction: column; gap: 10px; flex: 1; }
.task-card { background: var(--card); border: 1px solid var(--border); border-radius: 11px; padding: 12px; cursor: grab; box-shadow: 0 1px 2px rgba(0,0,0,0.05); }
.task-title { font-size: 14px; font-weight: 600; margin-bottom: 8px; }
.task-meta { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 10px; }
.pill { font-size: 11px; padding: 2px 8px; border-radius: 99px; font-weight: 600; }
.pill.high { background: rgba(239,68,68,0.15); color: #ef4444; }
.pill.medium { background: rgba(245,158,11,0.15); color: #d97706; }
.pill.low { background: rgba(16,185,129,0.15); color: #10b981; }
.tag { font-size: 11px; color: var(--muted); background: var(--bg); padding: 2px 7px; border-radius: 6px; }
.task-actions { display: flex; gap: 6px; }
.mini-btn { background: var(--bg); color: var(--text); border: 1px solid var(--border); padding: 4px 8px; font-size: 12px; border-radius: 7px; font-weight: 500; }
.mini-btn.danger { color: #ef4444; }
@media (max-width: 820px) { .board { grid-template-columns: 1fr; } .add-bar { grid-template-columns: 1fr; } }`,
      'app.js': `const STORAGE_KEY = 'kanban_tasks';
const DEFAULT_TASKS = [
  { id: 't1', title: '设计多智能体生成协议与状态机', priority: 'high', tag: '架构', status: 'done' },
  { id: 't2', title: '接入云端持久化 AtomsDB SDK', priority: 'high', tag: '后端', status: 'doing' },
  { id: 't3', title: '优化移动端预览视口自适应', priority: 'medium', tag: '体验', status: 'todo' },
  { id: 't4', title: '补充 README 架构图与部署说明', priority: 'low', tag: '文档', status: 'todo' }
];
const ORDER = ['todo', 'doing', 'done'];
const LABELS = { high: '高', medium: '中', low: '低' };
let tasks = [];
let priorityFilter = 'all';
let dragId = null;

function esc(s) { return String(s || '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }
async function persist() { await window.AtomsDB.set(STORAGE_KEY, tasks); }

function render() {
  const doneCount = tasks.filter(t => t.status === 'done').length;
  const pct = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0;
  document.getElementById('progressText').textContent = \`共 \${tasks.length} 项任务 · 已完成 \${doneCount} 项 (\${pct}%)\`;

  ORDER.forEach(status => {
    const list = tasks.filter(t => t.status === status && (priorityFilter === 'all' || t.priority === priorityFilter));
    document.getElementById('count-' + status).textContent = list.length;
    const container = document.getElementById('col-' + status);
    container.innerHTML = list.map(t => {
      const idx = ORDER.indexOf(t.status);
      const prevBtn = idx > 0 ? \`<button class="mini-btn" data-move="\${ORDER[idx-1]}" data-id="\${esc(t.id)}">← 退回</button>\` : '';
      const nextBtn = idx < 2 ? \`<button class="mini-btn" data-move="\${ORDER[idx+1]}" data-id="\${esc(t.id)}">推进 →</button>\` : '';
      return \`<article class="task-card" draggable="true" data-id="\${esc(t.id)}">
        <div class="task-title">\${esc(t.title)}</div>
        <div class="task-meta">
          <span class="pill \${t.priority}">\${LABELS[t.priority] || '中'}优先级</span>
          \${t.tag ? \`<span class="tag">\${esc(t.tag)}</span>\` : ''}
        </div>
        <div class="task-actions">\${prevBtn}\${nextBtn}<button class="mini-btn danger" data-del="\${esc(t.id)}">删除</button></div>
      </article>\`;
    }).join('');
  });
}

async function init() {
  const saved = await window.AtomsDB.get(STORAGE_KEY, null);
  if (Array.isArray(saved)) tasks = saved;
  else { tasks = DEFAULT_TASKS; await persist(); }
  render();

  document.getElementById('priorityFilter').addEventListener('change', e => {
    priorityFilter = e.target.value;
    render();
  });

  document.getElementById('addForm').addEventListener('submit', async e => {
    e.preventDefault();
    const title = document.getElementById('titleInput').value.trim();
    if (!title) return;
    tasks.unshift({
      id: 't_' + Date.now(),
      title,
      priority: document.getElementById('priorityInput').value,
      tag: document.getElementById('tagInput').value.trim() || '任务',
      status: 'todo'
    });
    document.getElementById('titleInput').value = '';
    document.getElementById('tagInput').value = '';
    await persist();
    render();
  });

  document.querySelector('.board').addEventListener('click', async e => {
    const moveBtn = e.target.closest('[data-move]');
    if (moveBtn) {
      const task = tasks.find(t => t.id === moveBtn.dataset.id);
      if (task) { task.status = moveBtn.dataset.move; await persist(); render(); }
      return;
    }
    const delBtn = e.target.closest('[data-del]');
    if (delBtn) {
      tasks = tasks.filter(t => t.id !== delBtn.dataset.del);
      await persist();
      render();
    }
  });

  document.querySelector('.board').addEventListener('dragstart', e => {
    const card = e.target.closest('.task-card');
    if (card) dragId = card.dataset.id;
  });

  document.querySelectorAll('.column').forEach(col => {
    col.addEventListener('dragover', e => e.preventDefault());
    col.addEventListener('drop', async e => {
      e.preventDefault();
      if (!dragId) return;
      const task = tasks.find(t => t.id === dragId);
      if (task && task.status !== col.dataset.status) {
        task.status = col.dataset.status;
        await persist();
        render();
      }
      dragId = null;
    });
  });
}

init();`,
    },
  };
}

function buildPomodoroTemplate(isDark = false) {
  const themeVars = isDark
    ? `--bg:#09090b;--card:#18181b;--text:#fafafa;--muted:#a1a1aa;--border:#27272a;--accent:#f43f5e;`
    : `--bg:#fff1f2;--card:#ffffff;--text:#18181b;--muted:#71717a;--border:#ffe4e6;--accent:#e11d48;`;

  return {
    appTitle: '番茄钟与专注清单',
    summary: isDark
      ? '已为「番茄钟与专注清单」切换为深色专注模式，保留计时器、任务关联与每日专注统计。'
      : '已生成「番茄钟与专注清单」，支持 25/5/15 分钟专注倒计时、任务清单勾选、专注次数统计与云端持久化。',
    prd: `### 产品目标\n结合番茄工作法与待办清单，帮助用户在深度工作时追踪每一次专注产出。\n\n### 核心功能\n- 专注 25 分钟 / 短休 5 分钟 / 长休 15 分钟模式切换\n- 开始、暂停、重置倒计时与环形进度展示\n- 绑定专注任务清单，支持增删与勾选完成\n- 自动累计完成番茄数与专注总时长，持久化至 \`AtomsDB\``,
    architecture: `### 前端架构\n- **模块划分**：顶部专注统计 + 中央番茄钟计时器 + 底部任务清单\n- **持久化键**：\`pomodoro_stats\`（累计次数与时长）、\`pomodoro_tasks\`（任务列表）`,
    storageKeys: ['pomodoro_stats', 'pomodoro_tasks'],
    files: {
      'index.html': `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>番茄钟与专注清单</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <div class="wrap">
    <header class="head">
      <h1>番茄专注工作台</h1>
      <div class="stats">
        <span>已完成 <strong id="doneSessions">0</strong> 个番茄</span>
        <span>累计 <strong id="totalMinutes">0</strong> 分钟</span>
      </div>
    </header>

    <section class="card timer-card">
      <div class="modes">
        <button class="mode active" data-min="25" data-mode="focus">专注 25m</button>
        <button class="mode" data-min="5" data-mode="short">短休 5m</button>
        <button class="mode" data-min="15" data-mode="long">长休 15m</button>
      </div>
      <div id="timeDisplay" class="clock">25:00</div>
      <div class="controls">
        <button id="toggleBtn" class="btn-main">开始专注</button>
        <button id="resetBtn" class="btn-ghost">重置</button>
        <button id="completeNowBtn" class="btn-ghost">模拟完成 +1</button>
      </div>
    </section>

    <section class="card task-card">
      <h2>专注任务清单</h2>
      <form id="taskForm" class="task-form">
        <input id="taskInput" type="text" placeholder="添加接下来要专注完成的任务..." required maxlength="80" />
        <button type="submit" class="btn-main">添加</button>
      </form>
      <ul id="taskList" class="task-list"></ul>
    </section>
  </div>
  <script src="app.js"></script>
</body>
</html>`,
      'styles.css': `:root { ${themeVars} }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: var(--bg); color: var(--text); padding: 24px 16px; }
.wrap { max-width: 680px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }
.head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; }
h1 { font-size: 21px; font-weight: 700; }
h2 { font-size: 16px; margin-bottom: 12px; }
.stats { display: flex; gap: 14px; font-size: 13px; color: var(--muted); }
.stats strong { color: var(--accent); font-size: 15px; }
.card { background: var(--card); border: 1px solid var(--border); border-radius: 16px; padding: 22px; box-shadow: 0 2px 8px rgba(0,0,0,0.04); }
.timer-card { text-align: center; }
.modes { display: inline-flex; gap: 6px; background: var(--bg); padding: 4px; border-radius: 10px; margin-bottom: 18px; }
.mode { border: none; background: transparent; color: var(--muted); padding: 6px 14px; border-radius: 8px; cursor: pointer; font-weight: 600; font-size: 13px; }
.mode.active { background: var(--accent); color: #fff; }
.clock { font-size: 64px; font-weight: 800; letter-spacing: 2px; font-variant-numeric: tabular-nums; margin: 10px 0 22px; }
.controls { display: flex; justify-content: center; gap: 10px; flex-wrap: wrap; }
.btn-main { background: var(--accent); color: #fff; border: none; border-radius: 10px; padding: 10px 20px; font-weight: 600; cursor: pointer; font-size: 14px; }
.btn-ghost { background: transparent; color: var(--text); border: 1px solid var(--border); border-radius: 10px; padding: 10px 16px; font-weight: 500; cursor: pointer; font-size: 13px; }
.task-form { display: flex; gap: 8px; margin-bottom: 14px; }
.task-form input { flex: 1; background: var(--bg); color: var(--text); border: 1px solid var(--border); border-radius: 10px; padding: 9px 12px; font-size: 14px; outline: none; }
.task-list { list-style: none; display: flex; flex-direction: column; gap: 8px; }
.task-item { display: flex; justify-content: space-between; align-items: center; padding: 10px 12px; border-radius: 10px; background: var(--bg); border: 1px solid var(--border); }
.task-item label { display: flex; align-items: center; gap: 10px; cursor: pointer; font-size: 14px; }
.task-item.done span { text-decoration: line-through; color: var(--muted); }
.del { border: none; background: transparent; color: var(--muted); cursor: pointer; font-size: 12px; }`,
      'app.js': `let stats = { sessions: 2, minutes: 50 };
let tasks = [
  { id: 'p1', text: '完成笔试核心架构评审', done: true },
  { id: 'p2', text: '实现多智能体流式预览界面', done: false },
  { id: 'p3', text: '部署 Zeabur 线上体验链接', done: false }
];
let totalSec = 25 * 60;
let currentModeMin = 25;
let timer = null;

function esc(s) { return String(s || '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }

function renderClock() {
  const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  document.getElementById('timeDisplay').textContent = m + ':' + s;
  document.getElementById('toggleBtn').textContent = timer ? '暂停' : '开始专注';
}

function renderAll() {
  document.getElementById('doneSessions').textContent = stats.sessions;
  document.getElementById('totalMinutes').textContent = stats.minutes;
  const list = document.getElementById('taskList');
  list.innerHTML = tasks.map(t => \`
    <li class="task-item \${t.done ? 'done' : ''}">
      <label><input type="checkbox" data-toggle="\${esc(t.id)}" \${t.done ? 'checked' : ''} /><span>\${esc(t.text)}</span></label>
      <button class="del" data-del="\${esc(t.id)}">删除</button>
    </li>\`).join('');
  renderClock();
}

async function finishSession() {
  clearInterval(timer);
  timer = null;
  stats.sessions += 1;
  stats.minutes += currentModeMin;
  await window.AtomsDB.set('pomodoro_stats', stats);
  totalSec = currentModeMin * 60;
  renderAll();
}

async function init() {
  const savedStats = await window.AtomsDB.get('pomodoro_stats', null);
  const savedTasks = await window.AtomsDB.get('pomodoro_tasks', null);
  if (savedStats) stats = savedStats; else await window.AtomsDB.set('pomodoro_stats', stats);
  if (Array.isArray(savedTasks)) tasks = savedTasks; else await window.AtomsDB.set('pomodoro_tasks', tasks);
  renderAll();

  document.querySelectorAll('.mode').forEach(btn => {
    btn.addEventListener('click', () => {
      clearInterval(timer); timer = null;
      document.querySelectorAll('.mode').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentModeMin = Number(btn.dataset.min);
      totalSec = currentModeMin * 60;
      renderClock();
    });
  });

  document.getElementById('toggleBtn').addEventListener('click', () => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    } else {
      timer = setInterval(() => {
        totalSec -= 1;
        if (totalSec <= 0) finishSession();
        else renderClock();
      }, 1000);
    }
    renderClock();
  });

  document.getElementById('resetBtn').addEventListener('click', () => {
    clearInterval(timer); timer = null;
    totalSec = currentModeMin * 60;
    renderClock();
  });

  document.getElementById('completeNowBtn').addEventListener('click', finishSession);

  document.getElementById('taskForm').addEventListener('submit', async e => {
    e.preventDefault();
    const text = document.getElementById('taskInput').value.trim();
    if (!text) return;
    tasks.unshift({ id: 'p_' + Date.now(), text, done: false });
    document.getElementById('taskInput').value = '';
    await window.AtomsDB.set('pomodoro_tasks', tasks);
    renderAll();
  });

  document.getElementById('taskList').addEventListener('click', async e => {
    const toggle = e.target.closest('[data-toggle]');
    if (toggle) {
      const item = tasks.find(t => t.id === toggle.dataset.toggle);
      if (item) { item.done = !item.done; await window.AtomsDB.set('pomodoro_tasks', tasks); renderAll(); }
    }
    const del = e.target.closest('[data-del]');
    if (del) {
      tasks = tasks.filter(t => t.id !== del.dataset.del);
      await window.AtomsDB.set('pomodoro_tasks', tasks);
      renderAll();
    }
  });
}

init();`,
    },
  };
}

function generateDemoResponse(prompt, currentVersion = null) {
  const lower = String(prompt || '').toLowerCase();
  const wantsDark = /深色|暗黑|dark|夜间/i.test(lower);

  // If iterating on an existing demo app, keep the same app type and toggle theme
  if (currentVersion && currentVersion.files && currentVersion.files['index.html']) {
    const existingHtml = currentVersion.files['index.html'];
    if (existingHtml.includes('极简收支记账本')) return buildExpenseTrackerTemplate(wantsDark);
    if (existingHtml.includes('敏捷任务看板')) return buildKanbanTemplate(wantsDark);
    if (existingHtml.includes('番茄钟与专注清单')) return buildPomodoroTemplate(wantsDark);
  }

  if (/记账|收支|财务|消费|预算|expense|budget|ledger/i.test(lower)) {
    return buildExpenseTrackerTemplate(wantsDark);
  }
  if (/看板|任务|todo|kanban|项目|敏捷/i.test(lower)) {
    return buildKanbanTemplate(wantsDark);
  }
  return buildPomodoroTemplate(wantsDark);
}

module.exports = { generateDemoResponse };
