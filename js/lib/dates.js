// Utilidades de data — cálculo do contador e datas especiais derivadas.

const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const MESES_ABR = ['JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ'];

export function parseDateOnly(str) {
  if (!str) return null;
  if (str instanceof Date) return str;
  const [y, m, d] = String(str).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }

export function daysBetween(start, end = new Date()) {
  const s = startOfDay(parseDateOnly(start));
  const e = startOfDay(end);
  return Math.max(0, Math.round((e - s) / 86400000));
}

// Tempo vivo desde o início (meia-noite do dia inicial) para o relógio do contador.
export function liveDuration(start) {
  const s = startOfDay(parseDateOnly(start));
  let diff = Math.max(0, Date.now() - s.getTime());
  const days = Math.floor(diff / 86400000); diff -= days * 86400000;
  const hours = Math.floor(diff / 3600000); diff -= hours * 3600000;
  const minutes = Math.floor(diff / 60000); diff -= minutes * 60000;
  const seconds = Math.floor(diff / 1000);
  return { days, hours, minutes, seconds };
}

// Decomposição em anos, meses e dias.
export function breakdown(start) {
  const s = parseDateOnly(start);
  const now = new Date();
  let years = now.getFullYear() - s.getFullYear();
  let months = now.getMonth() - s.getMonth();
  let days = now.getDate() - s.getDate();
  if (days < 0) {
    months -= 1;
    const prevMonth = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
    days += prevMonth;
  }
  if (months < 0) { years -= 1; months += 12; }
  return { years: Math.max(0, years), months: Math.max(0, months), days: Math.max(0, days) };
}

export function breakdownText(start) {
  const { years, months, days } = breakdown(start);
  const parts = [];
  if (years) parts.push(`${years} ${years === 1 ? 'ano' : 'anos'}`);
  if (months) parts.push(`${months} ${months === 1 ? 'mês' : 'meses'}`);
  if (days || parts.length === 0) parts.push(`${days} ${days === 1 ? 'dia' : 'dias'}`);
  if (parts.length === 1) return parts[0];
  return parts.slice(0, -1).join(', ') + ' e ' + parts[parts.length - 1];
}

export function formatDate(str, { year = true } = {}) {
  const d = parseDateOnly(str);
  if (!d) return '';
  return `${d.getDate()} de ${MESES[d.getMonth()]}${year ? ` de ${d.getFullYear()}` : ''}`;
}

export function formatDateShort(str) {
  const d = parseDateOnly(str);
  if (!d) return '';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export function monthAbbr(str) {
  const d = parseDateOnly(str);
  return d ? MESES_ABR[d.getMonth()] : '';
}
export function dayNum(str) {
  const d = parseDateOnly(str);
  return d ? d.getDate() : '';
}

export function toInputDate(d = new Date()) {
  const x = parseDateOnly(d) || new Date();
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

// Próxima data especial derivada do início do namoro (aniversário ou mêsversário).
export function nextSpecialDate(start) {
  const s = parseDateOnly(start);
  if (!s) return null;
  const today = startOfDay(new Date());

  // Próximo aniversário (ano completo)
  let anniv = new Date(today.getFullYear(), s.getMonth(), s.getDate());
  if (anniv < today) anniv = new Date(today.getFullYear() + 1, s.getMonth(), s.getDate());
  const annivYears = anniv.getFullYear() - s.getFullYear();

  // Próximo mêsversário (mesmo dia do mês)
  let mv = new Date(today.getFullYear(), today.getMonth(), s.getDate());
  if (mv < today) mv = new Date(today.getFullYear(), today.getMonth() + 1, s.getDate());
  let months = (mv.getFullYear() - s.getFullYear()) * 12 + (mv.getMonth() - s.getMonth());

  const annivDays = daysBetween(today, anniv);
  const mvDays = daysBetween(today, mv);

  // Se coincidir com aniversário, preferir o rótulo de aniversário.
  if (annivDays <= mvDays) {
    return {
      date: anniv,
      daysUntil: annivDays,
      label: `${annivYears} ${annivYears === 1 ? 'ano' : 'anos'} de namoro`,
      type: 'aniversario',
    };
  }
  return {
    date: mv,
    daysUntil: mvDays,
    label: `${months} ${months === 1 ? 'mês' : 'meses'} juntos`,
    type: 'mesversario',
  };
}

export function daysUntilText(n) {
  if (n === 0) return 'é hoje!';
  if (n === 1) return 'amanhã';
  return `em ${n} dias`;
}

// Próxima ocorrência de uma data personalizada (recorrente anual ou única).
export function nextOccurrence(dateStr, recurring = true) {
  const d = parseDateOnly(dateStr);
  if (!d) return null;
  const today = startOfDay(new Date());
  if (!recurring) {
    const days = Math.round((startOfDay(d) - today) / 86400000);
    return { date: d, daysUntil: Math.max(0, days), past: days < 0, years: null };
  }
  let occ = new Date(today.getFullYear(), d.getMonth(), d.getDate());
  if (occ < today) occ = new Date(today.getFullYear() + 1, d.getMonth(), d.getDate());
  return { date: occ, daysUntil: daysBetween(today, occ), past: false, years: occ.getFullYear() - d.getFullYear() };
}

// Lista de datas futuras (derivadas do namoro + personalizadas), ordenadas pela mais próxima.
export function upcomingDates(coupleStart, customDates = []) {
  const out = [];
  const derived = nextSpecialDate(coupleStart);
  if (derived) out.push({ ...derived, title: derived.label, derived: true });
  for (const c of customDates) {
    const occ = nextOccurrence(c.the_date, c.recurring);
    if (!occ || occ.past) continue;
    let label = c.title;
    if (c.recurring && occ.years > 0) label = `${c.title} · ${occ.years} ${occ.years === 1 ? 'ano' : 'anos'}`;
    out.push({ date: occ.date, daysUntil: occ.daysUntil, title: c.title, label, kind: c.kind, id: c.id });
  }
  return out.sort((a, b) => a.daysUntil - b.daysUntil);
}
