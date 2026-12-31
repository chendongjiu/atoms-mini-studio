const config = require('../config');
const { FileStore } = require('./fileStore');
const { PostgresStore } = require('./postgres');

let storeInstance = null;

async function initStore() {
  if (storeInstance) return storeInstance;

  if (config.db.url) {
    try {
      const pgStore = new PostgresStore(config.db.url);
      await pgStore.init();
      storeInstance = pgStore;
      console.log('[DB] Connected to PostgreSQL');
      return storeInstance;
    } catch (err) {
      console.error('[DB] PostgreSQL connection failed, falling back to local FileStore:', err.message);
    }
  }

  const fileStore = new FileStore(config.db.dataDir);
  await fileStore.init();
  storeInstance = fileStore;
  console.log(`[DB] Using local persistent FileStore at ${config.db.dataDir}`);
  return storeInstance;
}

function getStore() {
  if (!storeInstance) {
    throw new Error('Store has not been initialized. Call initStore() first.');
  }
  return storeInstance;
}

module.exports = { initStore, getStore };
