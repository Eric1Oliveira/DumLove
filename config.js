/* =========================================================================
   DumLove — Configuração do Supabase
   -------------------------------------------------------------------------
   Valores em:  Supabase → Project Settings → API

   - SUPABASE_URL:      "Project URL"
   - SUPABASE_ANON_KEY: chave pública ("publishable" ou a antiga "anon public")
                        — pode ficar no front-end; quem protege os dados é a RLS.

   NUNCA use a chave "secret" / "service_role" aqui.
   Passo a passo completo no README.md.
   ========================================================================= */
window.DUMLOVE_CONFIG = {
  SUPABASE_URL: 'https://nbuwbktspyqqivnahblx.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_otf4VutPvyPIEoCz8jnl3g_wmmzQBRU',
};
