// Cache read-through simples em localStorage para leitura offline das telas já vistas.
const PREFIX = 'dl:cache:';

export function cacheGet(key) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

export function cacheSet(key, value) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch {}
}

export function cacheDel(key) {
  try { localStorage.removeItem(PREFIX + key); } catch {}
}

export function cacheClearAll() {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k));
  } catch {}
}
