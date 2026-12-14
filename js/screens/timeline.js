// Nossa História — linha do tempo do relacionamento.
import { icon } from '../lib/icons.js';
import { $, $$, sheet, toast, setLoading, confirmDialog, escapeHtml } from '../lib/ui.js';
import { listTimeline, createTimelineEvent, updateTimelineEvent, deleteTimelineEvent, signPaths } from '../lib/db.js';
import { createUploader } from '../lib/uploader.js';
import { openViewer } from '../lib/viewer.js';
import { state } from '../lib/store.js';
import { formatDate, toInputDate } from '../lib/dates.js';

const CATEGORIES = ['Como nos conhecemos', 'Primeiro encontro', 'Primeiro beijo', 'Pedido de namoro', 'Viagem', 'Data especial', 'Conquista', 'Momento', 'Outro'];

export async function render(root) {
  const couple = state.couple;
  root.innerHTML = `
    <div class="view-pad">
      <div class="desktop-head"><h1 class="display">Nossa história</h1>
        <button class="btn btn-primary btn-sm" data-add>${icon('plus')}<span>Novo marco</span></button>
      </div>
      <div id="tlList">${skeleton()}</div>
    </div>`;
  $('[data-add]', root)?.addEventListener('click', () => openEventEditor());

  let events;
  try {
    events = await listTimeline(couple.id);
  } catch (e) {
    $('#tlList', root).innerHTML = errorBox('Não foi possível carregar a linha do tempo.');
    return;
  }

  if (!events.length) {
    $('#tlList', root).innerHTML = emptyBox();
    $('[data-empty-add]', root)?.addEventListener('click', () => openEventEditor());
    return;
  }

  const allPaths = events.flatMap((e) => e.photos || []);
  const urls = await signPaths(allPaths);

  $('#tlList', root).innerHTML = `<div class="timeline animate-in">${events.map((ev) => card(ev, urls)).join('')}</div>`;

  $$('.tl-item', root).forEach((node) => {
    const ev = events.find((e) => e.id === node.dataset.id);
    $('.tl-photos', node)?.addEventListener('click', (e) => {
      const idx = Number(e.target.closest('[data-pi]')?.dataset.pi ?? 0);
      const list = (ev.photos || []).map((p) => ({ url: urls[p], title: ev.title, subtitle: `${formatDate(ev.event_date)}${ev.location ? ' · ' + ev.location : ''}` }));
      openViewer(list, idx);
    });
    $('[data-menu]', node)?.addEventListener('click', () => openEventMenu(ev));
  });
}

function card(ev, urls) {
  const photos = (ev.photos || []).slice(0, 4);
  const extra = (ev.photos || []).length - photos.length;
  const mine = ev.author_id === state.user?.id;
  return `
    <div class="tl-item" data-id="${ev.id}">
      <div class="tl-date">${icon('heart')}<span>${escapeHtml(formatDate(ev.event_date))}</span></div>
      <div class="tl-card">
        ${photos.length ? `<div class="tl-photos n${photos.length}">
          ${photos.map((p, i) => `<div data-pi="${i}" style="position:relative;cursor:zoom-in">
            <img src="${urls[p] || ''}" alt="" loading="lazy">
            ${i === 3 && extra > 0 ? `<div style="position:absolute;inset:0;background:rgba(40,20,27,.55);display:grid;place-items:center;color:#fff;font-family:var(--font-display);font-size:1.5rem">+${extra}</div>` : ''}
          </div>`).join('')}
        </div>` : ''}
        <div class="tl-body">
          <div class="row-between gap-2">
            <div class="grow">
              ${ev.category ? `<span class="badge" style="margin-bottom:8px">${escapeHtml(ev.category)}</span>` : ''}
              <h3>${escapeHtml(ev.title)}</h3>
            </div>
            ${mine ? `<button class="icon-btn" data-menu aria-label="Opções" style="margin:-6px -8px 0 0">${icon('more')}</button>` : ''}
          </div>
          ${ev.description ? `<p style="margin-top:6px">${escapeHtml(ev.description)}</p>` : ''}
          <div class="tl-meta">
            ${ev.location ? `<span class="m">${icon('mapPin')}${escapeHtml(ev.location)}</span>` : ''}
            ${ev.author?.display_name ? `<span class="m">${icon('user')}${escapeHtml(ev.author.display_name)}</span>` : ''}
          </div>
        </div>
      </div>
    </div>`;
}

function openEventMenu(ev) {
  const ctrl = sheet({
    title: ev.title,
    bodyHTML: `<div class="list-group">
      <button class="list-row" data-edit><span class="lr-ic">${icon('edit')}</span><span class="lr-text"><strong>Editar</strong></span></button>
      <button class="list-row danger" data-del><span class="lr-ic">${icon('trash')}</span><span class="lr-text"><strong>Excluir</strong></span></button>
    </div>`,
  });
  $('[data-edit]', ctrl.el).addEventListener('click', () => { ctrl.close(); openEventEditor(ev); });
  $('[data-del]', ctrl.el).addEventListener('click', async () => {
    ctrl.close();
    const ok = await confirmDialog({ title: 'Excluir marco?', message: 'Esta ação não pode ser desfeita.', confirmText: 'Excluir', danger: true });
    if (!ok) return;
    try {
      await deleteTimelineEvent(ev);
      toast('Marco removido.', 'success');
      window.dispatchEvent(new CustomEvent('dl:refresh'));
    } catch (e) { toast('Não foi possível excluir.', 'error'); }
  });
}

export function openEventEditor(ev = null) {
  const editing = !!ev;
  const ctrl = sheet({
    title: editing ? 'Editar marco' : 'Novo marco',
    bodyHTML: `
      <div class="field">
        <label for="t">Título</label>
        <input class="input" id="t" type="text" maxlength="80" placeholder="Ex.: Nosso primeiro encontro" value="${attr(ev?.title)}" required>
      </div>
      <div class="field">
        <label for="d">Data</label>
        <input class="input" id="d" type="date" max="${toInputDate()}" value="${ev?.event_date || toInputDate()}" required>
      </div>
      <div class="field">
        <label for="c">Categoria</label>
        <select class="select" id="c">
          <option value="">Sem categoria</option>
          ${CATEGORIES.map((c) => `<option ${ev?.category === c ? 'selected' : ''}>${c}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label for="loc">Local <span class="soft">(opcional)</span></label>
        <input class="input" id="loc" type="text" maxlength="80" placeholder="Ex.: Praia de Copacabana" value="${attr(ev?.location)}">
      </div>
      <div class="field">
        <label for="desc">Descrição <span class="soft">(opcional)</span></label>
        <textarea class="textarea" id="desc" placeholder="Conte como foi...">${escapeHtml(ev?.description || '')}</textarea>
      </div>
      ${editing ? '' : `<div class="field"><label>Fotos <span class="soft">(opcional)</span></label><div id="up"></div></div>`}`,
    footerHTML: `<button class="btn btn-ghost grow" data-close>Cancelar</button><button class="btn btn-primary grow" data-save>${editing ? 'Salvar' : 'Adicionar'}</button>`,
  });
  const root = ctrl.el;
  const up = editing ? null : createUploader($('#up', root), { multiple: true, max: 6 });

  $('[data-save]', root).addEventListener('click', async () => {
    const title = $('#t', root).value.trim();
    const event_date = $('#d', root).value;
    if (!title) return toast('Dê um título ao marco.', 'error');
    if (!event_date) return toast('Escolha a data.', 'error');
    const payload = {
      title,
      event_date,
      category: $('#c', root).value || null,
      location: $('#loc', root).value.trim() || null,
      description: $('#desc', root).value.trim() || null,
    };
    const btn = $('[data-save]', root);
    setLoading(btn, true, up?.hasFiles() ? 'Enviando' : null);
    try {
      if (editing) {
        await updateTimelineEvent(ev.id, payload);
        toast('Marco atualizado.', 'success');
      } else {
        const res = await createTimelineEvent(state.couple.id, payload, up.getFiles());
        up.destroy();
        toast(res?.pending ? 'Salvo. Será sincronizado quando houver conexão.' : 'Marco adicionado 💕', 'success');
      }
      ctrl.close();
      window.dispatchEvent(new CustomEvent('dl:refresh'));
    } catch (err) {
      setLoading(btn, false);
      toast(err?.message || 'Não foi possível salvar.', 'error');
    }
  });
}

function skeleton() {
  return `<div class="timeline">${[0, 1, 2].map(() => `
    <div class="tl-item"><div class="skeleton" style="width:120px;height:14px;margin-bottom:12px"></div>
    <div class="skeleton" style="height:180px"></div></div>`).join('')}</div>`;
}
function emptyBox() {
  return `<div class="empty"><div class="empty-art">${icon('clock')}</div>
    <h3 class="display">A história começa aqui</h3>
    <p>Registre o primeiro encontro, aquela viagem ou qualquer momento que valha ser lembrado.</p>
    <button class="btn btn-primary" data-empty-add style="margin-top:12px">${icon('plus')}<span>Adicionar marco</span></button></div>`;
}
function errorBox(msg) {
  return `<div class="empty"><div class="empty-art">${icon('wifiOff')}</div><h3 class="display">Ops</h3><p>${escapeHtml(msg)}</p></div>`;
}
function attr(s) { return String(s ?? '').replace(/"/g, '&quot;'); }
