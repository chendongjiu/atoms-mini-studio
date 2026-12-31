const assert = require('assert');
const os = require('os');
const path = require('path');
const fs = require('fs');

const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'atoms-mini-test-'));
process.env.DATA_DIR = testDataDir;
process.env.PORT = '0';
process.env.LLM_API_KEY = '';
process.env.DATABASE_URL = '';

const { initStore } = require('../src/db');
const { createServer } = require('../src/server');

async function runTests() {
  await initStore();
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Health check
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.strictEqual(healthRes.status, 200);
    const health = await healthRes.json();
    assert.strictEqual(health.ok, true);
    console.log('✓ 1. /api/health passed');

    // 2. Create project
    const createRes = await fetch(`${baseUrl}/api/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '测试记账本' }),
    });
    assert.strictEqual(createRes.status, 201);
    const { project } = await createRes.json();
    assert.ok(project.id);
    console.log('✓ 2. POST /api/projects passed');

    // 3. Generate v1 via SSE stream
    const genRes = await fetch(`${baseUrl}/api/projects/${project.id}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: '帮我做一个极简收支记账本' }),
    });
    assert.strictEqual(genRes.status, 200);
    const sseText = await genRes.text();
    const v1Payload = JSON.parse(sseText.match(/event: complete\ndata: (.+)\n/)[1]);
    assert.strictEqual(v1Payload.version.versionNumber, 1);
    console.log('✓ 3. SSE multi-agent generation (v1) passed');

    // 4. Generate v2 iteration
    const gen2Res = await fetch(`${baseUrl}/api/projects/${project.id}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: '把界面改成深色模式' }),
    });
    const sseText2 = await gen2Res.text();
    const complete2 = JSON.parse(sseText2.match(/event: complete\ndata: (.+)\n/)[1]);
    assert.strictEqual(complete2.version.versionNumber, 2);
    console.log('✓ 4. Iterative generation (v2) passed');

    // 5. Manual code edit -> save v3
    const editedFiles = {
      ...complete2.version.files,
      'index.html': complete2.version.files['index.html'].replace('极简收支记账本', '极简收支记账本 Pro'),
    };
    const editRes = await fetch(`${baseUrl}/api/projects/${project.id}/versions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ files: editedFiles, summary: '手动微调标题' }),
    });
    assert.strictEqual(editRes.status, 201);
    const editJson = await editRes.json();
    assert.strictEqual(editJson.version.versionNumber, 3);
    console.log('✓ 5. Manual code edit save (v3) passed');

    // 6. Remix project
    const remixRes = await fetch(`${baseUrl}/api/projects/${project.id}/remix`, { method: 'POST' });
    assert.strictEqual(remixRes.status, 201);
    const remixJson = await remixRes.json();
    assert.ok(remixJson.project.id && remixJson.project.id !== project.id);
    assert.ok(remixJson.project.title.includes('(Remix)'));
    console.log('✓ 6. Project Remix passed');

    // 7. Rollback to v1
    const rbRes = await fetch(`${baseUrl}/api/projects/${project.id}/rollback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ versionId: v1Payload.version.id }),
    });
    assert.strictEqual(rbRes.status, 200);
    console.log('✓ 7. Version rollback passed');

    // 8. Standalone preview HTML with AtomsDB & runtime error bridge
    const previewRes = await fetch(`${baseUrl}/preview/${project.id}`);
    assert.strictEqual(previewRes.status, 200);
    const previewHtml = await previewRes.text();
    assert.ok(previewHtml.includes('window.AtomsDB'));
    assert.ok(previewHtml.includes('atoms:runtime-error'));
    console.log('✓ 8. Standalone /preview/:id injection passed');

    // 9. Cloud KV persistence API
    await fetch(`${baseUrl}/api/projects/${project.id}/kv/ledger_records`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: [{ id: '1', amount: 88.5 }] }),
    });
    const getKv = await (await fetch(`${baseUrl}/api/projects/${project.id}/kv`)).json();
    assert.strictEqual(getKv.data.ledger_records[0].amount, 88.5);
    console.log('✓ 9. Cloud KV persistence passed');

    // 10. Delete both projects
    await fetch(`${baseUrl}/api/projects/${project.id}`, { method: 'DELETE' });
    await fetch(`${baseUrl}/api/projects/${remixJson.project.id}`, { method: 'DELETE' });
    const afterDel = await fetch(`${baseUrl}/api/projects/${project.id}`);
    assert.strictEqual(afterDel.status, 404);
    console.log('✓ 10. Project deletion passed');

    console.log('\nAll 10 end-to-end smoke tests passed!');
  } finally {
    server.close();
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('Smoke test failed:', err);
  process.exit(1);
});
