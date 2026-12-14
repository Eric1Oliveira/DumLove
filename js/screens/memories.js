// Memórias — galeria privada do casal, com álbuns e busca.
import { icon } from '../lib/icons.js';
import { $, $$, sheet, toast, setLoading, confirmDialog, escapeHtml, debounce } from '../lib/ui.js';
import { listMemories, listAlbums, createAlbum, createMemory, deleteMemory, signPaths } from '../lib/db.js';
import { createUploader } from '../lib/uploader.js';
import { openViewer } from '../lib/viewer.js';
import { state } from '../lib/store.js';
import { formatDate, toInputDate } from '../lib/dates.js';

const CATEGORIES = ['Nós dois', 'Viagem', 'Passeio', 'Comida', 'Família', 'Data especial', 'Outro'];

export async function render(root) {
  const couple = state.couple;
  root.innerHTML = `
    <div class="view-pad">
      <div class="desktop-head"><h1 class="display">Memórias</h1>
        <button class="btn btn-primary btn-sm" data-add>${icon('plus')}<span>Nova memória</span></button>
      </div>
      <div class="mem-toolbar">
        <div class="input-group">
          <input class="input" id="memSearch" type="search" placeholder="Buscar memórias..." autocomplete="off">
          <span class="input-action" style="pointer-events:none">${icon('search')}</span>
        </div>
        <div class="mem-filters scroll-x" id="memFilters"></div>
      </div>
      <div id="galleryWrap">${skeleton()}</div>
    </div>`;
  $('[data-add]', root)?.addEventListener('click', () => openMemoryEditor());

  let memories, albums, urls;
  try {
    [memories, albums] = await Promise.all([listMemories(couple.id), listAlbums(couple.id)]);
    urls = await signPaths(memories.map((m) => m.storage_path));
  } catch (e) {
    $('#galleryWrap', root).innerHTML = errorBox();
    return;
  }

  let activeAlbum = 'all';
  let query = '';

  const albumById = Object.fromEntries(albums.map((a) => [a.id, a.title]));

  function filtered() {
    const q = query.trim().toLowerCase();
    return memories.filter((m) => {
      if (activeAlbum !== 'all' && m.album_id !== activeAlbum) return false;
      if (!q) return true;
      return [m.caption, m.description, m.category, albumById[m.album_id]]
        .some((v) => (v || '').toLowerCase().includes(q));
    });
  }

  function renderFilters() {
    $('#memFilters', root).innerHTML = `
      <button class="chip ${activeAlbum === 'all' ? 'active' : ''}" data-alb="all">Todas</button>
      ${albums.map((a) => `<button class="chip ${activeAlbum === a.id ? 'active' : ''}" data-alb="${a.id}">${escapeHtml(a.title)}</button>`).join('')}`;
    $$('[data-alb]', root).forEach((b) => b.addEventListener('click', () => { activeAlbum = b.dataset.alb; renderFilters(); renderGallery(); }));
  }

  function renderGallery() {
    const list = filtered();
    const wrap = $('#galleryWrap', root);
    if (!memories.length) {
      wrap.innerHTML = emptyBox();
      $('[data-empty-add]', root)?.addEventListener('click', () => openMemoryEditor());
      return;
    }
    if (!list.length) {
      wrap.innerHTML = `<div class="empty"><div class="empty-art">${icon('search')}</div><h3 class="display">Nada por aqui</h3><p>Nenhuma memória encontrada com esse filtro.</p></div>`;
      return;
    }
    wrap.innerHTML = `<div class="gallery">${list.map((m) => `
      <div class="gallery-item" data-id="${m.id}">
        <img src="${urls[m.storage_path] || ''}" alt="${attr(m.caption)}" loading="lazy">
        ${m.caption ? `<div class="gi-cap">${escapeHtml(m.caption)}</div>` : ''}
      </div>`).join('')}</div>`;

    $$('.gallery-item', wrap).forEach((node) => {
      node.addEventListener('click', () => {
        const idx = list.findIndex((m) => m.id === node.dataset.id);
        const items = list.map((m) => ({
          url: urls[m.storage_path],
          title: m.caption || '',
          description: m.description || '',
          subtitle: [m.taken_on ? formatDate(m.taken_on) : '', m.category, albumById[m.album_id]].filter(Boolean).join(' · '),
        }));
        const canDelete = list[idx].author_id === state.user?.id;
        openViewer(items, idx, canDelete ? { onDelete: (ci, close) => removeMemory(list[ci], close) } : {});
      });
    });
  }

  renderFilters();
  renderGallery();
  $('#memSearch', root).addEventListener('input', debounce((e) => { query = e.target.value; renderGallery(); }, 250));
}

async function removeMemory(mem, close) {
  if (mem.author_id !== state.user?.id) return toast('Só quem adicionou pode excluir.', 'error');
  const ok = await confirmDialog({ title: 'Excluir memória?', message: 'A foto será removida para os dois.', confirmText: 'Excluir', danger: true });
  if (!ok) return;
  try {
    await deleteMemory(mem);
    close?.();
    toast('Memória removida.', 'success');
    window.dispatchEvent(new CustomEvent('dl:refresh'));
  } catch { toast('Não foi possível excluir.', 'error'); }
}

export async function openMemoryEditor() {
  let albums = [];
  try { albums = await listAlbums(state.couple.id); } catch {}
  const ctrl = sheet({
    title: 'Nova memória',
    bodyHTML: `
      <div class="field"><label>Foto</label><div id="mup"></div></div>
      <div class="field">
        <label for="cap">Legenda <span class="soft">(opcional)</span></label>
        <input class="input" id="cap" type="text" maxlength="100" placeholder="Ex.: Pôr do sol inesquecível">
      </div>
      <div class="field">
        <label for="mdate">Data <span class="soft">(opcional)</span></label>
        <input class="input" id="mdate" type="date" max="${toInputDate()}">
      </div>
      <div class="row gap-3">
        <div class="field grow">
          <label for="mcat">Categoria</label>
          <select class="select" id="mcat"><option value="">Nenhuma</option>${CATEGORIES.map((c) => `<option>${c}</option>`).join('')}</select>
        </div>
        <div class="field grow">
          <label for="malb">Álbum</label>
          <input class="input" id="malb" list="albumList" placeholder="Ex.: Viagens" maxlength="50">
          <datalist id="albumList">${albums.map((a) => `<option value="${attr(a.title)}">`).join('')}</datalist>
        </div>
      </div>`,
    footerHTML: `<button class="btn btn-ghost grow" data-close>Cancelar</button><button class="btn btn-primary grow" data-save>Guardar</button>`,
  });
  const root = ctrl.el;
  const up = createUploader($('#mup', root), { multiple: false, max: 1 });

  $('[data-save]', root).addEventListener('click', async () => {
    const files = up.getFiles();
    if (!files[0]) return toast('Escolha uma foto.', 'error');
    const albTitle = $('#malb', root).value.trim();
    const payload = {
      caption: $('#cap', root).value.trim() || null,
      taken_on: $('#mdate', root).value || null,
      category: $('#mcat', root).value || null,
      album_id: null,
    };
    const btn = $('[data-save]', root);
    setLoading(btn, true, 'Enviando');
    try {
      if (albTitle) {
        const existing = albums.find((a) => a.title.toLowerCase() === albTitle.toLowerCase());
        payload.album_id = existing ? existing.id : (await createAlbum(state.couple.id, albTitle)).id;
      }
      const res = await createMemory(state.couple.id, payload, files[0]);
      up.destroy();
      ctrl.close();
      toast(res?.pending ? 'Salvo. Será enviado quando houver conexão.' : 'Memória guardada 💕', 'success');
      window.dispatchEvent(new CustomEvent('dl:refresh'));
    } catch (err) {
      setLoading(btn, false);
      toast(err?.message || 'Não foi possível guardar.', 'error');
    }
  });
}

function skeleton() {
  return `<div class="gallery">${Array.from({ length: 6 }).map(() => '<div class="skeleton" style="aspect-ratio:1"></div>').join('')}</div>`;
}
function emptyBox() {
  return `<div class="empty"><div class="empty-art">${icon('gallery')}</div>
    <h3 class="display">Guardem o primeiro clique</h3>
    <p>Fotos dos momentos de vocês, reunidas num lugar só de vocês dois.</p>
    <button class="btn btn-primary" data-empty-add style="margin-top:12px">${icon('camera')}<span>Adicionar foto</span></button></div>`;
}
function errorBox() {
  return `<div class="empty"><div class="empty-art">${icon('wifiOff')}</div><h3 class="display">Ops</h3><p>Não foi possível carregar as memórias.</p></div>`;
}
function attr(s) { return String(s ?? '').replace(/"/g, '&quot;'); }
