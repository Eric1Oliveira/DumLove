// Início — Nossa História: hero, contador dinâmico, próxima data e atalhos.
import { icon } from '../lib/icons.js';
import { $, $$, escapeHtml } from '../lib/ui.js';
import { state } from '../lib/store.js';
import { navigate } from '../lib/router.js';
import { getSignedUrl, listMemories, signPaths, listSpecialDates } from '../lib/db.js';
import { liveDuration, formatDate, upcomingDates, dayNum, monthAbbr } from '../lib/dates.js';
import { openInviteSheet, openCoupleEditor } from './couple-actions.js';
import { openEventEditor } from './timeline.js';
import { openMemoryEditor } from './memories.js';
import { openViewer } from '../lib/viewer.js';

export async function render(root) {
  const { couple, profile, partner } = state;
  const names = couple.title
    || [profile?.display_name, partner?.display_name].filter(Boolean).join(' & ')
    || profile?.display_name || 'Nós';

  root.innerHTML = `
    <div class="view-pad animate-in">
      <section class="hero ${couple.cover_path ? '' : 'hero-placeholder'}" id="hero">
        <button class="hero-edit" data-edit aria-label="Editar">${icon('edit')}</button>
        <div class="hero-names">${escapeHtml(names)}</div>
        <div class="hero-since">${icon('calendar')}<span>Juntos desde ${escapeHtml(formatDate(couple.start_date))}</span></div>
        <div class="counter">
          <span class="big" id="cDays">—</span>
          <span class="big-label">dias<br>juntos</span>
        </div>
        <div class="counter-sub" id="cSub"></div>
      </section>

      ${!partner ? `
      <section class="section" style="margin-top:var(--sp-5)">
        <div class="card invite-strip" role="button" tabindex="0" data-invite>
          <span class="is-ic">${icon('gift')}</span>
          <div class="grow">
            <strong>Convide seu par</strong>
            <div class="muted" style="font-size:.86rem">O espaço fica completo quando vocês dois estiverem aqui.</div>
          </div>
          ${icon('chevronRight', 'chev')}
        </div>
      </section>` : ''}

      <section class="section" id="nextDateSection" style="margin-top:var(--sp-5)" hidden></section>

      <section class="section">
        <div class="quick-grid">
          <button class="quick-action" data-add-event>
            <span class="qa-ic">${icon('clock')}</span>
            <span><strong>Novo marco</strong><br><span>Um momento da história</span></span>
          </button>
          <button class="quick-action" data-add-memory>
            <span class="qa-ic">${icon('camera')}</span>
            <span><strong>Nova memória</strong><br><span>Guarde uma foto</span></span>
          </button>
        </div>
      </section>

      <section class="section" id="recentSection" hidden>
        <div class="section-head">
          <h2>Momentos recentes</h2>
          <button class="link" data-go-memories>Ver tudo</button>
        </div>
        <div class="scroll-x"><div class="mem-rail" id="recentRail"></div></div>
      </section>
    </div>`;

  // Capa
  if (couple.cover_path) {
    getSignedUrl(couple.cover_path).then((url) => {
      if (!url) return;
      const img = document.createElement('img');
      img.className = 'hero-bg'; img.src = url; img.alt = '';
      $('#hero', root)?.prepend(img);
    });
  }

  // Ações
  $('[data-edit]', root).addEventListener('click', openCoupleEditor);
  $('[data-invite]', root)?.addEventListener('click', openInviteSheet);
  $('[data-invite]', root)?.addEventListener('keydown', (e) => { if (e.key === 'Enter') openInviteSheet(); });
  $('[data-add-event]', root).addEventListener('click', () => openEventEditor());
  $('[data-add-memory]', root).addEventListener('click', () => openMemoryEditor());
  $('[data-go-memories]', root)?.addEventListener('click', () => navigate('/memories'));

  // Contador dinâmico
  const elDays = $('#cDays', root);
  const elSub = $('#cSub', root);
  const pad = (n) => String(n).padStart(2, '0');
  function tick() {
    const d = liveDuration(couple.start_date);
    elDays.textContent = d.days.toLocaleString('pt-BR');
    elSub.innerHTML = `
      <div><div class="n">${pad(d.hours)}</div><div class="u">horas</div></div>
      <div><div class="n">${pad(d.minutes)}</div><div class="u">min</div></div>
      <div><div class="n">${pad(d.seconds)}</div><div class="u">seg</div></div>`;
  }
  tick();
  const timer = setInterval(tick, 1000);

  // Próxima data especial (derivada + personalizadas) e memórias recentes
  loadNextDate(root);
  loadRecent(root);

  return () => clearInterval(timer);
}

async function loadNextDate(root) {
  try {
    let customs = [];
    try { customs = await listSpecialDates(state.couple.id); } catch {}
    const next = upcomingDates(state.couple.start_date, customs)[0];
    if (!next) return;
    const section = $('#nextDateSection', root);
    if (!section) return;
    section.hidden = false;
    section.innerHTML = `
      <div class="card next-date" role="button" tabindex="0" data-go-plans>
        <div class="cal"><span class="d">${dayNum(next.date)}</span><span class="m">${monthAbbr(next.date)}</span></div>
        <div class="grow">
          <div class="nd-title">${escapeHtml(next.label || next.title)}</div>
          <div class="nd-sub">${escapeHtml(formatDate(next.date))}</div>
        </div>
        <div class="nd-count"><div class="n">${next.daysUntil}</div><div class="u">${next.daysUntil === 1 ? 'dia' : 'dias'}</div></div>
      </div>`;
    const go = () => navigate('/plans');
    $('[data-go-plans]', section).addEventListener('click', go);
    $('[data-go-plans]', section).addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  } catch {}
}

async function loadRecent(root) {
  try {
    const mems = (await listMemories(state.couple.id)).slice(0, 12);
    if (!mems.length) return;
    const urls = await signPaths(mems.map((m) => m.storage_path));
    const section = $('#recentSection', root);
    if (!section) return;
    section.hidden = false;
    $('#recentRail', root).innerHTML = mems.map((m) => `
      <div class="mem-rail-item" data-id="${m.id}">
        <img class="thumb" src="${urls[m.storage_path] || ''}" alt="" loading="lazy">
        ${m.caption || m.taken_on ? `<div class="cap">${m.caption ? `<strong class="truncate">${escapeHtml(m.caption)}</strong>` : ''}${m.taken_on ? `<span>${escapeHtml(formatDate(m.taken_on, { year: false }))}</span>` : ''}</div>` : ''}
      </div>`).join('');

    $$('.mem-rail-item', root).forEach((node) => node.addEventListener('click', () => {
      const idx = mems.findIndex((m) => m.id === node.dataset.id);
      openViewer(mems.map((m) => ({
        url: urls[m.storage_path], title: m.caption || '', description: m.description || '',
        subtitle: m.taken_on ? formatDate(m.taken_on) : '',
      })), idx);
    }));
  } catch {}
}
