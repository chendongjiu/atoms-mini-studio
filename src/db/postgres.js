const crypto = require('crypto');

class PostgresStore {
  constructor(connectionString) {
    this.connectionString = connectionString;
    this.pool = null;
  }

  getEngineName() {
    return 'postgresql';
  }

  async init() {
    const { Pool } = require('pg');
    const useSsl =
      this.connectionString.includes('sslmode=require') ||
      this.connectionString.includes('neon.tech') ||
      this.connectionString.includes('supabase');

    this.pool = new Pool({
      connectionString: this.connectionString,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
      max: 10,
      idleTimeoutMillis: 30000,
    });

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT DEFAULT '',
        active_version_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS versions (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        version_number INTEGER NOT NULL,
        prompt TEXT NOT NULL,
        prd TEXT DEFAULT '',
        architecture TEXT DEFAULT '',
        files JSONB NOT NULL DEFAULT '{}'::jsonb,
        summary TEXT DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        agent_steps JSONB,
        version_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS app_kv (
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        key TEXT NOT NULL,
        value JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (project_id, key)
      );

      CREATE INDEX IF NOT EXISTS idx_versions_project ON versions(project_id, version_number);
      CREATE INDEX IF NOT EXISTS idx_messages_project ON messages(project_id, created_at);
    `);
  }

  _mapProject(row) {
    return {
      id: row.id,
      title: row.title,
      description: row.description || '',
      activeVersionId: row.active_version_id || null,
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
      ...(row.version_count !== undefined ? { versionCount: parseInt(row.version_count, 10) } : {}),
      ...(row.kv_count !== undefined ? { kvCount: parseInt(row.kv_count, 10) } : {}),
    };
  }

  _mapMessage(row) {
    return {
      id: row.id,
      projectId: row.project_id,
      role: row.role,
      content: row.content,
      agentSteps: row.agent_steps || null,
      versionId: row.version_id || null,
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  _mapVersion(row) {
    return {
      id: row.id,
      projectId: row.project_id,
      versionNumber: row.version_number,
      prompt: row.prompt,
      prd: row.prd || '',
      architecture: row.architecture || '',
      files: row.files || {},
      summary: row.summary || '',
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  async listProjects() {
    const res = await this.pool.query(`
      SELECT p.*,
        (SELECT COUNT(*) FROM versions v WHERE v.project_id = p.id) AS version_count,
        (SELECT COUNT(*) FROM app_kv k WHERE k.project_id = p.id) AS kv_count
      FROM projects p
      ORDER BY p.updated_at DESC
    `);
    return res.rows.map((r) => this._mapProject(r));
  }

  async getProject(id) {
    const pRes = await this.pool.query('SELECT * FROM projects WHERE id = $1', [id]);
    if (pRes.rows.length === 0) return null;
    const [mRes, vRes] = await Promise.all([
      this.pool.query('SELECT * FROM messages WHERE project_id = $1 ORDER BY created_at ASC', [id]),
      this.pool.query('SELECT * FROM versions WHERE project_id = $1 ORDER BY version_number ASC', [id]),
    ]);
    return {
      project: this._mapProject(pRes.rows[0]),
      messages: mRes.rows.map((r) => this._mapMessage(r)),
      versions: vRes.rows.map((r) => this._mapVersion(r)),
    };
  }

  async createProject({ title, description = '' }) {
    const id = crypto.randomUUID().slice(0, 12);
    const res = await this.pool.query(
      `INSERT INTO projects (id, title, description) VALUES ($1, $2, $3) RETURNING *`,
      [id, title || '未命名应用', description]
    );
    return this._mapProject(res.rows[0]);
  }

  async updateProject(id, patch) {
    const sets = ['updated_at = NOW()'];
    const vals = [];
    let idx = 1;

    if (patch.title !== undefined) {
      sets.push(`title = $${idx++}`);
      vals.push(patch.title);
    }
    if (patch.description !== undefined) {
      sets.push(`description = $${idx++}`);
      vals.push(patch.description);
    }
    if (patch.activeVersionId !== undefined) {
      sets.push(`active_version_id = $${idx++}`);
      vals.push(patch.activeVersionId);
    }
    vals.push(id);

    const res = await this.pool.query(
      `UPDATE projects SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`,
      vals
    );
    return res.rows[0] ? this._mapProject(res.rows[0]) : null;
  }

  async deleteProject(id) {
    const res = await this.pool.query('DELETE FROM projects WHERE id = $1', [id]);
    return res.rowCount > 0;
  }

  async addMessage(projectId, { role, content, agentSteps = null, versionId = null }) {
    const id = crypto.randomUUID().slice(0, 12);
    const res = await this.pool.query(
      `INSERT INTO messages (id, project_id, role, content, agent_steps, version_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [id, projectId, role, content, agentSteps ? JSON.stringify(agentSteps) : null, versionId]
    );
    await this.pool.query('UPDATE projects SET updated_at = NOW() WHERE id = $1', [projectId]);
    return this._mapMessage(res.rows[0]);
  }

  async addVersion(projectId, { prompt, prd = '', architecture = '', files = {}, summary = '' }) {
    const id = crypto.randomUUID().slice(0, 12);
    const numRes = await this.pool.query(
      'SELECT COALESCE(MAX(version_number), 0) + 1 AS next_num FROM versions WHERE project_id = $1',
      [projectId]
    );
    const nextNum = parseInt(numRes.rows[0].next_num, 10);
    const res = await this.pool.query(
      `INSERT INTO versions (id, project_id, version_number, prompt, prd, architecture, files, summary)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [id, projectId, nextNum, prompt, prd, architecture, JSON.stringify(files), summary]
    );
    await this.pool.query(
      'UPDATE projects SET active_version_id = $1, updated_at = NOW() WHERE id = $2',
      [id, projectId]
    );
    return this._mapVersion(res.rows[0]);
  }

  async setActiveVersion(projectId, versionId) {
    const vRes = await this.pool.query(
      'SELECT * FROM versions WHERE id = $1 AND project_id = $2',
      [versionId, projectId]
    );
    if (vRes.rows.length === 0) return null;
    await this.pool.query(
      'UPDATE projects SET active_version_id = $1, updated_at = NOW() WHERE id = $2',
      [versionId, projectId]
    );
    return this._mapVersion(vRes.rows[0]);
  }

  async getAppKv(projectId) {
    const res = await this.pool.query('SELECT key, value FROM app_kv WHERE project_id = $1', [projectId]);
    const out = {};
    for (const row of res.rows) {
      out[row.key] = row.value;
    }
    return out;
  }

  async setAppKv(projectId, key, value) {
    await this.pool.query(
      `INSERT INTO app_kv (project_id, key, value, updated_at)
       VALUES ($1, $2, $3::jsonb, NOW())
       ON CONFLICT (project_id, key)
       DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [projectId, key, JSON.stringify(value)]
    );
    return { key, value };
  }

  async deleteAppKv(projectId, key) {
    await this.pool.query('DELETE FROM app_kv WHERE project_id = $1 AND key = $2', [projectId, key]);
    return true;
  }

  async clearAppKv(projectId) {
    await this.pool.query('DELETE FROM app_kv WHERE project_id = $1', [projectId]);
    return true;
  }
}

module.exports = { PostgresStore };
