// Tela exibida quando o Supabase ainda não foi configurado em config.js.
import { icon } from '../lib/icons.js';
import { SUPA_URL } from '../lib/supabase.js';

export function renderSetup(appEl) {
  appEl.innerHTML = `
    <div class="page-center animate-in">
      <div class="pc-art">${icon('key')}</div>
      <h1 class="display">Quase lá</h1>
      <p class="muted" style="max-width:42ch">
        O DumLove precisa das credenciais do seu projeto Supabase para funcionar.
        Abra <strong>config.js</strong> e preencha os dois valores abaixo.
      </p>
      <pre>window.DUMLOVE_CONFIG = {
  SUPABASE_URL: "https://seu-projeto.supabase.co",
  SUPABASE_ANON_KEY: "sua-chave-anon-publica"
};</pre>
      <p class="muted" style="font-size:.85rem">
        Encontre em <strong>Supabase → Project Settings → API</strong>.
        O passo a passo completo (incluindo o SQL do banco) está no <strong>README.md</strong>.
      </p>
      ${SUPA_URL ? `<p class="soft" style="font-size:.8rem">Valor atual: ${SUPA_URL}</p>` : ''}
      <button class="btn btn-primary" onclick="location.reload()">Recarregar</button>
    </div>`;
}
