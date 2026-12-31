function escapeScriptClose(str) {
  return String(str || '').replace(/<\/script/gi, '<\\/script');
}

/**
 * Builds the runtime HTML injected into the preview iframe or standalone /preview/:id route.
 * Automatically injects:
 *   1. window.AtomsDB — cloud KV persistence SDK backed by /api/projects/:id/kv (with localStorage fallback)
 *   2. Runtime error bridge — reports uncaught exceptions & rejected promises back to parent Studio for AI Auto-Fix
 */
function buildSandboxHtml(files = {}, projectId = 'preview', { origin = '' } = {}) {
  let html =
    files['index.html'] ||
    '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>App</title></head><body><div id="app"></div></body></html>';
  const css = files['styles.css'] || '';
  const js = files['app.js'] || '';

  const safeProjectId = JSON.stringify(String(projectId));
  const safeOrigin = JSON.stringify(String(origin || ''));

  const runtimeBridge = `
<script>
(function() {
  const PROJECT_ID = ${safeProjectId};
  const API_ORIGIN = ${safeOrigin} || (window.location.origin && window.location.origin !== 'null' ? window.location.origin : '');
  const LS_PREFIX = 'atoms_kv_' + PROJECT_ID + '_';

  function notifyParent(payload) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(payload, '*');
      }
    } catch (_) {}
  }

  function safeLocalGet(key, fallback) {
    try {
      const raw = localStorage.getItem(LS_PREFIX + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  function safeLocalSet(key, value) {
    try {
      localStorage.setItem(LS_PREFIX + key, JSON.stringify(value));
    } catch (_) {}
  }

  function safeLocalRemove(key) {
    try {
      localStorage.removeItem(LS_PREFIX + key);
    } catch (_) {}
  }

  window.AtomsDB = {
    async getAll() {
      if (API_ORIGIN) {
        try {
          const res = await fetch(API_ORIGIN + '/api/projects/' + encodeURIComponent(PROJECT_ID) + '/kv');
          if (res.ok) {
            const json = await res.json();
            return json.data || {};
          }
        } catch (_) {}
      }
      return {};
    },
    async get(key, fallback = null) {
      if (API_ORIGIN) {
        try {
          const res = await fetch(API_ORIGIN + '/api/projects/' + encodeURIComponent(PROJECT_ID) + '/kv');
          if (res.ok) {
            const json = await res.json();
            if (json.data && Object.prototype.hasOwnProperty.call(json.data, key)) {
              safeLocalSet(key, json.data[key]);
              return json.data[key];
            }
          }
        } catch (_) {}
      }
      return safeLocalGet(key, fallback);
    },
    async set(key, value) {
      safeLocalSet(key, value);
      if (API_ORIGIN) {
        try {
          await fetch(API_ORIGIN + '/api/projects/' + encodeURIComponent(PROJECT_ID) + '/kv/' + encodeURIComponent(key), {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ value })
          });
        } catch (_) {}
      }
      notifyParent({ type: 'atoms:db-sync', projectId: PROJECT_ID, key, action: 'set', timestamp: Date.now() });
      return value;
    },
    async remove(key) {
      safeLocalRemove(key);
      if (API_ORIGIN) {
        try {
          await fetch(API_ORIGIN + '/api/projects/' + encodeURIComponent(PROJECT_ID) + '/kv/' + encodeURIComponent(key), {
            method: 'DELETE'
          });
        } catch (_) {}
      }
      notifyParent({ type: 'atoms:db-sync', projectId: PROJECT_ID, key, action: 'remove', timestamp: Date.now() });
    }
  };

  window.addEventListener('error', function(event) {
    notifyParent({
      type: 'atoms:runtime-error',
      projectId: PROJECT_ID,
      message: event.message || 'Runtime Error',
      line: event.lineno || null,
      stack: event.error && event.error.stack ? String(event.error.stack).slice(0, 800) : ''
    });
  });

  window.addEventListener('unhandledrejection', function(event) {
    const reason = event.reason;
    notifyParent({
      type: 'atoms:runtime-error',
      projectId: PROJECT_ID,
      message: reason && reason.message ? reason.message : String(reason || 'Unhandled Promise Rejection'),
      line: null,
      stack: reason && reason.stack ? String(reason.stack).slice(0, 800) : ''
    });
  });
})();
</script>`;

  // Replace external stylesheet/script links (supporting ./, /, or bare relative names)
  const linkRegex = /<link[^>]+href=["'](?:\.?\/)?styles\.css["'][^>]*>/i;
  let cssInjected = false;
  if (linkRegex.test(html)) {
    html = html.replace(linkRegex, css ? `<style>\n${css}\n</style>` : '');
    cssInjected = true;
  }

  const scriptRegex = /<script[^>]+src=["'](?:\.?\/)?app\.js["'][^>]*>\s*<\/script>/i;
  let jsInjected = false;
  if (scriptRegex.test(html)) {
    html = html.replace(scriptRegex, js ? `<script>\n${escapeScriptClose(js)}\n</script>` : '');
    jsInjected = true;
  }

  // Inject runtimeBridge (and CSS if not yet injected) into <head>
  const headInjection = `${runtimeBridge}${css && !cssInjected ? `\n<style>\n${css}\n</style>` : ''}`;
  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head[^>]*>/i, (match) => `${match}\n${headInjection}`);
  } else {
    html = `${headInjection}\n${html}`;
  }

  // Inject JS before </body> if not yet injected
  if (js && !jsInjected) {
    const bodyInjection = `\n<script>\n${escapeScriptClose(js)}\n</script>\n`;
    if (/<\/body>/i.test(html)) {
      html = html.replace(/<\/body>/i, `${bodyInjection}</body>`);
    } else {
      html = `${html}${bodyInjection}`;
    }
  }

  return html;
}

module.exports = { buildSandboxHtml };
