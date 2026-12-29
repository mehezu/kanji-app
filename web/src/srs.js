// Review timing. FSRS-7 models memory; this file adds the few rules around it.
import { FSRS7Algorithm, FSRS7_DEFAULT_WEIGHTS, FSRS7_MODEL_BOUNDS } from 'ts-fsrs/models/fsrs-7';
import { DAY, clamp, dayIdx } from './util.js';

const A = new FSRS7Algorithm(FSRS7_DEFAULT_WEIGHTS, FSRS7_MODEL_BOUNDS);
const mem = (c) => (c.s ? { stability: c.s, stabilityFast: c.f, difficulty: c.d } : null);
const put = (c, m) => { c.s = m.stability; c.f = m.stabilityFast; c.d = m.difficulty; };

// k is a personal factor learned from real results (see tune): below 1 means
// "forgets faster than average", so every gap shrinks by that much.
export const recall = (c, at, k = 1) => (c.s ? A.curve(Math.max(0, at - c.last) / DAY / k, mem(c)).retrievability : 0);
export const gap = (c, target, k = 1) => A.next_interval(mem(c), target) * k;

/** Applies one grade (1 Again, 2 Hard, 3 Good, 4 Easy) and returns a new card. */
export function grade(card, g, at, k = 1) {
  const c = { ...card };
  const el = c.s ? Math.max(0, at - c.last) / DAY / k : 0;
  put(c, A.next_state(mem(c), el, g));
  c.last = at;
  return c;
}

/** Days until the next review. load(day) gives how many items already land on a day. */
export function nextGap(c, at, set, load) {
  if (c.first) return 1; // a brand-new item is always checked the next day
  let iv = clamp(gap(c, set.target, set.k || 1), 1, set.maxGap);
  if (iv < 2.5 || !load) return Math.max(1, Math.round(iv));
  // Spread the work: pick the quietest day close to the ideal one.
  const w = iv < 7 ? 1 : clamp(Math.round(iv * 0.08), 1, 21), base = Math.round(iv), today = dayIdx(at);
  let best = base, bestN = Infinity;
  for (let o = 0; o <= w; o++) for (const d of o ? [base - o, base + o] : [base]) {
    if (d < 1 || d > set.maxGap) continue;
    const n = load(today + d) + o * 0.5;
    if (n < bestN) { bestN = n; best = d; }
  }
  return best;
}
export function schedule(card, at, set, load) {
  const c = { ...card, iv: nextGap(card, at, set, load) };
  c.due = at + c.iv * DAY;
  delete c.first;
  return c;
}

/** Turns WaniKani's stage and answer history into a starting memory estimate. */
export function seed(sid, { stage, last, correct, wrong, start, stageDays }) {
  const n = correct + wrong, pct = n ? correct / n : 0.9;
  const f = pct >= 0.95 ? 1.15 : pct >= 0.85 ? 1 : pct >= 0.7 ? 0.8 : 0.65;
  const want = stageDays * f;
  let lo = 0.0002, hi = 36000;
  for (let i = 0; i < 60; i++) {
    const s = Math.sqrt(lo * hi);
    A.next_interval({ stability: s, stabilityFast: s * 3, difficulty: 5 }, 0.9) < want ? (lo = s) : (hi = s);
  }
  return { id: sid, s: lo, f: lo * 3, d: clamp(3.5 + (1 - pct) * 14, 2, 9.5), last, st: start, reps: Math.max(1, stage), laps: 0, seeded: 1 };
}

/** Compares real recall with predictions and returns the best personal factor. */
export function tune(logs) {
  const L = logs.filter((l) => l.k === 'rev' && l.s && l.el >= 0.8).slice(-3000);
  if (L.length < 100) return 1;
  let best = 1, bestLL = -Infinity;
  for (let k = 0.4; k <= 2.01; k += 0.05) {
    let ll = -(Math.log(k) ** 2) * 8; // stay near 1 until the evidence is strong
    for (const l of L) {
      const p = clamp(A.curve(l.el / k, { stability: l.s, stabilityFast: l.f, difficulty: l.d }).retrievability, 0.01, 0.99);
      ll += Math.log(l.g > 1 ? p : 1 - p);
    }
    if (ll > bestLL) { bestLL = ll; best = k; }
  }
  return Math.round(best * 100) / 100;
}
