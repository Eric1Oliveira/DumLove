// Helpers de DOM, toasts, sheets e diálogos.
import { icon } from './icons.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

export function debounce(fn, ms = 300) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

export function haptic(ms = 10) {
  if (navigator.vibrate) { try { navigator.vibrate(ms); } catch {} }
}

export function initials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '♥';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/* ---------------- Toast ---------------- */
let toastStack;
export function toast(message, type = '') {
  if (!toastStack) {
    toastStack = document.createElement('div');
    toastStack.className = 'toast-stack';
    document.body.appendChild(toastStack);
  }
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const ic = type === 'success' ? icon('check') : type === 'error' ? icon('info') : '';
  el.innerHTML = `${ic}<span>${escapeHtml(message)}</span>`;
  toastStack.appendChild(el);
  const remove = () => { el.classList.add('out'); setTimeout(() => el.remove(), 220); };
  setTimeout(remove, type === 'error' ? 4200 : 2800);
  el.addEventListener('click', remove);
}

/* ---------------- Sheet / Modal ---------------- */
export function sheet({ title, bodyHTML = '', footerHTML = '', onMount, dismissable = true }) {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
      <div class="sheet-grip"></div>
      <div class="sheet-head">
        <h2>${escapeHtml(title)}</h2>
        <button class="icon-btn" data-close aria-label="Fechar">${icon('x')}</button>
      </div>
      <div class="sheet-body">${bodyHTML}</div>
      ${footerHTML ? `<div class="sheet-foot">${footerHTML}</div>` : ''}
    </div>`;

  let onKey;
  const close = () => {
    overlay.classList.add('closing');
    document.removeEventListener('keydown', onKey);
    setTimeout(() => overlay.remove(), 220);
  };
  if (dismissable) {
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
  }
  $$('[data-close]', overlay).forEach((b) => b.addEventListener('click', close));
  document.body.appendChild(overlay);
  onMount?.(overlay.querySelector('.sheet'), close);
  return { el: overlay, close };
}

export function confirmDialog({ title, message, confirmText = 'Confirmar', cancelText = 'Cancelar', danger = false }) {
  return new Promise((resolve) => {
    const ctrl = sheet({
      title,
      bodyHTML: `<p class="muted" style="line-height:1.6">${escapeHtml(message)}</p>`,
      footerHTML: `
        <button class="btn btn-ghost grow" data-cancel>${escapeHtml(cancelText)}</button>
        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'} grow" data-ok>${escapeHtml(confirmText)}</button>`,
      onMount(root, close) {
        $('[data-cancel]', root).addEventListener('click', () => { close(); resolve(false); });
        $('[data-ok]', root).addEventListener('click', () => { close(); resolve(true); });
      },
    });
    ctrl.el.addEventListener('click', (e) => { if (e.target === ctrl.el) resolve(false); });
  });
}

export function setLoading(btn, loading, loadingText) {
  if (!btn) return;
  if (loading) {
    btn.dataset.label = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner" style="border-color:rgba(255,255,255,.4);border-top-color:#fff"></span>${loadingText ? `<span>${escapeHtml(loadingText)}</span>` : ''}`;
  } else {
    btn.disabled = false;
    if (btn.dataset.label) { btn.innerHTML = btn.dataset.label; delete btn.dataset.label; }
  }
}

export function field({ name, label, type = 'text', value = '', placeholder = '', required = false, hint = '', autocomplete }) {
  const v = escapeHtml(value);
  const control = type === 'textarea'
    ? `<textarea class="textarea" name="${name}" placeholder="${escapeHtml(placeholder)}" ${required ? 'required' : ''}>${v}</textarea>`
    : `<input class="input" name="${name}" type="${type}" value="${v}" placeholder="${escapeHtml(placeholder)}" ${required ? 'required' : ''} ${autocomplete ? `autocomplete="${autocomplete}"` : ''}>`;
  return `<div class="field">
    <label for="${name}">${escapeHtml(label)}</label>
    ${control}
    ${hint ? `<span class="field-hint">${escapeHtml(hint)}</span>` : ''}
  </div>`;
}
