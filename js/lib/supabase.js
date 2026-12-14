// Cliente Supabase (lib vendorizada em assets/vendor/supabase.js — carregada no index.html).
const cfg = (typeof window !== 'undefined' && window.DUMLOVE_CONFIG) || {};

export const SUPA_URL = cfg.SUPABASE_URL || '';
export const SUPA_KEY = cfg.SUPABASE_ANON_KEY || '';

export function isConfigured() {
  if (!SUPA_URL || !SUPA_KEY) return false;
  if (!/^https:\/\/.+\.supabase\.(co|in)/i.test(SUPA_URL)) return false;
  if (/SEU-PROJETO|SUA-CHAVE|YOUR-|XXXX/i.test(SUPA_URL + SUPA_KEY)) return false;
  return true;
}

export const sb = (isConfigured() && window.supabase)
  ? window.supabase.createClient(SUPA_URL, SUPA_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'dumlove.auth',
      },
    })
  : null;
