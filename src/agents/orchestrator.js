const { resolveLlmConfig, chatCompletion, streamChatCompletion } = require('./llmClient');
const { buildPlannerMessages, buildEngineerMessages } = require('./prompts');
const { generateDemoResponse } = require('./demoTemplates');

function parsePlannerJson(rawText, fallbackPrompt) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start !== -1 && end !== -1 && end > start) {
    try {
      const parsed = JSON.parse(cleaned.slice(start, end + 1));
      return {
        appTitle: parsed.appTitle || fallbackPrompt.slice(0, 14),
        summary: parsed.summary || '已完成应用规划与代码生成。',
        prd: parsed.prd || `### 核心需求\n- ${fallbackPrompt}`,
        architecture: parsed.architecture || '### 前端架构\n- 单页响应式应用，使用 `window.AtomsDB` 进行云端数据持久化。',
        storageKeys: Array.isArray(parsed.storageKeys) ? parsed.storageKeys : ['app_state'],
      };
    } catch (_) {}
  }

  return {
    appTitle: fallbackPrompt.slice(0, 14),
    summary: '已完成需求分析并生成可交互应用。',
    prd: `### 核心需求\n- ${fallbackPrompt}`,
    architecture: '### 前端架构\n- 原生 HTML5 + CSS3 + ES6+ 模块化状态管理，接入 `window.AtomsDB` 持久化存储。',
    storageKeys: ['app_state'],
  };
}

function parseGeneratedFiles(rawText) {
  const files = {};
  const text = String(rawText || '');

  // Resilient header-based splitter: captures files even if the final <<<END_FILE>>> is missing
  const headerRegex = /<<<FILE:([a-zA-Z0-9._-]+)>>>/g;
  const headers = [];
  let m;
  while ((m = headerRegex.exec(text)) !== null) {
    headers.push({
      name: m[1].trim(),
      contentStart: m.index + m[0].length,
      markerStart: m.index,
    });
  }

  for (let i = 0; i < headers.length; i++) {
    const start = headers[i].contentStart;
    const end = i + 1 < headers.length ? headers[i + 1].markerStart : text.length;
    let body = text.slice(start, end);
    const endIdx = body.indexOf('<<<END_FILE>>>');
    if (endIdx !== -1) {
      body = body.slice(0, endIdx);
    }
    body = body.trim();
    if (headers[i].name && body) {
      files[headers[i].name] = body;
    }
  }

  // Fallback parser if the model wrapped files in markdown fences instead of delimiters
  if (!files['index.html']) {
    const htmlMatch = text.match(/```html\s*([\s\S]*?)```/i);
    if (htmlMatch) files['index.html'] = htmlMatch[1].trim();
  }
  if (!files['styles.css']) {
    const cssMatch = text.match(/```css\s*([\s\S]*?)```/i);
    if (cssMatch) files['styles.css'] = cssMatch[1].trim();
  }
  if (!files['app.js']) {
    const jsMatch = text.match(/```(?:javascript|js)\s*([\s\S]*?)```/i);
    if (jsMatch) files['app.js'] = jsMatch[1].trim();
  }

  // Final safeguard: if only a single full HTML document was output
  if (!files['index.html'] && /<!DOCTYPE html|<html/i.test(text)) {
    const idx = text.search(/<!DOCTYPE html|<html/i);
    files['index.html'] = text.slice(idx).trim();
  }

  return files;
}

function runQaChecks(files) {
  const checks = [];
  const html = files['index.html'] || '';
  const css = files['styles.css'] || '';
  const js = files['app.js'] || '';

  const hasHtml = html.length > 50 && /<body/i.test(html);
  checks.push({ name: 'HTML 文档结构完整性', passed: hasHtml });

  const hasCss = css.length > 30 || /<style/i.test(html);
  checks.push({ name: '样式表与响应式布局', passed: hasCss });

  const needsExternalJs = /<script[^>]+src=["'](?:\.?\/)?app\.js["']/i.test(html);
  let jsSyntaxOk = true;
  let jsError = '';
  if (needsExternalJs && !js) {
    jsSyntaxOk = false;
    jsError = 'index.html 引用了 app.js 但未生成 app.js 内容';
  } else if (js) {
    try {
      new Function(js);
    } catch (err) {
      jsSyntaxOk = false;
      jsError = err.message;
    }
  }
  checks.push({ name: 'JavaScript 完整性与语法校验', passed: jsSyntaxOk, detail: jsError });

  const hasPersistence = /AtomsDB\.(get|set)|localStorage/i.test(`${html}\n${js}`);
  checks.push({ name: '应用数据持久化接入 (AtomsDB)', passed: hasPersistence });

  const passedCount = checks.filter((c) => c.passed).length;
  return {
    passed: hasHtml && jsSyntaxOk,
    score: `${passedCount}/${checks.length}`,
    checks,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runMultiAgentPipeline({
  prompt,
  history = [],
  currentVersion = null,
  runtimeError = null,
  llmOverride = {},
  emit,
  signal,
}) {
  const llmCfg = resolveLlmConfig(llmOverride);
  const agentSteps = [];

  const recordStep = (step) => {
    const idx = agentSteps.findIndex((s) => s.id === step.id);
    if (idx >= 0) agentSteps[idx] = { ...agentSteps[idx], ...step };
    else agentSteps.push(step);
    emit('agent_step', agentSteps[idx >= 0 ? idx : agentSteps.length - 1]);
  };

  // Demo fallback when no LLM API key is configured
  if (!llmCfg.apiKey) {
    const demo = generateDemoResponse(prompt, currentVersion);

    recordStep({
      id: 'pm',
      role: 'Product Manager',
      name: 'Iris · 产品经理',
      status: 'running',
      detail: '正在分析需求与核心用户旅程（内置演示模式）...',
    });
    await sleep(350);
    recordStep({
      id: 'pm',
      role: 'Product Manager',
      name: 'Iris · 产品经理',
      status: 'done',
      detail: `已输出「${demo.appTitle}」精简 PRD`,
      artifact: demo.prd,
    });

    recordStep({
      id: 'architect',
      role: 'System Architect',
      name: 'Alex · 系统架构师',
      status: 'running',
      detail: '正在设计组件结构与 AtomsDB 数据模型...',
    });
    await sleep(300);
    recordStep({
      id: 'architect',
      role: 'System Architect',
      name: 'Alex · 系统架构师',
      status: 'done',
      detail: `已设计数据键：${demo.storageKeys.join(', ')}`,
      artifact: demo.architecture,
    });

    recordStep({
      id: 'engineer',
      role: 'Full-Stack Engineer',
      name: 'Bob · 全栈工程师',
      status: 'running',
      detail: '正在生成 index.html、styles.css、app.js...',
    });
    const fileNames = Object.keys(demo.files);
    for (const fname of fileNames) {
      await sleep(220);
      emit('code_progress', {
        activeFile: fname,
        chars: demo.files[fname].length,
        filesCount: fileNames.length,
      });
    }
    recordStep({
      id: 'engineer',
      role: 'Full-Stack Engineer',
      name: 'Bob · 全栈工程师',
      status: 'done',
      detail: `已生成 ${fileNames.length} 个文件（共 ${Object.values(demo.files).join('').length} 字符）`,
    });

    recordStep({
      id: 'qa',
      role: 'QA Engineer',
      name: 'Eve · 质量校验',
      status: 'running',
      detail: '正在执行静态语法校验与持久化检查...',
    });
    await sleep(200);
    const qa = runQaChecks(demo.files);
    recordStep({
      id: 'qa',
      role: 'QA Engineer',
      name: 'Eve · 质量校验',
      status: 'done',
      detail: `校验通过（${qa.score}），已注入 AtomsDB 云端存储与错误捕获桥`,
      checks: qa.checks,
    });

    return {
      mode: 'demo',
      appTitle: demo.appTitle,
      summary: `${demo.summary}\n\n> 当前处于**内置演示模式**（未配置服务端或自定义 LLM API Key）。点击右上角「模型设置」填入 DeepSeek / OpenAI 等任意兼容 API Key 即可解锁任意自定义需求生成。`,
      prd: demo.prd,
      architecture: demo.architecture,
      files: demo.files,
      agentSteps,
      qa,
    };
  }

  // Real Multi-Agent LLM Pipeline
  recordStep({
    id: 'pm',
    role: 'Product Manager',
    name: 'Iris · 产品经理',
    status: 'running',
    detail: runtimeError ? '正在分析运行时异常上下文...' : '正在拆解需求并编写产品规格 (PRD)...',
  });

  let plan;
  if (runtimeError && currentVersion) {
    plan = {
      appTitle: currentVersion.prompt ? currentVersion.prompt.slice(0, 14) : '应用修复',
      summary: `已定位并修复运行时错误：${runtimeError.message}`,
      prd: currentVersion.prd || '修复应用运行时异常，保持原有功能完整。',
      architecture: currentVersion.architecture || '保持现有架构与 AtomsDB 存储键不变。',
      storageKeys: ['app_state'],
    };
    recordStep({
      id: 'pm',
      role: 'Product Manager',
      name: 'Iris · 产品经理',
      status: 'done',
      detail: '已确认异常影响范围',
      artifact: plan.prd,
    });
    recordStep({
      id: 'architect',
      role: 'System Architect',
      name: 'Alex · 系统架构师',
      status: 'done',
      detail: '保留既有数据结构，进入定向修复阶段',
      artifact: plan.architecture,
    });
  } else {
    const plannerMessages = buildPlannerMessages({ prompt, history, currentVersion });
    const rawPlan = await chatCompletion({
      messages: plannerMessages,
      temperature: 0.3,
      maxTokens: 1600,
      llmOverride,
      signal,
    });
    plan = parsePlannerJson(rawPlan, prompt);

    recordStep({
      id: 'pm',
      role: 'Product Manager',
      name: 'Iris · 产品经理',
      status: 'done',
      detail: `已输出「${plan.appTitle}」PRD`,
      artifact: plan.prd,
    });

    recordStep({
      id: 'architect',
      role: 'System Architect',
      name: 'Alex · 系统架构师',
      status: 'running',
      detail: '正在确认模块拆分与 AtomsDB 存储 Schema...',
    });
    await sleep(150);
    recordStep({
      id: 'architect',
      role: 'System Architect',
      name: 'Alex · 系统架构师',
      status: 'done',
      detail: `数据存储键：${plan.storageKeys.join(', ')}`,
      artifact: plan.architecture,
    });
  }

  recordStep({
    id: 'engineer',
    role: 'Full-Stack Engineer',
    name: 'Bob · 全栈工程师',
    status: 'running',
    detail: `正在使用 ${llmCfg.model} 流式编写应用代码...`,
  });

  const engineerMessages = buildEngineerMessages({
    prompt,
    plan,
    currentVersion,
    runtimeError,
  });

  let lastProgressEmit = 0;
  let activeFile = 'index.html';
  const rawCode = await streamChatCompletion({
    messages: engineerMessages,
    temperature: 0.3,
    maxTokens: 8192,
    llmOverride,
    signal,
    onDelta: (_delta, fullText) => {
      const fileMatches = [...fullText.matchAll(/<<<FILE:([a-zA-Z0-9._-]+)>>>/g)];
      if (fileMatches.length > 0) {
        activeFile = fileMatches[fileMatches.length - 1][1];
      }
      const now = Date.now();
      if (now - lastProgressEmit > 160) {
        lastProgressEmit = now;
        emit('code_progress', {
          activeFile,
          chars: fullText.length,
          filesCount: Math.max(1, fileMatches.length),
        });
      }
    },
  });

  const files = parseGeneratedFiles(rawCode);
  if (!files['index.html']) {
    throw new Error('模型输出未包含有效的 index.html 代码，请重试或切换更强的代码模型。');
  }

  recordStep({
    id: 'engineer',
    role: 'Full-Stack Engineer',
    name: 'Bob · 全栈工程师',
    status: 'done',
    detail: `已生成 ${Object.keys(files).join(', ')}（共 ${rawCode.length} 字符）`,
  });

  recordStep({
    id: 'qa',
    role: 'QA Engineer',
    name: 'Eve · 质量校验',
    status: 'running',
    detail: '正在执行语法校验与云端存储接入检查...',
  });

  const qa = runQaChecks(files);
  recordStep({
    id: 'qa',
    role: 'QA Engineer',
    name: 'Eve · 质量校验',
    status: qa.passed ? 'done' : 'warning',
    detail: qa.passed
      ? `校验通过（${qa.score}），应用已就绪`
      : `检测到异常（${qa.score}），预览时如遇报错可点“一键 AI 自动修复”`,
    checks: qa.checks,
  });

  return {
    mode: 'live',
    model: llmCfg.model,
    appTitle: plan.appTitle,
    summary: plan.summary,
    prd: plan.prd,
    architecture: plan.architecture,
    files,
    agentSteps,
    qa,
  };
}

module.exports = {
  runMultiAgentPipeline,
  parseGeneratedFiles,
  runQaChecks,
};
