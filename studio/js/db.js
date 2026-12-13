// IndexedDB storage: projects, uploaded files (with their extracted text) and generated outputs.
// Everything stays in this browser. Settings (API key, model) live in localStorage.
const DB_NAME = 'study-site-maker';
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      db.createObjectStore('projects', { keyPath: 'id' });
      const f = db.createObjectStore('files', { keyPath: 'id' });
      f.createIndex('pid', 'pid');
      const o = db.createObjectStore('outputs', { keyPath: ['pid', 'key'] });
      o.createIndex('pid', 'pid');
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return dbp;
}

function req(r) {
  return new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
}

async function tx(store, mode, fn) {
  const db = await open();
  const t = db.transaction(store, mode);
  const out = await fn(t.objectStore(store));
  await new Promise((resolve, reject) => { t.oncomplete = resolve; t.onerror = () => reject(t.error); t.onabort = () => reject(t.error); });
  return out;
}

export const db = {
  get: (store, key) => tx(store, 'readonly', s => req(s.get(key))),
  put: (store, val) => tx(store, 'readwrite', s => req(s.put(val))),
  del: (store, key) => tx(store, 'readwrite', s => req(s.delete(key))),
  all: (store) => tx(store, 'readonly', s => req(s.getAll())),
  byPid: (store, pid) => tx(store, 'readonly', s => req(s.index('pid').getAll(pid))),
  async delPid(store, pid) {
    const rows = await this.byPid(store, pid);
    return tx(store, 'readwrite', s => Promise.all(rows.map(r => req(s.delete(store === 'outputs' ? [r.pid, r.key] : r.id)))));
  },
};

export const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// ---- settings
const SKEY = 'ssm-settings';
export const DEFAULTS = {
  apiKey: '', model: 'claude-opus-5-5', effort: 'medium', webVideos: true,
  ghToken: '', ghRepo: '', ghBranch: 'main', baseURL: '',
};
export function getSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SKEY) || '{}') }; } catch (e) { return { ...DEFAULTS }; }
}
export function setSettings(patch) {
  const s = { ...getSettings(), ...patch };
  localStorage.setItem(SKEY, JSON.stringify(s));
  return s;
}

// ---- outputs helpers
export async function getOut(pid, key) { return db.get('outputs', [pid, key]); }
export async function putOut(pid, key, data, extra = {}) {
  return db.put('outputs', { pid, key, data, at: Date.now(), ...extra });
}
export async function allOut(pid) {
  const rows = await db.byPid('outputs', pid);
  return Object.fromEntries(rows.map(r => [r.key, r]));
}
