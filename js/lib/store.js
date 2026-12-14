// Estado global do app (sessão, perfil, casal) com cache para abertura offline.
import { sb } from './supabase.js';
import { getProfile, getCoupleContext } from './db.js';
import { cacheGet, cacheSet } from './cache.js';

export const state = {
  session: null,
  user: null,
  profile: null,
  couple: null,
  members: [],
  partner: null,
};

const subs = new Set();
export function subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }
export function notify() { subs.forEach((f) => f(state)); }

export function status() {
  if (!state.user) return 'anon';
  if (!state.profile) return 'need-profile';
  if (!state.couple) return 'need-couple';
  return 'ready';
}

export async function refreshSession() {
  const { data } = await sb.auth.getSession();
  state.session = data.session || null;
  state.user = data.session?.user || null;
}

export async function loadContext() {
  if (!state.user) {
    Object.assign(state, { profile: null, couple: null, members: [], partner: null });
    return;
  }
  const ck = `context:${state.user.id}`;

  if (!navigator.onLine) {
    const c = cacheGet(ck);
    if (c) Object.assign(state, { profile: c.profile, couple: c.couple, members: c.members, partner: c.partner });
    return;
  }

  const profile = await getProfile(state.user.id);
  state.profile = profile;
  if (profile) {
    const ctx = await getCoupleContext(state.user.id);
    Object.assign(state, { couple: ctx.couple, members: ctx.members, partner: ctx.partner });
  } else {
    Object.assign(state, { couple: null, members: [], partner: null });
  }
  cacheSet(ck, { profile: state.profile, couple: state.couple, members: state.members, partner: state.partner });
}

const withTimeout = (ms, promise) =>
  Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

export async function reload() {
  try { await withTimeout(10000, refreshSession()); } catch (e) { console.warn('[store] refreshSession:', e.message); }
  try { await withTimeout(10000, loadContext()); } catch (e) { console.warn('[store] loadContext:', e.message); }
  notify();
}

export async function signOut() {
  try { await sb.auth.signOut(); } catch {}
  Object.assign(state, { session: null, user: null, profile: null, couple: null, members: [], partner: null });
  notify();
}
