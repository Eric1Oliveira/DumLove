// Fila de alterações pendentes (outbox) em IndexedDB, para criação offline.
// Guarda os dados e os arquivos (Blobs) e reenvia quando a conexão volta.

const DB_NAME = 'dumlove';
const STORE = 'outbox';
let dbp;

function openDB() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

async function tx(mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    const result = fn(store);
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
  });
}

const listeners = new Set();
export function onOutboxChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { countOutbox().then((n) => listeners.forEach((f) => f(n))); }

export async function addToOutbox(record) {
  const item = { id: `ob_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, createdAt: Date.now(), ...record };
  await tx('readwrite', (s) => s.put(item));
  emit();
  return item;
}

export async function allOutbox() {
  return tx('readonly', (s) => {
    const out = [];
    return new Promise((resolve) => {
      s.openCursor().onsuccess = (e) => {
        const cur = e.target.result;
        if (cur) { out.push(cur.value); cur.continue(); } else resolve(out);
      };
    });
  });
}

export async function removeFromOutbox(id) {
  await tx('readwrite', (s) => s.delete(id));
  emit();
}

export async function updateOutbox(id, patch) {
  await tx('readwrite', (s) => {
    const request = s.get(id);
    request.onsuccess = () => {
      if (request.result) s.put({ ...request.result, ...patch, id });
    };
  });
  emit();
}

export async function countOutbox() {
  return tx('readonly', (s) => new Promise((resolve) => {
    const r = s.count();
    r.onsuccess = () => resolve(r.result);
  }));
}
