const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const config = require('./config');
const { initStore, getStore } = require('./db');
const { RateLimiter } = require('./middleware/rateLimit');
const { runMultiAgentPipeline } = require('./agents/orchestrator');
const { resolveLlmConfig } = require('./agents/llmClient');
const { buildSandboxHtml } = require('./utils/sandboxHtml');

const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');
const rateLimiter = new RateLimiter(config.rateLimit);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (_) {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || '127.0.0.1';
}

function getRequestOrigin(req) {
  const proto = req.headers['x-forwarded-proto'] || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${config.port}`;
  return `${proto}://${host}`;
}

function extractLlmOverride(req) {
  return {
    apiKey: req.headers['x-llm-api-key'] || '',
    baseUrl: req.headers['x-llm-base-url'] || '',
    model: req.headers['x-llm-model'] || '',
  };
}

async function serveStatic(req, res, pathname) {
  let targetPath = pathname === '/' ? '/index.html' : pathname;
  targetPath = path.normalize(targetPath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(PUBLIC_DIR, targetPath);

  if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    if (path.extname(targetPath)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const fallback = path.join(PUBLIC_DIR, 'index.html');
    const html = await fs.promises.readFile(fallback);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }

  const ext = path.extname(fullPath).toLowerCase();
  const content = await fs.promises.readFile(fullPath);
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
  });
  res.end(content);
}

async function handleRequest(req, res) {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;
  const method = req.method.toUpperCase();
  const store = getStore();

  // CORS preflight for embedded previews
  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-LLM-API-Key, X-LLM-Base-URL, X-LLM-Model',
    });
    res.end();
    return;
  }

  // Health & runtime metadata
  if (method === 'GET' && pathname === '/api/health') {
    const llmCfg = resolveLlmConfig();
    return sendJson(res, 200, {
      ok: true,
      storageEngine: store.getEngineName(),
      hasServerApiKey: Boolean(llmCfg.apiKey),
      defaultModel: llmCfg.model,
      defaultBaseUrl: llmCfg.baseUrl,
    });
  }

  // Standalone shareable preview URL: GET /preview/:projectId(?versionId=...)
  const previewMatch = pathname.match(/^\/preview\/([a-zA-Z0-9_-]+)$/);
  if (method === 'GET' && previewMatch) {
    const projectId = previewMatch[1];
    const data = await store.getProject(projectId);
    if (!data || data.versions.length === 0) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!DOCTYPE html><html><body style="font-family:sans-serif;padding:40px;text-align:center;"><h2>未找到可预览的应用</h2><p>该项目可能尚未生成代码或已被删除。</p></body></html>');
      return;
    }
    const requestedVersionId = parsedUrl.searchParams.get('versionId') || data.project.activeVersionId;
    const version =
      data.versions.find((v) => v.id === requestedVersionId) || data.versions[data.versions.length - 1];
    const html = buildSandboxHtml(version.files, projectId, { origin: getRequestOrigin(req) });
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(html);
    return;
  }

  // GET /api/projects
  if (method === 'GET' && pathname === '/api/projects') {
    const projects = await store.listProjects();
    return sendJson(res, 200, { projects });
  }

  // POST /api/projects
  if (method === 'POST' && pathname === '/api/projects') {
    const body = await readJsonBody(req);
    const project = await store.createProject({
      title: String(body.title || '新应用').slice(0, 60),
      description: String(body.description || '').slice(0, 200),
    });
    return sendJson(res, 201, { project });
  }

  // Project-specific routes
  const projectMatch = pathname.match(/^\/api\/projects\/([a-zA-Z0-9_-]+)(?:\/(.*))?$/);
  if (projectMatch) {
    const projectId = projectMatch[1];
    const subPath = projectMatch[2] || '';

    // GET /api/projects/:id
    if (method === 'GET' && subPath === '') {
      const data = await store.getProject(projectId);
      if (!data) return sendJson(res, 404, { error: '项目不存在' });
      const kv = await store.getAppKv(projectId);
      return sendJson(res, 200, { ...data, kv });
    }

    // PATCH /api/projects/:id
    if (method === 'PATCH' && subPath === '') {
      const body = await readJsonBody(req);
      const updated = await store.updateProject(projectId, {
        title: body.title !== undefined ? String(body.title).slice(0, 60) : undefined,
        description: body.description !== undefined ? String(body.description).slice(0, 200) : undefined,
      });
      if (!updated) return sendJson(res, 404, { error: '项目不存在' });
      return sendJson(res, 200, { project: updated });
    }

    // DELETE /api/projects/:id
    if (method === 'DELETE' && subPath === '') {
      const deleted = await store.deleteProject(projectId);
      if (!deleted) return sendJson(res, 404, { error: '项目不存在' });
      return sendJson(res, 200, { deleted: true });
    }

    // POST /api/projects/:id/versions (Manual code edit -> save as new version)
    if (method === 'POST' && subPath === 'versions') {
      const data = await store.getProject(projectId);
      if (!data) return sendJson(res, 404, { error: '项目不存在' });
      const body = await readJsonBody(req);
      if (!body.files || typeof body.files !== 'object' || !body.files['index.html']) {
        return sendJson(res, 400, { error: '提交的代码文件无效，至少需要包含 index.html' });
      }
      const currentVersion =
        data.versions.find((v) => v.id === data.project.activeVersionId) ||
        data.versions[data.versions.length - 1] ||
        null;
      const version = await store.addVersion(projectId, {
        prompt: body.summary || '手动编辑源代码并应用预览',
        prd: currentVersion ? currentVersion.prd : '',
        architecture: currentVersion ? currentVersion.architecture : '',
        files: body.files,
        summary: body.summary || '已保存手动代码修改并刷新预览。',
      });
      const msg = await store.addMessage(projectId, {
        role: 'assistant',
        content: `已保存手动代码修改为新版本 v${version.versionNumber}，右侧预览已热更新。`,
        versionId: version.id,
      });
      return sendJson(res, 201, { version, message: msg });
    }

    // POST /api/projects/:id/remix (Clone an existing project's active version)
    if (method === 'POST' && subPath === 'remix') {
      const source = await store.getProject(projectId);
      if (!source) return sendJson(res, 404, { error: '源项目不存在' });
      const activeVer =
        source.versions.find((v) => v.id === source.project.activeVersionId) ||
        source.versions[source.versions.length - 1];
      const cloned = await store.createProject({
        title: `${source.project.title} (Remix)`.slice(0, 60),
        description: source.project.description,
      });
      if (activeVer) {
        const newVer = await store.addVersion(cloned.id, {
          prompt: `Remix 自「${source.project.title}」v${activeVer.versionNumber}`,
          prd: activeVer.prd,
          architecture: activeVer.architecture,
          files: activeVer.files,
          summary: `已从「${source.project.title}」克隆代码，可继续通过对话迭代或手动编辑。`,
        });
        await store.addMessage(cloned.id, {
          role: 'assistant',
          content: `已从「${source.project.title}」Remix 创建新项目（v1），你可以直接继续提需求迭代。`,
          versionId: newVer.id,
        });
      }
      const updatedClone = (await store.getProject(cloned.id)).project;
      return sendJson(res, 201, { project: updatedClone });
    }

    // POST /api/projects/:id/rollback
    if (method === 'POST' && subPath === 'rollback') {
      const body = await readJsonBody(req);
      const version = await store.setActiveVersion(projectId, body.versionId);
      if (!version) return sendJson(res, 404, { error: '版本不存在' });
      return sendJson(res, 200, { version });
    }

    // App KV routes: /api/projects/:id/kv and /api/projects/:id/kv/:key
    if (subPath === 'kv' && method === 'GET') {
      const kv = await store.getAppKv(projectId);
      return sendJson(res, 200, { data: kv });
    }

    if (subPath === 'kv' && method === 'DELETE') {
      await store.clearAppKv(projectId);
      return sendJson(res, 200, { cleared: true });
    }

    const kvKeyMatch = subPath.match(/^kv\/(.+)$/);
    if (kvKeyMatch) {
      const key = decodeURIComponent(kvKeyMatch[1]);
      if (method === 'PUT') {
        const body = await readJsonBody(req);
        const saved = await store.setAppKv(projectId, key, body.value);
        return sendJson(res, 200, saved);
      }
      if (method === 'DELETE') {
        await store.deleteAppKv(projectId, key);
        return sendJson(res, 200, { deleted: true });
      }
    }

    // POST /api/projects/:id/generate (SSE streaming multi-agent generation)
    if (method === 'POST' && subPath === 'generate') {
      const data = await store.getProject(projectId);
      if (!data) return sendJson(res, 404, { error: '项目不存在' });

      const body = await readJsonBody(req);
      const prompt = String(body.prompt || '').trim();
      const runtimeError = body.runtimeError || null;
      if (!prompt && !runtimeError) {
        return sendJson(res, 400, { error: '请输入应用需求描述' });
      }

      const llmOverride = extractLlmOverride(req);
      const llmCfg = resolveLlmConfig(llmOverride);
      const limitCheck = rateLimiter.check(getClientIp(req), llmCfg.isByok || !llmCfg.apiKey);
      if (!limitCheck.allowed) {
        return sendJson(res, 429, { error: limitCheck.reason });
      }

      // Open SSE stream
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });

      const emit = (event, payload) => {
        if (res.writableEnded) return;
        res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
      };

      const abortController = new AbortController();
      req.on('close', () => abortController.abort());

      try {
        const userMessageText = runtimeError
          ? `自动修复运行时错误：${runtimeError.message}`
          : prompt;
        await store.addMessage(projectId, { role: 'user', content: userMessageText });

        const currentVersion =
          data.versions.find((v) => v.id === data.project.activeVersionId) ||
          data.versions[data.versions.length - 1] ||
          null;

        const result = await runMultiAgentPipeline({
          prompt: userMessageText,
          history: data.messages,
          currentVersion,
          runtimeError,
          llmOverride,
          emit,
          signal: abortController.signal,
        });

        const version = await store.addVersion(projectId, {
          prompt: userMessageText,
          prd: result.prd,
          architecture: result.architecture,
          files: result.files,
          summary: result.summary,
        });

        if (data.versions.length === 0 && result.appTitle) {
          await store.updateProject(projectId, { title: result.appTitle });
        }

        const assistantMsg = await store.addMessage(projectId, {
          role: 'assistant',
          content: result.summary,
          agentSteps: result.agentSteps,
          versionId: version.id,
        });

        const updatedProject = (await store.getProject(projectId)).project;
        emit('complete', {
          project: updatedProject,
          version,
          message: assistantMsg,
          mode: result.mode,
          qa: result.qa,
        });
      } catch (err) {
        if (!abortController.signal.aborted) {
          emit('error', { message: err.message || '生成过程中出现异常，请重试。' });
        }
      } finally {
        if (!res.writableEnded) res.end();
      }
      return;
    }
  }

  // Serve static frontend files
  if (method === 'GET') {
    return serveStatic(req, res, pathname);
  }

  return sendJson(res, 404, { error: 'Not Found' });
}

function createServer() {
  return http.createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      console.error('[HTTP Error]', err);
      if (!res.headersSent) {
        const status = err.message === 'INVALID_JSON' ? 400 : err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 500;
        sendJson(res, status, { error: err.message || 'Internal Server Error' });
      } else if (!res.writableEnded) {
        res.end();
      }
    });
  });
}

async function start() {
  await initStore();
  const server = createServer();
  return new Promise((resolve) => {
    server.listen(config.port, '0.0.0.0', () => {
      console.log(`[Atoms Mini Studio] Running at http://0.0.0.0:${config.port}`);
      resolve(server);
    });
  });
}

if (require.main === module) {
  start().catch((err) => {
    console.error('[Fatal]', err);
    process.exit(1);
  });
}

module.exports = { createServer, start };
