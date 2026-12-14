// Visualizador de imagens em tela cheia, com navegação e gestos.
import { icon } from './icons.js';
import { escapeHtml } from './ui.js';

export function openViewer(items, startIndex = 0, opts = {}) {
  if (!items || !items.length) return;
  let i = Math.max(0, Math.min(startIndex, items.length - 1));

  const el = document.createElement('div');
  el.className = 'viewer';
  el.innerHTML = `
    <div class="viewer-top">
      <button class="icon-btn" data-close aria-label="Fechar">${icon('x')}</button>
      <span class="counter-label" style="color:#fff;font-size:.9rem;font-weight:600"></span>
      ${opts.onDelete ? `<button class="icon-btn" data-del aria-label="Excluir" style="color:#fff">${icon('trash')}</button>` : '<span style="width:42px"></span>'}
    </div>
    <div class="viewer-stage">
      ${items.length > 1 ? `<button class="viewer-nav prev" data-prev aria-label="Anterior">${icon('chevronLeft')}</button>` : ''}
      <img alt="">
      ${items.length > 1 ? `<button class="viewer-nav next" data-next aria-label="Próxima">${icon('chevronRight')}</button>` : ''}
    </div>
    <div class="viewer-info"></div>`;

  const img = el.querySelector('img');
  const info = el.querySelector('.viewer-info');
  const label = el.querySelector('.counter-label');

  function show() {
    const it = items[i];
    img.src = it.url || '';
    img.style.animation = 'none'; void img.offsetWidth; img.style.animation = '';
    label.textContent = items.length > 1 ? `${i + 1} / ${items.length}` : '';
    info.innerHTML = (it.title || it.description || it.subtitle) ? `
      ${it.title ? `<h3>${escapeHtml(it.title)}</h3>` : ''}
      ${it.description ? `<p>${escapeHtml(it.description)}</p>` : ''}
      ${it.subtitle ? `<div class="vi-meta">${escapeHtml(it.subtitle)}</div>` : ''}` : '';
  }
  const go = (d) => { i = (i + d + items.length) % items.length; show(); };

  const close = () => { el.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') go(1);
    else if (e.key === 'ArrowLeft') go(-1);
  };

  el.querySelector('[data-close]').addEventListener('click', close);
  el.querySelector('[data-del]')?.addEventListener('click', () => opts.onDelete(i, close));
  el.querySelector('[data-prev]')?.addEventListener('click', () => go(-1));
  el.querySelector('[data-next]')?.addEventListener('click', () => go(1));
  el.querySelector('.viewer-stage').addEventListener('click', (e) => { if (e.target.tagName !== 'IMG' && !e.target.closest('.viewer-nav')) close(); });
  document.addEventListener('keydown', onKey);

  // Gesto de arrastar na horizontal
  let x0 = null;
  el.querySelector('.viewer-stage').addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  el.querySelector('.viewer-stage').addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
    x0 = null;
  }, { passive: true });

  document.body.appendChild(el);
  show();
  return { close };
}
