// Ações do casal compartilhadas entre telas: convite e edição do espaço.
import { icon } from '../lib/icons.js';
import { $, sheet, toast, setLoading } from '../lib/ui.js';
import { getOrCreateInvitation, updateCouple, uploadMedia } from '../lib/db.js';
import { createUploader } from '../lib/uploader.js';
import { toInputDate } from '../lib/dates.js';
import { state, reload } from '../lib/store.js';

export async function openInviteSheet() {
  const couple = state.couple;
  const ctrl = sheet({
    title: 'Convide seu par',
    bodyHTML: '<div class="loader-center"><span class="spinner spinner-lg"></span></div>',
  });
  const body = $('.sheet-body', ctrl.el);
  try {
    const inv = await getOrCreateInvitation(couple.id);
    const link = `${location.origin}${location.pathname}#/join?code=${inv.code}`;
    body.innerHTML = `
      <p class="muted center" style="line-height:1.6">Compartilhe o código abaixo. Quando seu par entrar, o espaço de vocês fica completo.</p>
      <div class="invite-code">${inv.code}</div>
      <div class="row gap-3">
        <button class="btn btn-outline grow" data-copy>${icon('copy')}<span>Copiar</span></button>
        <button class="btn btn-primary grow" data-share>${icon('share')}<span>Compartilhar</span></button>
      </div>`;

    $('[data-copy]', body).addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(inv.code); toast('Código copiado!', 'success'); }
      catch { toast('Copie manualmente: ' + inv.code); }
    });
    $('[data-share]', body).addEventListener('click', async () => {
      const text = `Vem construir nossa história no DumLove 💕\nCódigo: ${inv.code}\n${link}`;
      if (navigator.share) { try { await navigator.share({ title: 'DumLove', text }); } catch {} }
      else { try { await navigator.clipboard.writeText(text); toast('Convite copiado!', 'success'); } catch {} }
    });
  } catch (e) {
    ctrl.close();
    toast('Não foi possível gerar o convite.', 'error');
  }
}

export function openCoupleEditor() {
  const c = state.couple;
  const ctrl = sheet({
    title: 'Nosso espaço',
    bodyHTML: `
      <div class="field">
        <label>Foto de capa</label>
        <div id="coverUp"></div>
      </div>
      <div class="field">
        <label for="ctitle">Nome do casal</label>
        <input class="input" id="ctitle" type="text" placeholder="Ex.: Ana & Léo" maxlength="60" value="${escapeAttr(c.title || '')}">
      </div>
      <div class="field">
        <label for="cstart">Início do namoro</label>
        <input class="input" id="cstart" type="date" max="${toInputDate()}" value="${c.start_date || ''}" required>
      </div>`,
    footerHTML: `<button class="btn btn-ghost grow" data-close>Cancelar</button><button class="btn btn-primary grow" data-save>Salvar</button>`,
  });
  const root = ctrl.el;
  const up = createUploader($('#coverUp', root), { multiple: false, max: 1 });

  $('[data-save]', root).addEventListener('click', async () => {
    const title = $('#ctitle', root).value.trim() || null;
    const start_date = $('#cstart', root).value;
    if (!start_date) return toast('Escolha a data de início.', 'error');
    const btn = $('[data-save]', root);
    setLoading(btn, true);
    try {
      const patch = { title, start_date };
      const files = up.getFiles();
      if (files[0]) patch.cover_path = await uploadMedia(c.id, 'cover', files[0]);
      await updateCouple(c.id, patch);
      up.destroy();
      ctrl.close();
      await reload();
      toast('Tudo certo!', 'success');
    } catch (err) {
      setLoading(btn, false);
      toast(err?.message || 'Não foi possível salvar.', 'error');
    }
  });
}

function escapeAttr(s) { return String(s ?? '').replace(/"/g, '&quot;'); }
