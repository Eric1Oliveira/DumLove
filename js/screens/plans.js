// Planos — Presentes, Lugares (passeios/viagens) e Datas especiais do casal.
import { icon } from '../lib/icons.js';
import { $, $$, sheet, toast, setLoading, confirmDialog, escapeHtml } from '../lib/ui.js';
import {
  listPlanItems, createPlanItem, updatePlanItem, deletePlanItem, signPaths,
  listSpecialDates, createSpecialDate, updateSpecialDate, deleteSpecialDate,
} from '../lib/db.js';
import { createUploader } from '../lib/uploader.js';
import { openViewer } from '../lib/viewer.js';
import { state } from '../lib/store.js';
import { formatDate, toInputDate, nextOccurrence, dayNum, monthAbbr, daysUntilText } from '../lib/dates.js';

const TABS = [
  { key: 'gift', label: 'Presentes', icon: 'gift' },
  { key: 'place', label: 'Lugares', icon: 'compass' },
  { key: 'date', label: 'Datas', icon: 'calendar' },
];
let current = 'gift';

const PLACE_KINDS = { passeio: 'Passeio', viagem: 'Viagem', restaurante: 'Restaurante', outro: 'Outro' };
const PLACE_ICON = { passeio: 'compass', viagem: 'plane', restaurante: 'coffee', outro: 'mapPin' };
const DATE_KINDS = { namoro: 'Namoro', aniversario: 'Aniversário', casamento: 'Casamento', noivado: 'Noivado', outro: 'Outro' };

export async function render(root) {
  root.innerHTML = `
    <div class="view-pad">
      <div class="desktop-head"><h1 class="display">Planos</h1></div>
      <div class="segment seg-plans" style="margin-bottom:var(--sp-5)">
        ${TABS.map((t) => `<button data-k="${t.key}" class="${t.key === current ? 'active' : ''}">${t.label}</button>`).join('')}
      </div>
      <div id="planBody">${skeleton()}</div>
    </div>`;

  $$('[data-k]', root).forEach((b) => b.addEventListener('click', () => {
    current = b.dataset.k;
    $$('[data-k]', root).forEach((x) => x.classList.toggle('active', x.dataset.k === current));
    renderBody(root);
  }));

  await renderBody(root);
}

// A FAB da aba chama isto para adicionar conforme a seção ativa.
export function openAdd() {
  if (current === 'date') return openDateEditor();
  return openPlanEditor(current);
}

async function renderBody(root) {
  const body = $('#planBody', root);
  if (!body) return;
  body.innerHTML = skeleton();
  try {
    if (current === 'date') await renderDates(body);
    else await renderPlans(body, current);
  } catch (e) {
    body.innerHTML = errorBox('Não foi possível carregar agora.');
  }
}

/* ----------------------- Presentes / Lugares ----------------------- */
async function renderPlans(body, kind) {
  const items = await listPlanItems(state.couple.id, kind);
  if (!items.length) { body.innerHTML = emptyPlan(kind); bindAdd(body, kind); return; }

  const urls = await signPaths(items.map((i) => i.cover_path));
  body.innerHTML = `<div class="plan-list animate-in">${items.map((it) => planCard(it, urls)).join('')}</div>`;
  $$('.plan-card', body).forEach((node) => node.addEventListener('click', () => {
    openPlanDetail(items.find((i) => i.id === node.dataset.id), urls);
  }));
}

function planCard(it, urls) {
  const url = urls[it.cover_path];
  const done = it.status === 'done';
  const sub = it.kind === 'gift'
    ? [it.for_whom && `Para ${it.for_whom}`, it.price && priceText(it.price)].filter(Boolean).join(' · ')
    : [it.place_kind && PLACE_KINDS[it.place_kind], it.location].filter(Boolean).join(' · ');
  const statusLabel = it.kind === 'gift' ? (done ? 'Presenteado' : 'Ideia') : (done ? 'Já fomos' : 'Quer ir');
  const ic = it.kind === 'gift' ? 'gift' : PLACE_ICON[it.place_kind] || 'compass';
  return `
    <button class="plan-card" data-id="${it.id}">
      <div class="pc-cover">${url ? `<img src="${url}" alt="" loading="lazy">` : icon(ic)}</div>
      <div class="pc-body">
        <div class="pc-top">
          <strong class="truncate">${escapeHtml(it.title)}</strong>
          ${it.favorite ? `<span class="pc-fav">${icon('star')}</span>` : ''}
        </div>
        ${sub ? `<div class="pc-sub truncate">${escapeHtml(sub)}</div>` : ''}
        <div class="pc-chips">
          <span class="chip chip-sm ${done ? 'ok' : ''}">${done ? icon('check') : ''}${statusLabel}</span>
          ${it.link ? `<span class="chip chip-sm">${icon('link')}Link</span>` : ''}
          ${it.target_date ? `<span class="chip chip-sm">${icon('calendar')}${escapeHtml(formatDate(it.target_date, { year: false }))}</span>` : ''}
        </div>
      </div>
      ${icon('chevronRight', 'chev')}
    </button>`;
}

function openPlanDetail(it, urls) {
  const url = urls[it.cover_path];
  const done = it.status === 'done';
  const gift = it.kind === 'gift';
  const meta = [];
  if (gift && it.for_whom) meta.push(['user', `Para ${it.for_whom}`]);
  if (!gift && it.place_kind) meta.push([PLACE_ICON[it.place_kind] || 'compass', PLACE_KINDS[it.place_kind]]);
  if (!gift && it.location) meta.push(['mapPin', it.location]);
  if (it.price) meta.push(['tag', priceText(it.price)]);
  if (it.target_date) meta.push(['calendar', formatDate(it.target_date)]);

  const ctrl = sheet({
    title: it.title,
    bodyHTML: `
      ${url ? `<div class="detail-cover" data-zoom><img src="${url}" alt=""></div>` : ''}
      ${meta.length ? `<div class="detail-meta">${meta.map(([ic, t]) => `<span class="m">${icon(ic)}${escapeHtml(t)}</span>`).join('')}</div>` : ''}
      ${it.notes ? `<p class="detail-notes">${escapeHtml(it.notes)}</p>` : ''}
      ${it.link ? `<a class="btn btn-outline btn-block" href="${escapeHtml(it.link)}" target="_blank" rel="noopener">${icon('link')}<span>Abrir link</span></a>` : ''}
      <div class="list-group" style="margin-top:var(--sp-2)">
        <button class="list-row" data-toggle><span class="lr-ic">${icon(done ? 'undo' : 'check')}</span><span class="lr-text"><strong>${gift ? (done ? 'Marcar como ideia' : 'Marcar como presenteado') : (done ? 'Marcar como "quer ir"' : 'Marcar como "já fomos"')}</strong></span></button>
        <button class="list-row" data-fav><span class="lr-ic">${icon('star')}</span><span class="lr-text"><strong>${it.favorite ? 'Remover dos favoritos' : 'Favoritar'}</strong></span></button>
        <button class="list-row" data-edit><span class="lr-ic">${icon('edit')}</span><span class="lr-text"><strong>Editar</strong></span></button>
        <button class="list-row danger" data-del><span class="lr-ic">${icon('trash')}</span><span class="lr-text"><strong>Excluir</strong></span></button>
      </div>`,
  });
  const el = ctrl.el;
  $('[data-zoom]', el)?.addEventListener('click', () => openViewer([{ url, title: it.title, description: it.notes || '' }], 0));
  $('[data-toggle]', el).addEventListener('click', () => patchItem(it, { status: done ? 'idea' : 'done' }, ctrl));
  $('[data-fav]', el).addEventListener('click', () => patchItem(it, { favorite: !it.favorite }, ctrl));
  $('[data-edit]', el).addEventListener('click', () => { ctrl.close(); openPlanEditor(it.kind, it); });
  $('[data-del]', el).addEventListener('click', async () => {
    ctrl.close();
    const ok = await confirmDialog({ title: 'Excluir?', message: 'Esta ação não pode ser desfeita.', confirmText: 'Excluir', danger: true });
    if (!ok) return;
    try { await deletePlanItem(it); toast('Removido.', 'success'); refresh(); }
    catch { toast('Não foi possível excluir.', 'error'); }
  });
}

async function patchItem(it, patch, ctrl) {
  try { await updatePlanItem(it, patch); ctrl.close(); toast('Atualizado.', 'success'); refresh(); }
  catch { toast('Não foi possível atualizar.', 'error'); }
}

export function openPlanEditor(kind, item = null) {
  const editing = !!item;
  const gift = kind === 'gift';
  const ctrl = sheet({
    title: editing ? 'Editar' : (gift ? 'Novo presente' : 'Novo lugar'),
    bodyHTML: `
      <div class="field"><label>Foto <span class="soft">(opcional)</span></label><div id="cov"></div></div>
      <div class="field">
        <label for="t">${gift ? 'O que é?' : 'Para onde?'}</label>
        <input class="input" id="t" type="text" maxlength="90" value="${attr(item?.title)}" placeholder="${gift ? 'Ex.: Fone de ouvido' : 'Ex.: Praia de Maragogi'}" required>
      </div>
      ${gift ? `
        <div class="field"><label for="who">Para quem <span class="soft">(opcional)</span></label>
          <input class="input" id="who" type="text" maxlength="40" value="${attr(item?.for_whom)}" placeholder="Ex.: Ela"></div>
      ` : `
        <div class="field"><label for="pk">Tipo</label>
          <select class="select" id="pk">${Object.entries(PLACE_KINDS).map(([v, l]) => `<option value="${v}" ${item?.place_kind === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="field"><label for="loc">Onde fica <span class="soft">(opcional)</span></label>
          <input class="input" id="loc" type="text" maxlength="80" value="${attr(item?.location)}" placeholder="Ex.: Alagoas"></div>
      `}
      <div class="field"><label for="price">${gift ? 'Preço estimado' : 'Custo estimado'} <span class="soft">(opcional)</span></label>
        <input class="input" id="price" type="number" min="0" step="0.01" inputmode="decimal" value="${item?.price ?? ''}" placeholder="0,00"></div>
      <div class="field"><label for="td">${gift ? 'Data da ocasião' : 'Quando pretende ir'} <span class="soft">(opcional)</span></label>
        <input class="input" id="td" type="date" value="${item?.target_date || ''}"></div>
      <div class="field"><label for="link">Link <span class="soft">(opcional)</span></label>
        <input class="input" id="link" type="url" value="${attr(item?.link)}" placeholder="https://..."></div>
      <div class="field"><label for="notes">Anotações <span class="soft">(opcional)</span></label>
        <textarea class="textarea" id="notes" placeholder="Detalhes, ideias...">${escapeHtml(item?.notes || '')}</textarea></div>`,
    footerHTML: `<button class="btn btn-ghost grow" data-close>Cancelar</button><button class="btn btn-primary grow" data-save>${editing ? 'Salvar' : 'Adicionar'}</button>`,
  });
  const el = ctrl.el;
  const up = createUploader($('#cov', el), { multiple: false, max: 1 });

  $('[data-save]', el).addEventListener('click', async () => {
    const title = $('#t', el).value.trim();
    if (!title) return toast('Dê um título.', 'error');
    const payload = {
      kind, title,
      link: $('#link', el).value.trim() || null,
      price: $('#price', el).value ? Number($('#price', el).value) : null,
      target_date: $('#td', el).value || null,
      notes: $('#notes', el).value.trim() || null,
    };
    if (gift) payload.for_whom = $('#who', el).value.trim() || null;
    else { payload.place_kind = $('#pk', el).value; payload.location = $('#loc', el).value.trim() || null; }

    const btn = $('[data-save]', el);
    setLoading(btn, true, up.hasFiles() ? 'Enviando' : null);
    try {
      if (editing) await updatePlanItem(item, payload, up.getFiles()[0] || null);
      else await createPlanItem(state.couple.id, payload, up.getFiles()[0] || null);
      up.destroy();
      ctrl.close();
      toast(editing ? 'Salvo.' : 'Adicionado 💕', 'success');
      refresh();
    } catch (err) {
      setLoading(btn, false);
      toast(err?.message || 'Não foi possível salvar.', 'error');
    }
  });
}

/* ----------------------- Datas especiais ----------------------- */
async function renderDates(body) {
  const dates = await listSpecialDates(state.couple.id);
  if (!dates.length) { body.innerHTML = emptyDate(); bindAdd(body, 'date'); return; }

  const withNext = dates
    .map((d) => ({ d, occ: nextOccurrence(d.the_date, d.recurring) }))
    .filter((x) => x.occ)
    .sort((a, b) => a.occ.daysUntil - b.occ.daysUntil);

  body.innerHTML = `<div class="date-list animate-in">${withNext.map(({ d, occ }) => dateCard(d, occ)).join('')}</div>`;
  $$('.date-card', body).forEach((node) => node.addEventListener('click', () => openDateMenu(dates.find((x) => x.id === node.dataset.id))));
}

function dateCard(d, occ) {
  const soon = occ.daysUntil <= 7;
  return `
    <button class="card date-card ${soon ? 'soon' : ''}" data-id="${d.id}">
      <div class="cal"><span class="dd">${dayNum(occ.date)}</span><span class="mm">${monthAbbr(occ.date)}</span></div>
      <div class="grow">
        <strong>${escapeHtml(d.title)}${d.recurring && occ.years > 0 ? ` · ${occ.years} ${occ.years === 1 ? 'ano' : 'anos'}` : ''}</strong>
        <span class="muted">${escapeHtml(formatDate(d.the_date))}${d.recurring ? ' · todo ano' : ''}</span>
        ${d.note ? `<span class="soft truncate" style="display:block;font-size:.84rem">${escapeHtml(d.note)}</span>` : ''}
      </div>
      <div class="dc-count"><span class="n">${occ.daysUntil}</span><span class="u">${occ.daysUntil === 1 ? 'dia' : 'dias'}</span></div>
    </button>`;
}

function openDateMenu(d) {
  const ctrl = sheet({
    title: d.title,
    bodyHTML: `
      <p class="muted center">${escapeHtml(formatDate(d.the_date))} · ${daysUntilText(nextOccurrence(d.the_date, d.recurring)?.daysUntil ?? 0)}</p>
      <div class="list-group" style="margin-top:var(--sp-3)">
        <button class="list-row" data-edit><span class="lr-ic">${icon('edit')}</span><span class="lr-text"><strong>Editar</strong></span></button>
        <button class="list-row danger" data-del><span class="lr-ic">${icon('trash')}</span><span class="lr-text"><strong>Excluir</strong></span></button>
      </div>`,
  });
  $('[data-edit]', ctrl.el).addEventListener('click', () => { ctrl.close(); openDateEditor(d); });
  $('[data-del]', ctrl.el).addEventListener('click', async () => {
    ctrl.close();
    const ok = await confirmDialog({ title: 'Excluir data?', message: 'Esta ação não pode ser desfeita.', confirmText: 'Excluir', danger: true });
    if (!ok) return;
    try { await deleteSpecialDate(d.id); toast('Data removida.', 'success'); refresh(); }
    catch { toast('Não foi possível excluir.', 'error'); }
  });
}

export function openDateEditor(d = null) {
  const editing = !!d;
  const ctrl = sheet({
    title: editing ? 'Editar data' : 'Nova data especial',
    bodyHTML: `
      <div class="field"><label for="dt">Título</label>
        <input class="input" id="dt" type="text" maxlength="60" value="${attr(d?.title)}" placeholder="Ex.: Nosso casamento" required></div>
      <div class="field"><label for="dd">Data</label>
        <input class="input" id="dd" type="date" value="${d?.the_date || ''}" required></div>
      <div class="field"><label for="dk">Tipo</label>
        <select class="select" id="dk">${Object.entries(DATE_KINDS).map(([v, l]) => `<option value="${v}" ${d?.kind === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <label class="check-row"><input type="checkbox" id="rec" ${d ? (d.recurring ? 'checked' : '') : 'checked'}><span>Repetir todo ano (contagem regressiva)</span></label>
      <div class="field"><label for="dn">Observação <span class="soft">(opcional)</span></label>
        <input class="input" id="dn" type="text" maxlength="80" value="${attr(d?.note)}" placeholder="Ex.: Comemorar juntos"></div>`,
    footerHTML: `<button class="btn btn-ghost grow" data-close>Cancelar</button><button class="btn btn-primary grow" data-save>${editing ? 'Salvar' : 'Adicionar'}</button>`,
  });
  const el = ctrl.el;
  $('[data-save]', el).addEventListener('click', async () => {
    const title = $('#dt', el).value.trim();
    const the_date = $('#dd', el).value;
    if (!title) return toast('Dê um título.', 'error');
    if (!the_date) return toast('Escolha a data.', 'error');
    const payload = { title, the_date, kind: $('#dk', el).value, recurring: $('#rec', el).checked, note: $('#dn', el).value.trim() || null };
    const btn = $('[data-save]', el);
    setLoading(btn, true);
    try {
      if (editing) await updateSpecialDate(d.id, payload);
      else await createSpecialDate(state.couple.id, payload);
      ctrl.close();
      toast(editing ? 'Salvo.' : 'Data adicionada 💕', 'success');
      refresh();
    } catch (err) {
      setLoading(btn, false);
      toast(err?.message || 'Não foi possível salvar.', 'error');
    }
  });
}

/* ----------------------- Helpers ----------------------- */
function refresh() { window.dispatchEvent(new CustomEvent('dl:refresh')); }
function bindAdd(body, kind) {
  $('[data-empty-add]', body)?.addEventListener('click', () => (kind === 'date' ? openDateEditor() : openPlanEditor(kind)));
}
function priceText(v) { return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
function attr(s) { return String(s ?? '').replace(/"/g, '&quot;'); }

function skeleton() {
  return `<div class="plan-list">${[0, 1, 2].map(() => `<div class="skeleton" style="height:84px;border-radius:var(--r-lg)"></div>`).join('')}</div>`;
}
function emptyPlan(kind) {
  const gift = kind === 'gift';
  return `<div class="empty"><div class="empty-art">${icon(gift ? 'gift' : 'compass')}</div>
    <h3 class="display">${gift ? 'Ideias de presente' : 'Lugares pra viver juntos'}</h3>
    <p>${gift ? 'Anote aquele presente que você quer dar — com foto, link e preço.' : 'Passeios, viagens e cantinhos que vocês querem conhecer.'}</p>
    <button class="btn btn-primary" data-empty-add style="margin-top:12px">${icon('plus')}<span>${gift ? 'Adicionar presente' : 'Adicionar lugar'}</span></button></div>`;
}
function emptyDate() {
  return `<div class="empty"><div class="empty-art">${icon('calendar')}</div>
    <h3 class="display">Datas que importam</h3>
    <p>Aniversários, o dia do namoro, casamento... cada uma com contagem regressiva.</p>
    <button class="btn btn-primary" data-empty-add style="margin-top:12px">${icon('plus')}<span>Adicionar data</span></button></div>`;
}
function errorBox(msg) {
  return `<div class="empty"><div class="empty-art">${icon('wifiOff')}</div><h3 class="display">Ops</h3><p>${escapeHtml(msg)}</p></div>`;
}
