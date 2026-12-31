const LLM_CFG_KEY = 'atoms_mini_llm_cfg';

const MODE_PLACEHOLDERS = {
  app: '例如：帮我做一个极简收支记账本，支持收入支出录入、分类占比统计、关键词搜索和导出 CSV...',
  dashboard: '例如：帮我做一个 SaaS 运营数据看板，包含顶部 KPI 指标卡、趋势柱状图、订单录入与筛选明细表...',
  game: '例如：帮我做一个霓虹风格 2048 或贪吃蛇网页小游戏，支持键盘操作、流畅动画和云端最高分排行榜...',
  landing: '例如：帮我做一个 AI 产品的现代落地页，包含 Hero 视觉区、功能亮点、月/年定价切换和真实 Waitlist 收集表单...',
};

const state = {
  health: null,
  projects: [],
  currentProject: null,
  messages: [],
  versions: [],
  activeVersionId: null,
  activeFile: 'index.html',
  editedFiles: {},
  isCodeDirty: false,
  kv: {},
  isGenerating: false,
  lastRuntimeError: null,
  selectedMode: 'app',
  llmConfig: loadLlmConfig(),
};

function loadLlmConfig() {
  try {
    return JSON.parse(localStorage.getItem(LLM_CFG_KEY) || '{}');
  } catch (_) {
    return {};
  }
}

function saveLlmConfig(cfg) {
  state.llmConfig = cfg;
  localStorage.setItem(LLM_CFG_KEY, JSON.stringify(cfg));
  updateStatusBadges();
}

function esc(str) {
  return String(str || '').replace(/[&<>"']/g, (m) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[m]));
}

function showToast(msg) {
  const el = document.getElementById('globalToast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2400);
}

function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function getActiveVersion() {
  if (!state.versions.length) return null;
  return state.versions.find((v) => v.id === state.activeVersionId) || state.versions[state.versions.length - 1];
}

async function apiJson(url, opts = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `请求失败 (${res.status})`);
  return json;
}

function updateStatusBadges() {
  const engineEl = document.getElementById('engineBadge');
  const modeEl = document.getElementById('modeBadge');
  if (!state.health) return;

  engineEl.textContent =
    state.health.storageEngine === 'postgresql' ? '存储：PostgreSQL' : '存储：本地持久化';
  engineEl.className = 'status-pill live';

  const hasByok = Boolean(state.llmConfig.apiKey && state.llmConfig.apiKey.trim());
  const hasServer = Boolean(state.health.hasServerApiKey);

  if (hasByok) {
    modeEl.textContent = `自定义模型：${state.llmConfig.model || 'custom'}`;
    modeEl.className = 'status-pill live';
  } else if (hasServer) {
    modeEl.textContent = `实时 AI：${state.health.defaultModel}`;
    modeEl.className = 'status-pill live';
  } else {
    modeEl.textContent = '内置演示模式（可配置 Key）';
    modeEl.className = 'status-pill demo';
  }
}

function renderProjectList() {
  const listEl = document.getElementById('projectList');
  if (!state.projects.length) {
    listEl.innerHTML = '<div style="padding:12px;color:#8b95a9;font-size:12px;">还没有项目，输入一句话或点击模板开始创建。</div>';
  } else {
    listEl.innerHTML = state.projects
      .map((p) => {
        const active = state.currentProject && state.currentProject.id === p.id;
        return `<div class="project-item ${active ? 'active' : ''}" data-open="${esc(p.id)}">
          <div class="project-item-main">
            <div class="project-item-title">${esc(p.title)}</div>
            <div class="project-item-meta">v${p.versionCount || 0} · ${formatTime(p.updatedAt)}</div>
          </div>
          <button class="project-del-btn" data-del="${esc(p.id)}" title="删除项目">✕</button>
        </div>`;
      })
      .join('');
  }

  // Dashboard Home "My Projects" grid
  const recentWrap = document.getElementById('homeRecentWrap');
  const recentGrid = document.getElementById('homeRecentGrid');
  const countLabel = document.getElementById('recentCountLabel');
  if (state.projects.length > 0) {
    recentWrap.classList.remove('hidden');
    countLabel.textContent = `共 ${state.projects.length} 个已持久化项目`;
    recentGrid.innerHTML = state.projects
      .slice(0, 6)
      .map(
        (p) => `<div class="recent-card">
          <div>
            <div class="r-title" data-open="${esc(p.id)}">${esc(p.title)}</div>
            <div class="r-meta">版本 v${p.versionCount || 0} · 云端数据 ${p.kvCount || 0} 项 · ${formatTime(p.updatedAt)}</div>
          </div>
          <div class="recent-actions">
            <button class="btn-outline btn-sm" data-open="${esc(p.id)}">打开工作台</button>
            <button class="btn-outline btn-sm" data-remix="${esc(p.id)}">Remix</button>
          </div>
        </div>`
      )
      .join('');
  } else {
    recentWrap.classList.add('hidden');
  }
}

function renderAgentStepsCard(steps = [], streamProgress = null) {
  if (!steps.length && !streamProgress) return '';
  const rows = steps
    .map((s) => {
      const icon = s.status === 'done' ? '✓' : s.status === 'warning' ? '!' : '';
      return `<div class="agent-step">
        <span class="step-dot ${esc(s.status)}">${icon}</span>
        <div class="step-body">
          <div class="step-title">${esc(s.name)}</div>
          <div class="step-detail">${esc(s.detail)}</div>
        </div>
      </div>`;
    })
    .join('');

  const progressHtml = streamProgress
    ? `<div class="code-stream-pill">正在流式编写 ${esc(streamProgress.activeFile)} · 已输出 ${streamProgress.chars} 字符</div>`
    : '';

  return `<div class="agent-card">
    <div class="agent-card-head"><span>多智能体协同执行轨迹</span></div>
    ${rows}
    ${progressHtml}
  </div>`;
}

function renderMessages() {
  const container = document.getElementById('chatMessages');
  container.innerHTML = state.messages
    .map((m) => {
      if (m.role === 'user') {
        return `<div class="msg user"><div class="msg-bubble">${esc(m.content)}</div></div>`;
      }
      const stepsHtml = m.agentSteps ? renderAgentStepsCard(m.agentSteps) : '';
      const versionObj = m.versionId ? state.versions.find((v) => v.id === m.versionId) : null;
      const verBadge = versionObj
        ? `<div style="margin-top:8px;"><button class="btn-outline btn-sm" data-switch-version="${esc(versionObj.id)}">查看此版本 v${versionObj.versionNumber}</button></div>`
        : '';
      return `<div class="msg assistant">
        ${stepsHtml}
        <div class="msg-bubble">${esc(m.content)}${verBadge}</div>
      </div>`;
    })
    .join('');
  container.scrollTop = container.scrollHeight;
}

function syncCodeEditorUI() {
  const version = getActiveVersion();
  const editor = document.getElementById('codeEditor');
  const dirtyBadge = document.getElementById('codeDirtyBadge');
  const saveBtn = document.getElementById('saveCodeBtn');
  const fileNames = Object.keys(state.editedFiles);

  document.getElementById('fileTree').innerHTML = fileNames
    .map(
      (f) => `<div class="file-item ${f === state.activeFile ? 'active' : ''}" data-file="${esc(f)}">${esc(f)}</div>`
    )
    .join('');
  document.getElementById('activeFileName').textContent = state.activeFile || 'index.html';
  editor.value = version ? (state.editedFiles[state.activeFile] || '') : '';
  dirtyBadge.classList.toggle('hidden', !state.isCodeDirty);
  saveBtn.classList.toggle('hidden', !state.isCodeDirty);
}

function renderStudio() {
  const version = getActiveVersion();
  const verSelect = document.getElementById('versionSelect');
  const frame = document.getElementById('previewFrame');
  const empty = document.getElementById('previewEmpty');

  if (state.versions.length > 0) {
    verSelect.innerHTML = [...state.versions]
      .reverse()
      .map(
        (v) =>
          `<option value="${esc(v.id)}" ${v.id === version.id ? 'selected' : ''}>v${v.versionNumber} · ${formatTime(v.createdAt)}</option>`
      )
      .join('');
    verSelect.disabled = false;
  } else {
    verSelect.innerHTML = '<option value="">暂无版本</option>';
    verSelect.disabled = true;
  }

  document.getElementById('kvCountBadge').textContent = Object.keys(state.kv || {}).length;

  if (!version) {
    frame.classList.add('hidden');
    empty.classList.remove('hidden');
    state.editedFiles = {};
    state.isCodeDirty = false;
    syncCodeEditorUI();
    document.getElementById('specPrd').textContent = '暂无产品需求文档';
    document.getElementById('specArch').textContent = '暂无架构设计文档';
    return;
  }

  empty.classList.add('hidden');
  frame.classList.remove('hidden');
  const previewUrl = `/preview/${encodeURIComponent(state.currentProject.id)}?versionId=${encodeURIComponent(version.id)}&t=${Date.now()}`;
  frame.src = previewUrl;
  hideRuntimeError();

  // Reset editable code snapshot from active version
  state.editedFiles = { ...(version.files || {}) };
  state.isCodeDirty = false;
  const fileNames = Object.keys(state.editedFiles);
  if (!state.editedFiles[state.activeFile] && fileNames.length > 0) {
    state.activeFile = fileNames[0];
  }
  syncCodeEditorUI();

  document.getElementById('specPrd').textContent = version.prd || '暂无 PRD';
  document.getElementById('specArch').textContent = version.architecture || '暂无架构文档';
}

function showHomeView() {
  state.currentProject = null;
  state.messages = [];
  state.versions = [];
  state.activeVersionId = null;
  state.kv = {};
  document.getElementById('homeView').classList.remove('hidden');
  document.getElementById('workspaceView').classList.add('hidden');
  document.getElementById('activeProjectBadge').classList.add('hidden');
  window.history.replaceState({}, '', '/');
  renderProjectList();
}

async function openProject(projectId) {
  try {
    const data = await apiJson(`/api/projects/${encodeURIComponent(projectId)}`);
    state.currentProject = data.project;
    state.messages = data.messages || [];
    state.versions = data.versions || [];
    state.activeVersionId = data.project.activeVersionId || (state.versions[state.versions.length - 1]?.id || null);
    state.kv = data.kv || {};

    document.getElementById('homeView').classList.add('hidden');
    document.getElementById('workspaceView').classList.remove('hidden');
    const badge = document.getElementById('activeProjectBadge');
    badge.textContent = state.currentProject.title;
    badge.classList.remove('hidden');

    window.history.replaceState({}, '', `/?project=${encodeURIComponent(projectId)}`);
    renderProjectList();
    renderMessages();
    renderStudio();
  } catch (err) {
    showToast(err.message);
    showHomeView();
  }
}

async function refreshProjects() {
  const { projects } = await apiJson('/api/projects');
  state.projects = projects || [];
  renderProjectList();
}

async function remixProject(projectId) {
  try {
    const { project } = await apiJson(`/api/projects/${encodeURIComponent(projectId)}/remix`, {
      method: 'POST',
    });
    await refreshProjects();
    await openProject(project.id);
    showToast(`已 Remix 创建新项目「${project.title}」`);
  } catch (err) {
    showToast(err.message);
  }
}

async function startNewProjectWithPrompt(prompt) {
  const clean = prompt.trim();
  if (!clean || state.isGenerating) return;
  try {
    const { project } = await apiJson('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ title: clean.slice(0, 18) }),
    });
    await refreshProjects();
    await openProject(project.id);
    await sendGenerationPrompt(clean);
  } catch (err) {
    showToast(err.message);
  }
}

async function sendGenerationPrompt(prompt, runtimeError = null) {
  if (!state.currentProject || state.isGenerating) return;
  state.isGenerating = true;
  const submitBtn = document.getElementById('chatSubmitBtn');
  const statusEl = document.getElementById('streamStatusText');
  submitBtn.disabled = true;
  statusEl.textContent = '多智能体团队正在协作构建中...';

  const userDisplay = runtimeError ? `自动修复运行时错误：${runtimeError.message}` : prompt;
  state.messages.push({ role: 'user', content: userDisplay });
  renderMessages();

  const chatEl = document.getElementById('chatMessages');
  const liveNode = document.createElement('div');
  liveNode.className = 'msg assistant';
  chatEl.appendChild(liveNode);

  const liveSteps = [];
  let liveProgress = null;
  const updateLiveNode = () => {
    liveNode.innerHTML = renderAgentStepsCard(liveSteps, liveProgress);
    chatEl.scrollTop = chatEl.scrollHeight;
  };

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (state.llmConfig.apiKey) headers['X-LLM-API-Key'] = state.llmConfig.apiKey;
    if (state.llmConfig.baseUrl) headers['X-LLM-Base-URL'] = state.llmConfig.baseUrl;
    if (state.llmConfig.model) headers['X-LLM-Model'] = state.llmConfig.model;

    const res = await fetch(`/api/projects/${encodeURIComponent(state.currentProject.id)}/generate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ prompt, runtimeError }),
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.error || `生成失败 (${res.status})`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() || '';

      for (const block of blocks) {
        const lines = block.split('\n');
        let eventType = 'message';
        let dataStr = '';
        for (const line of lines) {
          if (line.startsWith('event:')) eventType = line.slice(6).trim();
          else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
        }
        if (!dataStr) continue;
        const payload = JSON.parse(dataStr);

        if (eventType === 'agent_step') {
          const idx = liveSteps.findIndex((s) => s.id === payload.id);
          if (idx >= 0) liveSteps[idx] = payload;
          else liveSteps.push(payload);
          updateLiveNode();
        } else if (eventType === 'code_progress') {
          liveProgress = payload;
          updateLiveNode();
        } else if (eventType === 'complete') {
          state.currentProject = payload.project;
          state.versions.push(payload.version);
          state.activeVersionId = payload.version.id;
          state.messages.push(payload.message);
          document.getElementById('activeProjectBadge').textContent = state.currentProject.title;
          renderMessages();
          renderStudio();
          await refreshProjects();
          showToast(`已生成 v${payload.version.versionNumber} 并保存到云端`);
        } else if (eventType === 'error') {
          throw new Error(payload.message || '生成失败');
        }
      }
    }
  } catch (err) {
    liveNode.innerHTML = `<div class="msg-bubble" style="border-color:rgba(239,68,68,0.5);color:#fecaca;">生成出错：${esc(err.message)}</div>`;
    showToast(err.message);
  } finally {
    state.isGenerating = false;
    submitBtn.disabled = false;
    statusEl.textContent = '支持多轮对话持续迭代';
  }
}

function showRuntimeError(errPayload) {
  state.lastRuntimeError = errPayload;
  document.getElementById('runtimeErrorText').textContent = errPayload.message || '未知运行时异常';
  document.getElementById('runtimeErrorBar').classList.remove('hidden');
}

function hideRuntimeError() {
  state.lastRuntimeError = null;
  document.getElementById('runtimeErrorBar').classList.add('hidden');
}

async function refreshKvData() {
  if (!state.currentProject) return;
  const { data } = await apiJson(`/api/projects/${encodeURIComponent(state.currentProject.id)}/kv`);
  state.kv = data || {};
  document.getElementById('kvCountBadge').textContent = Object.keys(state.kv).length;
  document.getElementById('kvJsonContent').textContent = JSON.stringify(state.kv, null, 2);
}

async function downloadStandaloneHtml() {
  const v = getActiveVersion();
  if (!state.currentProject || !v) return;
  const res = await fetch(`/preview/${encodeURIComponent(state.currentProject.id)}?versionId=${encodeURIComponent(v.id)}`);
  const html = await res.text();
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${state.currentProject.title || 'atoms-app'}-v${v.versionNumber}.html`;
  a.click();
  showToast('已下载独立 HTML 文件');
}

function bindEvents() {
  document.getElementById('sidebarToggleBtn').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('collapsed');
  });

  document.getElementById('brandHomeBtn').addEventListener('click', showHomeView);
  document.getElementById('newProjectBtn').addEventListener('click', showHomeView);

  // Rename active project inline
  document.getElementById('activeProjectBadge').addEventListener('click', async () => {
    if (!state.currentProject) return;
    const nextTitle = prompt('重命名当前项目：', state.currentProject.title);
    if (!nextTitle || !nextTitle.trim() || nextTitle.trim() === state.currentProject.title) return;
    const { project } = await apiJson(`/api/projects/${encodeURIComponent(state.currentProject.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ title: nextTitle.trim() }),
    });
    state.currentProject = project;
    document.getElementById('activeProjectBadge').textContent = project.title;
    await refreshProjects();
    showToast('项目名称已更新');
  });

  // Dashboard Mode Tabs
  document.querySelectorAll('.mode-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.mode-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      state.selectedMode = tab.dataset.mode;
      document.getElementById('homePromptInput').placeholder = MODE_PLACEHOLDERS[state.selectedMode] || MODE_PLACEHOLDERS.app;
    });
  });

  // Smart Prompt Enhancer
  document.getElementById('enhancePromptBtn').addEventListener('click', () => {
    const input = document.getElementById('homePromptInput');
    const raw = input.value.trim();
    if (!raw) {
      input.value = '帮我做一个极简收支记账本，包含顶部收支与净结余 KPI 卡片、快速记账表单、分类支出占比条、关键词搜索与 CSV 导出，所有记录通过 AtomsDB 云端持久化保存。';
      showToast('已填充结构化示例需求');
      return;
    }
    if (raw.includes('AtomsDB') || raw.length > 90) {
      showToast('当前需求已经足够清晰详细');
      return;
    }
    input.value = `${raw}。请采用现代简洁的 SaaS 界面风格，包含顶部核心数据统计卡片、完整增删改查交互、搜索/筛选功能、空状态与 Toast 反馈，并将全部业务数据通过 window.AtomsDB 持久化保存到云端数据库。`;
    showToast('已扩写为结构化高完整度需求');
  });

  // Home prompt form
  const homeInput = document.getElementById('homePromptInput');
  document.getElementById('homePromptForm').addEventListener('submit', (e) => {
    e.preventDefault();
    startNewProjectWithPrompt(homeInput.value);
    homeInput.value = '';
  });
  homeInput.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      document.getElementById('homePromptForm').requestSubmit();
    }
  });

  // Starter cards
  document.querySelectorAll('.starter-card').forEach((card) => {
    card.addEventListener('click', () => startNewProjectWithPrompt(card.dataset.prompt));
  });

  // Quick iteration chips
  document.querySelectorAll('.quick-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      if (state.isGenerating) return;
      sendGenerationPrompt(chip.dataset.chip);
    });
  });

  // Global delegated clicks
  document.addEventListener('click', async (e) => {
    const delBtn = e.target.closest('[data-del]');
    if (delBtn) {
      e.stopPropagation();
      const id = delBtn.dataset.del;
      if (!confirm('确认删除该项目及其所有历史版本与云端数据？')) return;
      await apiJson(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (state.currentProject && state.currentProject.id === id) showHomeView();
      await refreshProjects();
      showToast('项目已删除');
      return;
    }

    const remixBtn = e.target.closest('[data-remix]');
    if (remixBtn) {
      e.stopPropagation();
      await remixProject(remixBtn.dataset.remix);
      return;
    }

    const openEl = e.target.closest('[data-open]');
    if (openEl) {
      openProject(openEl.dataset.open);
      return;
    }

    const switchVerBtn = e.target.closest('[data-switch-version]');
    if (switchVerBtn && state.currentProject) {
      const versionId = switchVerBtn.dataset.switchVersion;
      await apiJson(`/api/projects/${encodeURIComponent(state.currentProject.id)}/rollback`, {
        method: 'POST',
        body: JSON.stringify({ versionId }),
      });
      state.activeVersionId = versionId;
      renderStudio();
      showToast('已切换到该历史版本');
      return;
    }

    const fileItem = e.target.closest('[data-file]');
    if (fileItem) {
      state.activeFile = fileItem.dataset.file;
      syncCodeEditorUI();
    }
  });

  // Chat follow-up form
  const chatInput = document.getElementById('chatInput');
  document.getElementById('chatForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const val = chatInput.value.trim();
    if (!val) return;
    chatInput.value = '';
    sendGenerationPrompt(val);
  });
  chatInput.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      document.getElementById('chatForm').requestSubmit();
    }
  });

  // Studio tabs
  document.querySelectorAll('.studio-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.studio-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      const target = tab.dataset.tab;
      document.getElementById('panelPreview').classList.toggle('active', target === 'preview');
      document.getElementById('panelCode').classList.toggle('active', target === 'code');
      document.getElementById('panelSpec').classList.toggle('active', target === 'spec');
      document.getElementById('viewportControls').classList.toggle('hidden', target !== 'preview');
    });
  });

  // Viewport switcher
  document.querySelectorAll('.vp-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.vp-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('previewStage').className = `preview-stage ${btn.dataset.vp}`;
    });
  });

  // Version dropdown rollback
  document.getElementById('versionSelect').addEventListener('change', async (e) => {
    if (!state.currentProject || !e.target.value) return;
    await apiJson(`/api/projects/${encodeURIComponent(state.currentProject.id)}/rollback`, {
      method: 'POST',
      body: JSON.stringify({ versionId: e.target.value }),
    });
    state.activeVersionId = e.target.value;
    renderStudio();
    showToast('已切换版本');
  });

  // Editable code editor tracking & save
  const codeEditor = document.getElementById('codeEditor');
  codeEditor.addEventListener('input', () => {
    if (!state.activeFile) return;
    state.editedFiles[state.activeFile] = codeEditor.value;
    state.isCodeDirty = true;
    document.getElementById('codeDirtyBadge').classList.remove('hidden');
    document.getElementById('saveCodeBtn').classList.remove('hidden');
  });

  document.getElementById('saveCodeBtn').addEventListener('click', async () => {
    if (!state.currentProject || !state.isCodeDirty) return;
    try {
      const { version, message } = await apiJson(
        `/api/projects/${encodeURIComponent(state.currentProject.id)}/versions`,
        {
          method: 'POST',
          body: JSON.stringify({ files: state.editedFiles, summary: `手动编辑 ${state.activeFile}` }),
        }
      );
      state.versions.push(version);
      state.activeVersionId = version.id;
      if (message) state.messages.push(message);
      renderMessages();
      renderStudio();
      await refreshProjects();
      showToast(`已保存为 v${version.versionNumber} 并刷新预览`);
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('copyCodeBtn').addEventListener('click', async () => {
    await navigator.clipboard.writeText(codeEditor.value || '').catch(() => {});
    showToast(`已复制 ${state.activeFile}`);
  });

  document.getElementById('reloadPreviewBtn').addEventListener('click', () => renderStudio());

  // Publish Modal
  const publishModal = document.getElementById('publishModal');
  document.getElementById('publishBtn').addEventListener('click', () => {
    const v = getActiveVersion();
    if (!state.currentProject || !v) {
      showToast('请先生成应用版本后再发布');
      return;
    }
    const standaloneUrl = `${window.location.origin}/preview/${encodeURIComponent(state.currentProject.id)}?versionId=${encodeURIComponent(v.id)}`;
    const studioUrl = `${window.location.origin}/?project=${encodeURIComponent(state.currentProject.id)}`;
    document.getElementById('pubAppTitle').textContent = `${state.currentProject.title} · 运行中`;
    document.getElementById('pubAppMeta').textContent = `当前版本 v${v.versionNumber} · 云端数据 ${Object.keys(state.kv || {}).length} 项`;
    document.getElementById('pubStandaloneUrl').value = standaloneUrl;
    document.getElementById('pubStudioUrl').value = studioUrl;
    publishModal.classList.remove('hidden');
  });
  document.getElementById('closePublishBtn').addEventListener('click', () => publishModal.classList.add('hidden'));
  document.getElementById('copyStandaloneBtn').addEventListener('click', async () => {
    await navigator.clipboard.writeText(document.getElementById('pubStandaloneUrl').value).catch(() => {});
    showToast('独立访问链接已复制');
  });
  document.getElementById('copyStudioBtn').addEventListener('click', async () => {
    await navigator.clipboard.writeText(document.getElementById('pubStudioUrl').value).catch(() => {});
    showToast('工作台协作链接已复制');
  });
  document.getElementById('openStandaloneModalBtn').addEventListener('click', () => {
    window.open(document.getElementById('pubStandaloneUrl').value, '_blank');
  });
  document.getElementById('remixCurrentBtn').addEventListener('click', async () => {
    publishModal.classList.add('hidden');
    if (state.currentProject) await remixProject(state.currentProject.id);
  });
  document.getElementById('downloadHtmlModalBtn').addEventListener('click', downloadStandaloneHtml);

  // Runtime error bar
  document.getElementById('dismissErrorBtn').addEventListener('click', hideRuntimeError);
  document.getElementById('autoFixBtn').addEventListener('click', () => {
    if (!state.lastRuntimeError) return;
    const err = state.lastRuntimeError;
    hideRuntimeError();
    sendGenerationPrompt(`请修复运行时错误：${err.message}`, err);
  });

  // Settings Modal
  const settingsModal = document.getElementById('settingsModal');
  document.getElementById('settingsBtn').addEventListener('click', () => {
    document.getElementById('cfgBaseUrl').value = state.llmConfig.baseUrl || state.health?.defaultBaseUrl || 'https://api.deepseek.com/v1';
    document.getElementById('cfgModel').value = state.llmConfig.model || state.health?.defaultModel || 'deepseek-chat';
    document.getElementById('cfgApiKey').value = state.llmConfig.apiKey || '';
    settingsModal.classList.remove('hidden');
  });
  document.getElementById('closeSettingsBtn').addEventListener('click', () => settingsModal.classList.add('hidden'));
  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('cfgBaseUrl').value = btn.dataset.url;
      document.getElementById('cfgModel').value = btn.dataset.model;
    });
  });
  document.getElementById('clearSettingsBtn').addEventListener('click', () => {
    saveLlmConfig({});
    settingsModal.classList.add('hidden');
    showToast('已恢复默认配置');
  });
  document.getElementById('settingsForm').addEventListener('submit', (e) => {
    e.preventDefault();
    saveLlmConfig({
      baseUrl: document.getElementById('cfgBaseUrl').value.trim(),
      model: document.getElementById('cfgModel').value.trim(),
      apiKey: document.getElementById('cfgApiKey').value.trim(),
    });
    settingsModal.classList.add('hidden');
    showToast('模型配置已保存');
  });

  // KV Inspector Modal
  const kvModal = document.getElementById('kvModal');
  document.getElementById('kvInspectorBtn').addEventListener('click', async () => {
    await refreshKvData();
    kvModal.classList.remove('hidden');
  });
  document.getElementById('closeKvBtn').addEventListener('click', () => kvModal.classList.add('hidden'));
  document.getElementById('refreshKvBtn').addEventListener('click', refreshKvData);
  document.getElementById('clearKvBtn').addEventListener('click', async () => {
    if (!state.currentProject || !confirm('确认清空该应用的所有云端业务数据？')) return;
    await apiJson(`/api/projects/${encodeURIComponent(state.currentProject.id)}/kv`, { method: 'DELETE' });
    await refreshKvData();
    renderStudio();
    showToast('已清空应用数据');
  });

  // PostMessage bridge from preview iframe
  window.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'atoms:db-sync' && state.currentProject && data.projectId === state.currentProject.id) {
      const pill = document.getElementById('dbSyncToast');
      pill.classList.remove('hidden');
      clearTimeout(window._dbPillTimer);
      window._dbPillTimer = setTimeout(() => pill.classList.add('hidden'), 2200);
      refreshKvData().catch(() => {});
    }
    if (data.type === 'atoms:runtime-error' && state.currentProject && data.projectId === state.currentProject.id) {
      showRuntimeError(data);
    }
  });
}

async function bootstrap() {
  bindEvents();
  try {
    state.health = await apiJson('/api/health');
    updateStatusBadges();
    await refreshProjects();

    const params = new URLSearchParams(window.location.search);
    const projectId = params.get('project');
    if (projectId) {
      await openProject(projectId);
    }
  } catch (err) {
    showToast(`初始化失败：${err.message}`);
  }
}

bootstrap();
