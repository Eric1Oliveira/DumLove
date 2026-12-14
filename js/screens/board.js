// Lousa compartilhada — desenho persistente e sincronizado em tempo real entre o casal.
import { icon } from '../lib/icons.js';
import { $, $$, toast, confirmDialog, haptic } from '../lib/ui.js';
import { listStrokes, insertStroke, deleteStroke, clearStrokes, canvasChannel } from '../lib/db.js';
import { state } from '../lib/store.js';

const PAPER = '#FFFDFB';
const COLORS = ['#3B3238', '#8C3A52', '#DFA7B1', '#5B8A72', '#3E6DBE', '#BE8A3C'];
const SIZES = [3, 6, 13];

export async function render(root) {
  root.innerHTML = `
    <div class="board">
      <div class="board-head">
        <div class="board-title"><span class="display">Nossa lousa</span><span class="board-presence" id="presence" hidden>${icon('heart')}<span>seu par está aqui</span></span></div>
        <div class="board-actions">
          <button class="icon-btn" id="undo" aria-label="Desfazer">${icon('undo')}</button>
          <button class="icon-btn" id="clear" aria-label="Limpar">${icon('trash')}</button>
        </div>
      </div>
      <div class="board-stage" id="stage">
        <canvas id="cv"></canvas>
        <div class="board-hint" id="hint">${icon('brush')}<span>Desenhem juntos — o que um faz, o outro vê na hora.</span></div>
      </div>
      <div class="board-tools">
        <div class="swatches" id="swatches">
          ${COLORS.map((c, i) => `<button class="swatch ${i === 0 ? 'active' : ''}" data-color="${c}" style="--sw:${c}" aria-label="Cor"></button>`).join('')}
          <button class="swatch eraser" data-color="${PAPER}" aria-label="Borracha">${icon('x')}</button>
        </div>
        <div class="sizes" id="sizes">
          ${SIZES.map((s, i) => `<button class="size-dot ${i === 1 ? 'active' : ''}" data-size="${s}" aria-label="Espessura"><i style="width:${s + 4}px;height:${s + 4}px"></i></button>`).join('')}
        </div>
      </div>
    </div>`;

  const stage = $('#stage', root);
  const canvas = $('#cv', root);
  const ctx = canvas.getContext('2d');
  const hint = $('#hint', root);

  let color = COLORS[0];
  let width = SIZES[1];
  let strokes = [];          // traços finalizados {id, color, width, points:[[x,y]]}
  const live = new Map();    // traços em andamento por id (meu e do par)

  // ---- Render ----
  let dpr = 1, W = 0, H = 0;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = stage.getBoundingClientRect();
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    redraw();
  }
  function line(ctx2, s, aN, bN) {
    ctx2.strokeStyle = s.color;
    ctx2.lineWidth = s.width;
    ctx2.lineCap = 'round'; ctx2.lineJoin = 'round';
    ctx2.beginPath();
    ctx2.moveTo(aN[0] * W * dpr, aN[1] * H * dpr);
    ctx2.lineTo(bN[0] * W * dpr, bN[1] * H * dpr);
    ctx2.stroke();
  }
  function dot(ctx2, s, pN) {
    ctx2.fillStyle = s.color;
    ctx2.beginPath();
    ctx2.arc(pN[0] * W * dpr, pN[1] * H * dpr, s.width / 2, 0, Math.PI * 2);
    ctx2.fill();
  }
  function drawStroke(s) {
    if (s.points.length === 1) return dot(ctx, s, s.points[0]);
    for (let i = 1; i < s.points.length; i++) line(ctx, s, s.points[i - 1], s.points[i]);
  }
  function redraw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const s of strokes) drawStroke(s);
    for (const s of live.values()) drawStroke(s);
    hint.hidden = strokes.length > 0 || live.size > 0;
  }

  // ---- Tempo real ----
  const ch = canvasChannel(state.couple.id);
  ch.on('broadcast', { event: 'start' }, ({ payload: p }) => { live.set(p.id, { id: p.id, color: p.color, width: p.width, points: [[p.x, p.y]] }); redraw(); })
    .on('broadcast', { event: 'points' }, ({ payload: p }) => {
      const s = live.get(p.id); if (!s) return;
      for (const pt of p.pts) { const a = s.points[s.points.length - 1]; s.points.push(pt); line(ctx, s, a, pt); }
    })
    .on('broadcast', { event: 'end' }, ({ payload: p }) => { const s = live.get(p.id); if (s) { strokes.push(s); live.delete(p.id); } hint.hidden = true; })
    .on('broadcast', { event: 'undo' }, ({ payload: p }) => { strokes = strokes.filter((s) => s.id !== p.id); redraw(); })
    .on('broadcast', { event: 'clear' }, () => { strokes = []; live.clear(); redraw(); })
    .on('presence', { event: 'sync' }, () => {
      const others = Object.keys(ch.presenceState()).length - 1;
      $('#presence', root).hidden = others <= 0;
    })
    .subscribe((status) => { if (status === 'SUBSCRIBED') ch.track({ at: Date.now() }); });

  // ---- Carregar persistidos ----
  try {
    const rows = await listStrokes(state.couple.id);
    strokes = rows.map((r) => ({ id: r.id, color: r.color, width: Number(r.width), points: r.points }));
  } catch {}
  resize();
  const ro = new ResizeObserver(resize); ro.observe(stage);

  // ---- Entrada do ponteiro ----
  let drawing = null; // {id, color, width, points, buffer, lastSent}
  const pos = (e) => {
    const r = canvas.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };
  const onDown = (e) => {
    if (e.button != null && e.button !== 0) return;
    canvas.setPointerCapture?.(e.pointerId);
    const p = pos(e);
    drawing = { id: crypto.randomUUID(), color, width, points: [p], buffer: [], lastSent: 0 };
    live.set(drawing.id, drawing);
    dot(ctx, drawing, p);
    hint.hidden = true;
    ch.send({ type: 'broadcast', event: 'start', payload: { id: drawing.id, color, width, x: p[0], y: p[1] } });
    haptic(6);
  };
  const onMove = (e) => {
    if (!drawing) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of evs) {
      const p = pos(ev);
      const a = drawing.points[drawing.points.length - 1];
      drawing.points.push(p); drawing.buffer.push(p);
      line(ctx, drawing, a, p);
    }
    const now = performance.now();
    if (now - drawing.lastSent > 45 && drawing.buffer.length) {
      ch.send({ type: 'broadcast', event: 'points', payload: { id: drawing.id, pts: drawing.buffer } });
      drawing.buffer = []; drawing.lastSent = now;
    }
  };
  const onUp = async () => {
    if (!drawing) return;
    const s = drawing; drawing = null;
    if (s.buffer.length) ch.send({ type: 'broadcast', event: 'points', payload: { id: s.id, pts: s.buffer } });
    ch.send({ type: 'broadcast', event: 'end', payload: { id: s.id } });
    live.delete(s.id); strokes.push({ id: s.id, color: s.color, width: s.width, points: s.points });
    try { const saved = await insertStroke(state.couple.id, { color: s.color, width: s.width, points: s.points }); s.id = saved.id; }
    catch { /* offline: o traço continua na tela, mas não persiste */ }
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  // ---- Ferramentas ----
  $$('#swatches .swatch', root).forEach((b) => b.addEventListener('click', () => {
    color = b.dataset.color;
    $$('#swatches .swatch', root).forEach((x) => x.classList.toggle('active', x === b));
  }));
  $$('#sizes .size-dot', root).forEach((b) => b.addEventListener('click', () => {
    width = Number(b.dataset.size);
    $$('#sizes .size-dot', root).forEach((x) => x.classList.toggle('active', x === b));
  }));

  $('#undo', root).addEventListener('click', async () => {
    const last = strokes[strokes.length - 1]; // desfaz o último traço da lousa
    if (!last) return;
    strokes = strokes.slice(0, -1);
    redraw();
    ch.send({ type: 'broadcast', event: 'undo', payload: { id: last.id } });
    try { await deleteStroke(last.id); } catch {}
  });

  $('#clear', root).addEventListener('click', async () => {
    if (!strokes.length && !live.size) return;
    const ok = await confirmDialog({ title: 'Limpar a lousa?', message: 'Apaga o desenho para vocês dois.', confirmText: 'Limpar', danger: true });
    if (!ok) return;
    strokes = []; live.clear(); redraw();
    ch.send({ type: 'broadcast', event: 'clear', payload: {} });
    try { await clearStrokes(state.couple.id); toast('Lousa limpa.', 'success'); } catch {}
  });

  // ---- Limpeza ao sair ----
  return () => {
    ro.disconnect();
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onUp);
    try { ch.unsubscribe(); } catch {}
  };
}
