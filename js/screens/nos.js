// Nós — perfil, par, convite e configurações do casal.
import { icon, heartFilled } from '../lib/icons.js';
import { $, sheet, toast, setLoading, confirmDialog, escapeHtml, initials } from '../lib/ui.js';
import { state, signOut, reload } from '../lib/store.js';
import { leaveCouple, upsertProfile, uploadAvatar, getSignedUrl } from '../lib/db.js';
import { createUploader } from '../lib/uploader.js';
import { openInviteSheet, openCoupleEditor } from './couple-actions.js';
import { formatDate, breakdownText } from '../lib/dates.js';

export async function render(root) {
  const { couple, profile, partner } = state;

  root.innerHTML = `
    <div class="view-pad animate-in">
      <div class="desktop-head"><h1 class="display">Nós</h1></div>
      <div class="card">
        <div class="pair">
          <span class="avatar avatar-lg" data-av="me">${initials(profile?.display_name)}</span>
          <span class="heart">${heartFilled()}</span>
          <span class="avatar avatar-lg" data-av="partner">${partner ? initials(partner.display_name) : icon('plus')}</span>
        </div>
        <div class="center" style="padding:0 var(--sp-5) var(--sp-5)">
          <h2 class="display">${escapeHtml(couple.title || [profile?.display_name, partner?.display_name].filter(Boolean).join(' & '))}</h2>
          <p class="muted" style="margin-top:4px">${couple.start_date ? `Juntos há ${escapeHtml(breakdownText(couple.start_date))}` : ''}</p>
          <p class="soft" style="font-size:.84rem;margin-top:2px">${partner ? '' : 'Aguardando seu par entrar'}</p>
        </div>
      </div>

      <div class="section" style="margin-top:var(--sp-6)">
        <div class="list-group">
          ${!partner ? `<button class="list-row" data-invite><span class="lr-ic">${icon('gift')}</span><span class="lr-text"><strong>Convidar meu par</strong><span>Compartilhe o código do convite</span></span>${icon('chevronRight', 'chev')}</button>` : ''}
          <button class="list-row" data-space><span class="lr-ic">${icon('heart')}</span><span class="lr-text"><strong>Nosso espaço</strong><span>Capa, nome e data de início</span></span>${icon('chevronRight', 'chev')}</button>
          <button class="list-row" data-name><span class="lr-ic">${icon('user')}</span><span class="lr-text"><strong>Meu perfil</strong><span>${escapeHtml(profile?.display_name || '')}</span></span>${icon('chevronRight', 'chev')}</button>
        </div>
      </div>

      <div class="section">
        <div class="list-group">
          <button class="list-row" data-logout><span class="lr-ic">${icon('logout')}</span><span class="lr-text"><strong>Sair da conta</strong></span></button>
          <button class="list-row danger" data-leave><span class="lr-ic">${icon('trash')}</span><span class="lr-text"><strong>Sair do casal</strong><span>Você deixa de ver o conteúdo compartilhado</span></span></button>
        </div>
      </div>

      <p class="center soft" style="font-size:.8rem;padding:var(--sp-4) 0">DumLove · DUMTech · v0.1.0</p>
    </div>`;

  // Avatares (assinar se houver)
  if (profile?.avatar_url) setAvatar($('[data-av="me"]', root), profile.avatar_url);
  if (partner?.avatar_url) setAvatar($('[data-av="partner"]', root), partner.avatar_url);

  $('[data-invite]', root)?.addEventListener('click', openInviteSheet);
  $('[data-space]', root).addEventListener('click', openCoupleEditor);
  $('[data-name]', root).addEventListener('click', openProfileEditor);

  $('[data-logout]', root).addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Sair da conta?', message: 'Você poderá entrar novamente quando quiser.', confirmText: 'Sair' });
    if (ok) await signOut();
  });

  $('[data-leave]', root).addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Sair do casal?', message: 'Você deixará de ver as memórias e a história compartilhadas. Esta ação não apaga o conteúdo do seu par.', confirmText: 'Sair do casal', danger: true });
    if (!ok) return;
    try {
      await leaveCouple(couple.id);
      toast('Você saiu do casal.', 'success');
      await reload();
    } catch (e) { toast('Não foi possível sair agora.', 'error'); }
  });
}

async function setAvatar(el, path) {
  const url = await getSignedUrl(path);
  if (url && el) el.innerHTML = `<img src="${url}" alt="" style="width:100%;height:100%;object-fit:cover">`;
}

function openProfileEditor() {
  const p = state.profile;
  const ctrl = sheet({
    title: 'Meu perfil',
    bodyHTML: `
      <div class="field"><label>Foto <span class="soft">(opcional)</span></label><div id="avUp"></div></div>
      <div class="field">
        <label for="pname">Seu nome</label>
        <input class="input" id="pname" type="text" maxlength="40" value="${attr(p?.display_name)}" required>
      </div>`,
    footerHTML: `<button class="btn btn-ghost grow" data-close>Cancelar</button><button class="btn btn-primary grow" data-save>Salvar</button>`,
  });
  const root = ctrl.el;
  const up = createUploader($('#avUp', root), { multiple: false, max: 1 });

  $('[data-save]', root).addEventListener('click', async () => {
    const display_name = $('#pname', root).value.trim();
    if (display_name.length < 2) return toast('Digite seu nome.', 'error');
    const btn = $('[data-save]', root);
    setLoading(btn, true);
    try {
      const patch = { display_name };
      const files = up.getFiles();
      if (files[0]) patch.avatar_url = await uploadAvatar(files[0]);
      await upsertProfile(patch);
      up.destroy();
      ctrl.close();
      await reload();
      toast('Perfil atualizado.', 'success');
    } catch (err) {
      setLoading(btn, false);
      toast(err?.message || 'Não foi possível salvar.', 'error');
    }
  });
}

function attr(s) { return String(s ?? '').replace(/"/g, '&quot;'); }
