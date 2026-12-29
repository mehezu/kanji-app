export const DAY = 864e5, HOUR = 36e5;
const ROLL = 4 * HOUR; // a study day starts at 4 am
// Whole-day number in local time, safe across clock changes.
export const dayIdx = (ms) => { const d = new Date(ms - ROLL); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };
export const dayKey = (idx) => new Date(idx * DAY).toISOString().slice(0, 10);
export const ts = (s) => (s ? Date.parse(s) : 0);
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export function shuffle(a, rnd = Math.random) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export function fmtIv(days) {
  const f = (n, u) => `${n} ${u}${n === 1 ? '' : 's'}`;
  if (days < 1.5) return '1 day';
  if (days < 30) return f(Math.round(days), 'day');
  if (days < 350) { const m = Math.round((days / 30.4) * 2) / 2; return f(m, 'month'); }
  return f(Math.round((days / 365) * 10) / 10, 'year');
}
export const plural = (n, w, ws) => `${n} ${n === 1 ? w : ws || w + 's'}`;
export function lev(a, b) {
  let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const c = [i];
    for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    p = c;
  }
  return p[b.length];
}
