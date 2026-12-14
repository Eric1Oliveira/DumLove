// DumLove — bootstrap do aplicativo (shell, navegação, autenticação e offline).
import { sb, isConfigured } from './lib/supabase.js';
import { state, status, reload, subscribe } from './lib/store.js';
import { currentRoute, navigate, onRouteChange } from './lib/router.js';
import { processOutbox } from './lib/db.js';
import { onOutboxChange, countOutbox } from './lib/outbox.js';
import { icon } from './lib/icons.js';
import { $, $$, toast, initials } from './lib/ui.js';
import { getSignedUrl } from './lib/db.js';

import { renderSetup } from './screens/setup.js';
import { renderAuth, renderRecovery } from './screens/auth.js';
import { renderProfileSetup } from './screens/profile.js';
import { renderCoupleSetup } from './screens/couple.js';
import * as home from './screens/home.js';
import * as timeline from './screens/timeline.js';
import * as memories from './screens/memories.js';
import * as plans from './screens/plans.js';
import * as board from './screens/board.js';
import * as nos from './screens/nos.js';

const appEl = document.getElementById('app');

// Abas da barra (5). "Nós" fica no botão de perfil do topo / rodapé da sidebar.
const TABS = [
  { path: '/home', label: 'Início', icon: 'home', title: 'Início', mod: home, fab: null },
  { path: '/timeline', label: 'História', icon: 'clock', title: 'Nossa história', mod: timeline, fab: 'event' },
  { path: '/memories', label: 'Memórias', icon: 'gallery', title: 'Memórias', mod: memories, fab: 'memory' },
  { path: '/plans', label: 'Planos', icon: 'gift', title: 'Planos', mod: plans, fab: 'plan' },
  { path: '/board', label: 'Lousa', icon: 'brush', title: 'Nossa lousa', mod: board, fab: null },
];
const SCREENS = { '/us': { title: 'Nós', mod: nos } };
const screenFor = (path) => TABS.find((t) => t.path === path) || SCREENS[path] || TABS[0];

let mode = null;          // setup | anon | profile | couple | app
let recovery = false;
let lastUserId = null;
let viewCleanup = null;

/* ------------------------- Modo / layout ------------------------- */
function computeMode() {
  if (!isConfigured() || !sb) return 'setup';
  return { anon: 'anon', 'need-profile': 'profile', 'need-couple': 'couple', ready: 'app' }[status()];
}

function hardRender() {
  if (recovery) return;
  const m = computeMode();
  if (m !== mode) { mode = m; buildLayout(m); }
  else if (m === 'app') renderTab(currentRoute().path);
}

function buildLayout(m) {
  if (viewCleanup) { try { viewCleanup(); } catch {} viewCleanup = null; }
  if (m === 'setup') return renderSetup(appEl);
  if (m === 'anon') return renderAuth(appEl);
  if (m === 'profile') return renderProfileSetup(appEl);
  if (m === 'couple') {
    const pending = sessionStorage.getItem('dl:pendingInvite');
    return renderCoupleSetup(appEl, pending ? 'join' : 'create');
  }
  if (m === 'app') return buildShell();
}

/* ------------------------- Shell do app ------------------------- */
function buildShell() {
  appEl.innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <div class="brand"><img src="assets/icons/icon-192.png" alt=""><span class="display">DumLove</span></div>
        <nav>${TABS.map((t) => navBtn(t)).join('')}</nav>
        <div class="side-foot"><button data-nav="/us" class="side-us">${avatarMarkup()}<span>${escapeName()}</span></button></div>
      </aside>
      <main class="main">
        <div id="banners"></div>
        <header class="appbar">
          <span class="title"></span><span class="spacer"></span>
          <button class="appbar-profile" data-nav="/us" aria-label="Nós">${avatarMarkup()}</button>
        </header>
        <div class="view" id="view"></div>
        <button class="fab" id="fab" hidden aria-label="Adicionar">${icon('plus')}</button>
        <nav class="tabbar">${TABS.map((t) => tabBtn(t)).join('')}</nav>
      </main>
    </div>`;

  $$('[data-tab]', appEl).forEach((b) => b.addEventListener('click', () => navigate(b.dataset.tab)));
  $$('[data-nav]', appEl).forEach((b) => b.addEventListener('click', () => navigate(b.dataset.nav)));
  loadAvatars();
  updateBanners();
  renderTab(currentRoute().path);
}

const navBtn = (t) => `<button data-tab="${t.path}">${icon(t.icon)}<span>${t.label}</span></button>`;
const tabBtn = (t) => `<button data-tab="${t.path}">${icon(t.icon)}<span>${t.label}</span></button>`;

const escapeName = () => (state.profile?.display_name || 'Nós').replace(/[<>&"]/g, '');
function avatarMarkup() {
  return `<span class="avatar avatar-sm" data-avatar>${initials(state.profile?.display_name)}</span>`;
}
async function loadAvatars() {
  if (!state.profile?.avatar_url) return;
  const url = await getSignedUrl(state.profile.avatar_url);
  if (url) $$('[data-avatar]', appEl).forEach((el) => { el.innerHTML = `<img src="${url}" alt="" style="width:100%;height:100%;object-fit:cover">`; });
}

async function renderTab(path) {
  const tab = screenFor(path);
  if (!$('#view', appEl)) return; // shell não montado

  $$('[data-tab]', appEl).forEach((b) => b.classList.toggle('active', b.dataset.tab === path));
  $$('[data-nav]', appEl).forEach((b) => b.classList.toggle('active', b.dataset.nav === path));
  const title = $('.appbar .title', appEl); if (title) title.textContent = tab.title;

  // FAB contextual
  const fab = $('#fab', appEl);
  if (fab) {
    const type = tab.fab;
    fab.hidden = !type;
    fab.onclick = type === 'event' ? () => timeline.openEventEditor()
      : type === 'memory' ? () => memories.openMemoryEditor()
      : type === 'plan' ? () => plans.openAdd() : null;
  }

  const view = $('#view', appEl);
  if (viewCleanup) { try { viewCleanup(); } catch {} viewCleanup = null; }
  view.scrollTop = 0;
  try {
    viewCleanup = await tab.mod.render(view) || null;
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="empty"><div class="empty-art">${icon('info')}</div><h3 class="display">Algo deu errado</h3><p>Tente novamente.</p></div>`;
  }
}

/* ------------------------- Banners offline/sync ------------------------- */
async function updateBanners() {
  const host = $('#banners', appEl);
  if (!host) return;
  const n = await countOutbox();
  if (!navigator.onLine) {
    host.innerHTML = `<div class="status-banner status-offline">${icon('wifiOff')}<span>Você está offline — mostrando o que já foi carregado</span></div>`;
  } else if (n > 0) {
    host.innerHTML = `<div class="status-banner status-sync">${icon('cloudSync')}<span>Sincronizando ${n} ${n === 1 ? 'alteração' : 'alterações'}...</span></div>`;
  } else {
    host.innerHTML = '';
  }
}

async function trySync() {
  if (!navigator.onLine || !sb || status() !== 'ready') return;
  const n = await countOutbox();
  if (!n) return;
  await updateBanners();
  const done = await processOutbox();
  await updateBanners();
  if (done > 0) {
    toast(`${done} ${done === 1 ? 'alteração sincronizada' : 'alterações sincronizadas'}.`, 'success');
    window.dispatchEvent(new CustomEvent('dl:refresh'));
  }
}

/* ------------------------- Eventos globais ------------------------- */
window.addEventListener('dl:refresh', () => { if (mode === 'app') renderTab(currentRoute().path); });
window.addEventListener('online', () => { updateBanners(); trySync(); });
window.addEventListener('offline', updateBanners);
onOutboxChange(updateBanners);
onRouteChange(() => { if (mode === 'app') renderTab(currentRoute().path); });
subscribe(() => hardRender());

/* ------------------------- Inicialização ------------------------- */
function captureInvite() {
  const r = currentRoute();
  let code = r.query.get('code') || new URLSearchParams(location.search).get('invite');
  if (code) sessionStorage.setItem('dl:pendingInvite', code.trim().toUpperCase());
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const sw = reg.installing;
      sw?.addEventListener('statechange', () => {
        if (sw.state === 'installed' && navigator.serviceWorker.controller) {
          toast('Nova versão disponível. Recarregue para atualizar.');
        }
      });
    });
  }).catch(() => {});
}

function boot() {
  captureInvite();
  registerSW();

  if (!isConfigured() || !sb) { buildLayout('setup'); return; }

  // Tela de carregamento inicial
  appEl.innerHTML = `<div class="page-center"><span class="spinner spinner-lg"></span></div>`;

  sb.auth.onAuthStateChange(async (event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
      recovery = true; mode = null;
      renderRecovery(appEl, async () => { recovery = false; await reload(); });
      return;
    }
    if (event === 'INITIAL_SESSION') return; // resolvido pelo reload() explícito abaixo
    if (event === 'SIGNED_OUT') { lastUserId = null; await reload(); return; }
    const id = session?.user?.id || null;
    if (id !== lastUserId) { lastUserId = id; await reload(); if (id) trySync(); }
  });

  // Resolve o estado atual imediatamente (não depende do evento chegar) — evita spinner preso.
  reload().then(() => {
    lastUserId = state.user?.id || null;
    if (state.user) trySync();
  });
}

boot();
