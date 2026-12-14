// Etapa de perfil — logo após criar a conta. Mantida curta de propósito.
import { icon } from '../lib/icons.js';
import { $, toast, setLoading } from '../lib/ui.js';
import { upsertProfile } from '../lib/db.js';
import { reload, state } from '../lib/store.js';

export function renderProfileSetup(appEl) {
  const suggested = state.user?.email ? state.user.email.split('@')[0] : '';
  appEl.innerHTML = `
    <div class="auth-screen">
      <div class="auth-wrap animate-in">
        <div class="auth-brand">
          <div class="pc-art" style="margin:0 auto var(--sp-4)">${icon('user')}</div>
          <h1 class="display">Como podemos te chamar?</h1>
          <p>Esse é o nome que seu par vai ver.</p>
        </div>
        <form class="auth-form" novalidate>
          <div class="field">
            <label for="name">Seu nome</label>
            <input class="input" id="name" type="text" autocomplete="given-name" placeholder="Ex.: Ana" value="${escapeAttr(suggested)}" maxlength="40" required>
          </div>
          <button class="btn btn-primary btn-lg btn-block" type="submit">Continuar</button>
        </form>
      </div>
    </div>`;

  $('form', appEl).addEventListener('submit', async (e) => {
    e.preventDefault();
    const display_name = $('#name', appEl).value.trim();
    if (display_name.length < 2) return toast('Digite seu nome.', 'error');
    const btn = $('[type="submit"]', appEl);
    setLoading(btn, true);
    try {
      await upsertProfile({ display_name });
      await reload();
    } catch (err) {
      setLoading(btn, false);
      toast(err?.message || 'Não foi possível salvar.', 'error');
    }
  });
}

function escapeAttr(s) { return String(s).replace(/"/g, '&quot;'); }
