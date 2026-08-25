'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const ROOT_COLLECTION = 'us_simulator_v1';

class MemoryRepository {
  constructor(seed = {}) { this.state = structuredClone(seed); this.dashboardPayload = null; }
  async loadState() { return structuredClone(this.state); }
  async saveState(state) { this.state = structuredClone(state); }
  async publishDashboard(payload) { this.dashboardPayload = structuredClone(payload); }
  async readDashboard() { if (!this.dashboardPayload) throw new Error('DASHBOARD_NOT_READY'); return structuredClone(this.dashboardPayload); }
}

class FileRepository {
  constructor(options = {}) {
    this.directory = path.resolve(options.directory || 'runtime');
    this.environment = options.environment || 'staging';
  }
  statePath() { return path.join(this.directory, `${this.environment}-state.json`); }
  dashboardPath() { return path.join(this.directory, `${this.environment}-dashboard.json`); }
  async readJson(file) { try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch (error) { if (error.code === 'ENOENT') return null; throw error; } }
  async writeJson(file, value) { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, JSON.stringify(value, null, 2), 'utf8'); }
  async loadState() { return await this.readJson(this.statePath()) || {}; }
  async saveState(state) { await this.writeJson(this.statePath(), state); }
  async publishDashboard(payload) { await this.writeJson(this.dashboardPath(), payload); }
  async readDashboard() { const value = await this.readJson(this.dashboardPath()); if (!value) throw new Error('DASHBOARD_NOT_READY'); return value; }
}

class GoogleRepository {
  constructor(options = {}) {
    if (!options.bucket) throw new Error('US_SIM_GCS_BUCKET is required');
    if (!/^(staging|production)$/.test(options.environment || '')) throw new Error('US simulator environment must be staging or production');
    const { Firestore } = require('@google-cloud/firestore');
    const { Storage } = require('@google-cloud/storage');
    this.environment = options.environment;
    this.firestore = new Firestore({ databaseId: options.databaseId });
    this.bucket = new Storage().bucket(options.bucket);
  }
  stateDocument() { return this.firestore.doc(`${ROOT_COLLECTION}/${this.environment}/runtime/state`); }
  dashboardFile() { return this.bucket.file(`us-simulator/${this.environment}/public/dashboard.json`); }
  async loadState() { const snapshot = await this.stateDocument().get(); return snapshot.exists ? snapshot.data() : {}; }
  async saveState(state) { await this.stateDocument().set(state); }
  async publishDashboard(payload) { await this.dashboardFile().save(JSON.stringify(payload), { contentType: 'application/json', cacheControl: 'public,max-age=15' }); }
  async readDashboard() { const [content] = await this.dashboardFile().download(); return JSON.parse(content.toString('utf8')); }
}

function repositoryFromEnvironment(env = process.env) {
  const environment = env.US_SIM_ENV || 'staging';
  if (env.US_SIM_GCS_BUCKET) return new GoogleRepository({ bucket: env.US_SIM_GCS_BUCKET, environment, databaseId: env.US_SIM_FIRESTORE_DATABASE_ID });
  return new FileRepository({ directory: env.US_SIM_RUNTIME_DIR || 'runtime', environment });
}

module.exports = { FileRepository, GoogleRepository, MemoryRepository, ROOT_COLLECTION, repositoryFromEnvironment };
