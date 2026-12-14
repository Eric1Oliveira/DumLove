// Etapa de criação OU conexão do casal.
import { icon } from '../lib/icons.js';
import { $, $$, toast, setLoading } from '../lib/ui.js';
import { createCouple, redeemInvitation } from '../lib/db.js';
import { reload, state } from '../lib/store.js';
import { toInputDate } from '../lib/dates.js';

export function renderCoupleSetup(appEl, mode = 'create') {
  const name = state.profile?.display_name || '';
  appEl.innerHTML = `
    <div class="auth-screen">
      <div class="auth-wrap animate-in">
        <div class="auth-brand">
          <div class="pc-art" style="margin:0 auto var(--sp-4)">${icon('heart')}</div>
          <h1 class="display">Olá, ${escapeHtml(name)}</h1>
          <p>Crie o espaço de vocês ou entre com um convite.</p>
        </div>
        <div class="segment" style="margin-bottom:var(--sp-5)">
          <button data-m="create" class="${mode === 'create' ? 'active' : ''}">Criar espaço</button>
          <button data-m="join" class="${mode === 'join' ? 'active' : ''}">Tenho convite</button>
        </div>
        <div id="coupleBody"></div>
      </div>
    </div>`;

  $$('[data-m]', appEl).forEach((b) => b.addEventListener('click', () => renderCoupleSetup(appEl, b.dataset.m)));
  const body = $('#coupleBody', appEl);
  mode === 'join' ? mountJoin(body) : mountCreate(body);
}

function mountCreate(root) {
  root.innerHTML = `
    <form class="auth-form" novalidate>
      <div class="field">
        <label for="title">Nome do casal <span class="soft">(opcional)</span></label>
        <input class="input" id="title" type="text" placeholder="Ex.: Ana & Léo" maxlength="60">
      </div>
      <div class="field">
        <label for="start">Quando o namoro começou?</label>
        <input class="input" id="start" type="date" max="${toInputDate()}" value="" required>
        <span class="field-hint">É a partir daqui que o contador começa.</span>
      </div>
      <button class="btn btn-primary btn-lg btn-block" type="submit">Criar nosso espaço</button>
    </form>`;

  $('form', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = $('#title', root).value.trim() || null;
    const start_date = $('#start', root).value;
    if (!start_date) return toast('Escolha a data de início.', 'error');
    const btn = $('[type="submit"]', root);
    setLoading(btn, true);
    try {
      await createCouple({ start_date, title });
      await reload();
    } catch (err) {
      setLoading(btn, false);
      toast(err?.message || 'Não foi possível criar o espaço.', 'error');
    }
  });
}

function mountJoin(root) {
  root.innerHTML = `
    <form class="auth-form" novalidate>
      <p class="muted center" style="margin-bottom:var(--sp-2)">Digite o código que seu par compartilhou.</p>
      <div class="field">
        <label for="code">Código do convite</label>
        <input class="input" id="code" type="text" placeholder="Ex.: ABCD1234" maxlength="8" autocapitalize="characters"
               style="text-transform:uppercase;letter-spacing:.14em;text-align:center;font-weight:700" required>
      </div>
      <button class="btn btn-primary btn-lg btn-block" type="submit">Entrar no espaço</button>
    </form>`;

  const input = $('#code', root);
  const pending = sessionStorage.getItem('dl:pendingInvite');
  if (pending) input.value = pending;
  input.addEventListener('input', () => { input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });

  $('form', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = input.value.trim();
    if (code.length < 6) return toast('Código incompleto.', 'error');
    const btn = $('[type="submit"]', root);
    setLoading(btn, true);
    try {
      await redeemInvitation(code);
      sessionStorage.removeItem('dl:pendingInvite');
      toast('Vocês estão conectados! 💕', 'success');
      await reload();
    } catch (err) {
      setLoading(btn, false);
      toast(err?.message || 'Não foi possível entrar.', 'error');
    }
  });
}

function escapeHtml(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
