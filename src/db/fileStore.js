const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class FileStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.filePath = path.join(dataDir, 'atoms-studio.json');
    this.state = {
      projects: [],
      messages: [],
      versions: [],
      appKv: {},
    };
    this._writeQueue = Promise.resolve();
  }

  getEngineName() {
    return 'local-file';
  }

  async init() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw);
        this.state = {
          projects: Array.isArray(parsed.projects) ? parsed.projects : [],
          messages: Array.isArray(parsed.messages) ? parsed.messages : [],
          versions: Array.isArray(parsed.versions) ? parsed.versions : [],
          appKv: parsed.appKv && typeof parsed.appKv === 'object' ? parsed.appKv : {},
        };
      } catch (err) {
        console.warn('[FileStore] Failed to parse existing store, initializing fresh store:', err.message);
        await this._persist();
      }
    } else {
      await this._persist();
    }
  }

  _persist() {
    const snapshot = JSON.stringify(this.state, null, 2);
    const tmpPath = `${this.filePath}.tmp`;
    this._writeQueue = this._writeQueue.then(async () => {
      await fs.promises.writeFile(tmpPath, snapshot, 'utf8');
      await fs.promises.rename(tmpPath, this.filePath);
    });
    return this._writeQueue;
  }

  async listProjects() {
    return [...this.state.projects]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .map((p) => ({
        ...p,
        versionCount: this.state.versions.filter((v) => v.projectId === p.id).length,
        kvCount: Object.keys(this.state.appKv[p.id] || {}).length,
      }));
  }

  async getProject(id) {
    const project = this.state.projects.find((p) => p.id === id);
    if (!project) return null;
    const messages = this.state.messages
      .filter((m) => m.projectId === id)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    const versions = this.state.versions
      .filter((v) => v.projectId === id)
      .sort((a, b) => a.versionNumber - b.versionNumber);
    return { project, messages, versions };
  }

  async createProject({ title, description = '' }) {
    const now = new Date().toISOString();
    const project = {
      id: crypto.randomUUID().slice(0, 12),
      title: title || '未命名应用',
      description,
      activeVersionId: null,
      createdAt: now,
      updatedAt: now,
    };
    this.state.projects.push(project);
    this.state.appKv[project.id] = {};
    await this._persist();
    return project;
  }

  async updateProject(id, patch) {
    const project = this.state.projects.find((p) => p.id === id);
    if (!project) return null;
    if (patch.title !== undefined) project.title = patch.title;
    if (patch.description !== undefined) project.description = patch.description;
    if (patch.activeVersionId !== undefined) project.activeVersionId = patch.activeVersionId;
    project.updatedAt = new Date().toISOString();
    await this._persist();
    return project;
  }

  async deleteProject(id) {
    const idx = this.state.projects.findIndex((p) => p.id === id);
    if (idx === -1) return false;
    this.state.projects.splice(idx, 1);
    this.state.messages = this.state.messages.filter((m) => m.projectId !== id);
    this.state.versions = this.state.versions.filter((v) => v.projectId !== id);
    delete this.state.appKv[id];
    await this._persist();
    return true;
  }

  async addMessage(projectId, { role, content, agentSteps = null, versionId = null }) {
    const msg = {
      id: crypto.randomUUID().slice(0, 12),
      projectId,
      role,
      content,
      agentSteps,
      versionId,
      createdAt: new Date().toISOString(),
    };
    this.state.messages.push(msg);
    const project = this.state.projects.find((p) => p.id === projectId);
    if (project) project.updatedAt = msg.createdAt;
    await this._persist();
    return msg;
  }

  async addVersion(projectId, { prompt, prd = '', architecture = '', files = {}, summary = '' }) {
    const existing = this.state.versions.filter((v) => v.projectId === projectId);
    const nextNum = existing.length > 0 ? Math.max(...existing.map((v) => v.versionNumber)) + 1 : 1;
    const version = {
      id: crypto.randomUUID().slice(0, 12),
      projectId,
      versionNumber: nextNum,
      prompt,
      prd,
      architecture,
      files,
      summary,
      createdAt: new Date().toISOString(),
    };
    this.state.versions.push(version);
    const project = this.state.projects.find((p) => p.id === projectId);
    if (project) {
      project.activeVersionId = version.id;
      project.updatedAt = version.createdAt;
    }
    await this._persist();
    return version;
  }

  async setActiveVersion(projectId, versionId) {
    const project = this.state.projects.find((p) => p.id === projectId);
    const version = this.state.versions.find((v) => v.id === versionId && v.projectId === projectId);
    if (!project || !version) return null;
    project.activeVersionId = version.id;
    project.updatedAt = new Date().toISOString();
    await this._persist();
    return version;
  }

  async getAppKv(projectId) {
    return { ...(this.state.appKv[projectId] || {}) };
  }

  async setAppKv(projectId, key, value) {
    if (!this.state.appKv[projectId]) {
      this.state.appKv[projectId] = {};
    }
    this.state.appKv[projectId][key] = value;
    await this._persist();
    return { key, value };
  }

  async deleteAppKv(projectId, key) {
    if (this.state.appKv[projectId]) {
      delete this.state.appKv[projectId][key];
      await this._persist();
    }
    return true;
  }

  async clearAppKv(projectId) {
    this.state.appKv[projectId] = {};
    await this._persist();
    return true;
  }
}

module.exports = { FileStore };
