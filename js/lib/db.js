// Camada de dados — Supabase + cache offline + reenvio de alterações pendentes.
import { sb } from './supabase.js';
import { cacheGet, cacheSet } from './cache.js';
import { addToOutbox, allOutbox, removeFromOutbox, updateOutbox } from './outbox.js';
import { compressImage } from './media.js';

const BUCKET = 'media';

export const isOnline = () => navigator.onLine;

async function uid() {
  const { data } = await sb.auth.getSession();
  return data?.session?.user?.id || null;
}

/* ------------------------- Perfil ------------------------- */
export async function getProfile(userId) {
  const { data, error } = await sb.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function upsertProfile(patch) {
  const id = await uid();
  const { data, error } = await sb.from('profiles').upsert({ id, ...patch }).select().single();
  if (error) throw error;
  return data;
}

/* --------------------- Contexto do casal --------------------- */
export async function getCoupleContext(userId) {
  const { data: mem, error } = await sb
    .from('couple_members')
    .select('couple_id, role, couples(*)')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!mem) return { couple: null, members: [], partner: null };

  const couple = mem.couples;
  const { data: members, error: e2 } = await sb
    .from('couple_members')
    .select('user_id, role, profiles(id, display_name, avatar_url)')
    .eq('couple_id', couple.id);
  if (e2) throw e2;

  const partner = (members || []).map((m) => m.profiles).find((p) => p && p.id !== userId) || null;
  return { couple, members: members || [], partner };
}

export async function createCouple({ start_date, title, cover_path = null }) {
  const id = await uid();
  const { data: couple, error } = await sb
    .from('couples')
    .insert({ created_by: id, start_date, title, cover_path })
    .select().single();
  if (error) throw error;
  const { error: e2 } = await sb.from('couple_members').insert({ couple_id: couple.id, user_id: id, role: 'owner' });
  if (e2) throw e2;
  return couple;
}

export async function updateCouple(coupleId, patch) {
  const { data, error } = await sb.from('couples').update(patch).eq('id', coupleId).select().single();
  if (error) throw error;
  return data;
}

export async function leaveCouple(coupleId) {
  const id = await uid();
  const { error } = await sb.from('couple_members').delete().eq('couple_id', coupleId).eq('user_id', id);
  if (error) throw error;
}

/* ----------------------- Convites ----------------------- */
function genCode() {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 8; i++) s += alphabet[Math.floor(Math.random() * alphabet.length)];
  return s;
}

export async function getOrCreateInvitation(coupleId) {
  const { data: existing } = await sb
    .from('invitations').select('*')
    .eq('couple_id', coupleId).eq('status', 'pending')
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (existing) return existing;
  const id = await uid();
  const { data, error } = await sb
    .from('invitations')
    .insert({ couple_id: coupleId, code: genCode(), created_by: id })
    .select().single();
  if (error) throw error;
  return data;
}

export async function redeemInvitation(code) {
  const { data, error } = await sb.rpc('redeem_invitation', { invite_code: String(code).trim().toUpperCase() });
  if (error) throw new Error(friendlyError(error));
  return data; // couple_id
}

function friendlyError(error) {
  const msg = (error?.message || '').toLowerCase();
  if (msg.includes('inválido') || msg.includes('invalid') || msg.includes('not found')) return 'Convite inválido ou já utilizado.';
  if (msg.includes('já faz parte') || msg.includes('already')) return 'Você já faz parte de um casal.';
  if (msg.includes('completo') || msg.includes('full')) return 'Este casal já está completo.';
  if (msg.includes('próprio') || msg.includes('own')) return 'Você não pode aceitar o próprio convite.';
  return error?.message || 'Não foi possível aceitar o convite.';
}

/* --------------------- Armazenamento --------------------- */
export async function uploadMedia(coupleId, feature, file) {
  const compressed = await compressImage(file);
  const ext = compressed.type === 'image/jpeg' ? 'jpg' : (compressed.type.split('/')[1] || 'bin');
  const path = `${coupleId}/${feature}/${crypto.randomUUID()}.${ext}`;
  const { error } = await sb.storage.from(BUCKET).upload(path, compressed, { contentType: compressed.type, upsert: false });
  if (error) throw error;
  return path;
}

export async function uploadAvatar(file) {
  const id = await uid();
  const compressed = await compressImage(file, { maxDim: 512, quality: 0.85 });
  const path = `avatars/${id}/${crypto.randomUUID()}.jpg`;
  const { error } = await sb.storage.from(BUCKET).upload(path, compressed, { contentType: compressed.type, upsert: false });
  if (error) throw error;
  return path;
}

export async function removeMedia(paths) {
  if (!paths || !paths.length) return;
  try { await sb.storage.from(BUCKET).remove(paths); } catch {}
}

const urlKey = (p) => `dl:url:${p}`;
export async function getSignedUrl(path) {
  if (!path) return null;
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(urlKey(path)) || 'null'); } catch {}
  if (cached && cached.exp - Date.now() > 86400000) return cached.url;
  if (!navigator.onLine) return cached?.url || null;
  const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, 60 * 60 * 24 * 7);
  if (error || !data) return cached?.url || null;
  try { localStorage.setItem(urlKey(path), JSON.stringify({ url: data.signedUrl, exp: Date.now() + 60 * 60 * 24 * 7 * 1000 })); } catch {}
  return data.signedUrl;
}

export async function signPaths(paths) {
  const out = {};
  await Promise.all((paths || []).filter(Boolean).map(async (p) => { out[p] = await getSignedUrl(p); }));
  return out;
}

/* ----------------------- Timeline ----------------------- */
export async function listTimeline(coupleId) {
  const key = `timeline:${coupleId}`;
  if (!navigator.onLine) return cacheGet(key) || [];
  const { data, error } = await sb
    .from('timeline_events')
    .select('*, author:profiles(display_name, avatar_url)')
    .eq('couple_id', coupleId)
    .order('event_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  cacheSet(key, data);
  return data;
}

export async function createTimelineEvent(coupleId, payload, files = []) {
  if (!navigator.onLine) {
    await addToOutbox({ type: 'timeline', coupleId, payload, files });
    return { pending: true };
  }
  const id = await uid();
  const photos = [];
  for (const f of files) photos.push(await uploadMedia(coupleId, 'timeline', f));
  const { data, error } = await sb
    .from('timeline_events')
    .insert({ couple_id: coupleId, author_id: id, photos, ...payload })
    .select('*, author:profiles(display_name, avatar_url)').single();
  if (error) throw error;
  return data;
}

export async function updateTimelineEvent(id, patch) {
  const { data, error } = await sb
    .from('timeline_events').update(patch).eq('id', id)
    .select('*, author:profiles(display_name, avatar_url)').single();
  if (error) throw error;
  return data;
}

export async function deleteTimelineEvent(ev) {
  await removeMedia(ev.photos || []);
  const { error } = await sb.from('timeline_events').delete().eq('id', ev.id);
  if (error) throw error;
}

/* ----------------------- Memórias ----------------------- */
export async function listMemories(coupleId) {
  const key = `memories:${coupleId}`;
  if (!navigator.onLine) return cacheGet(key) || [];
  const { data, error } = await sb
    .from('memories').select('*')
    .eq('couple_id', coupleId)
    .order('taken_on', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  cacheSet(key, data);
  return data;
}

export async function listAlbums(coupleId) {
  const key = `albums:${coupleId}`;
  if (!navigator.onLine) return cacheGet(key) || [];
  const { data, error } = await sb.from('albums').select('*').eq('couple_id', coupleId).order('created_at');
  if (error) throw error;
  cacheSet(key, data);
  return data;
}

export async function createAlbum(coupleId, title) {
  const { data, error } = await sb.from('albums').insert({ couple_id: coupleId, title }).select().single();
  if (error) throw error;
  return data;
}

export async function createMemory(coupleId, payload, file) {
  if (!navigator.onLine) {
    await addToOutbox({ type: 'memory', coupleId, payload, files: file ? [file] : [] });
    return { pending: true };
  }
  const id = await uid();
  const storage_path = await uploadMedia(coupleId, 'memories', file);
  const { data, error } = await sb
    .from('memories')
    .insert({ couple_id: coupleId, author_id: id, storage_path, ...payload })
    .select().single();
  if (error) throw error;
  return data;
}

export async function deleteMemory(mem) {
  await removeMedia([mem.storage_path]);
  const { error } = await sb.from('memories').delete().eq('id', mem.id);
  if (error) throw error;
}

/* ----------------------- Datas especiais ----------------------- */
export async function listSpecialDates(coupleId) {
  const key = `special:${coupleId}`;
  if (!navigator.onLine) return cacheGet(key) || [];
  const { data, error } = await sb
    .from('special_dates').select('*')
    .eq('couple_id', coupleId)
    .order('the_date', { ascending: true });
  if (error) throw error;
  cacheSet(key, data);
  return data;
}

export async function createSpecialDate(coupleId, payload) {
  const id = await uid();
  const { data, error } = await sb
    .from('special_dates').insert({ couple_id: coupleId, created_by: id, ...payload })
    .select().single();
  if (error) throw error;
  return data;
}

export async function updateSpecialDate(id, patch) {
  const { data, error } = await sb.from('special_dates').update(patch).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

export async function deleteSpecialDate(id) {
  const { error } = await sb.from('special_dates').delete().eq('id', id);
  if (error) throw error;
}

/* ----------------------- Planos (presentes / lugares) ----------------------- */
export async function listPlanItems(coupleId, kind) {
  const key = `plan:${coupleId}:${kind}`;
  if (!navigator.onLine) return cacheGet(key) || [];
  const { data, error } = await sb
    .from('plan_items').select('*')
    .eq('couple_id', coupleId).eq('kind', kind)
    .order('favorite', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  cacheSet(key, data);
  return data;
}

export async function createPlanItem(coupleId, payload, file = null) {
  const id = await uid();
  let cover_path = null;
  if (file) cover_path = await uploadMedia(coupleId, 'plans', file);
  const { data, error } = await sb
    .from('plan_items').insert({ couple_id: coupleId, created_by: id, cover_path, ...payload })
    .select().single();
  if (error) throw error;
  return data;
}

export async function updatePlanItem(item, patch, file = null) {
  const extra = { ...patch, updated_at: new Date().toISOString() };
  if (file) extra.cover_path = await uploadMedia(item.couple_id, 'plans', file);
  const { data, error } = await sb.from('plan_items').update(extra).eq('id', item.id).select().single();
  if (error) throw error;
  return data;
}

export async function deletePlanItem(item) {
  if (item.cover_path) await removeMedia([item.cover_path]);
  const { error } = await sb.from('plan_items').delete().eq('id', item.id);
  if (error) throw error;
}

/* ----------------------- Lousa compartilhada ----------------------- */
export async function listStrokes(coupleId) {
  const { data, error } = await sb
    .from('canvas_strokes').select('*')
    .eq('couple_id', coupleId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function insertStroke(coupleId, { color, width, points }) {
  const author_id = await uid();
  const { data, error } = await sb
    .from('canvas_strokes').insert({ couple_id: coupleId, author_id, color, width, points })
    .select().single();
  if (error) throw error;
  return data;
}

export async function deleteStroke(id) {
  const { error } = await sb.from('canvas_strokes').delete().eq('id', id);
  if (error) throw error;
}

export async function clearStrokes(coupleId) {
  const { error } = await sb.from('canvas_strokes').delete().eq('couple_id', coupleId);
  if (error) throw error;
}

// Canal de tempo real (broadcast) para a lousa — não exige replicação ativada no projeto.
export function canvasChannel(coupleId) {
  return sb.channel(`canvas:${coupleId}`, { config: { broadcast: { self: false } } });
}

/* ------------------- Reenvio da fila ------------------- */
export async function processOutbox() {
  if (!navigator.onLine) return 0;
  const items = await allOutbox();
  let done = 0;
  for (const it of items) {
    try {
      if (it.type === 'timeline') await createTimelineEvent(it.coupleId, it.payload, it.files || []);
      else if (it.type === 'memory') await createMemory(it.coupleId, it.payload, (it.files || [])[0]);
      await removeFromOutbox(it.id);
      done++;
    } catch (e) {
      console.warn('[sync] falha ao reenviar item; mantendo na fila', e);
      try {
        await updateOutbox(it.id, {
          attempts: (it.attempts || 0) + 1,
          lastAttemptAt: Date.now(),
          lastError: String(e?.message || 'Falha ao sincronizar').slice(0, 500),
        });
      } catch (queueError) {
        console.warn('[sync] não foi possível atualizar o estado do item', queueError);
      }
      if (!navigator.onLine) break;
      // Mantém o item para nova tentativa futura, sem bloquear os próximos.
    }
  }
  return done;
}
