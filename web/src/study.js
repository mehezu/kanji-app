// Which items to study, and what happens when one is answered.
import { db, meta, setMeta, put, del, atomic, addLog, dropLog, addOp, detail, hasOp } from './db.js';
import { now } from './platform.js';
import { DAY, HOUR, dayIdx, dayKey, ts, shuffle } from './util.js';
import * as srs from './srs.js';

export const isKV = (s) => s.t === 'k' || s.t === 'v';
export const maxLevel = () => (db.demo ? 60 : meta('user')?.max ?? 3);
export const userLevel = () => (db.demo ? 1 : meta('user')?.level ?? 1);
export const usable = (s) => s && !s.hid && s.l <= maxLevel();
const setK = () => ({ ...db.set, k: db.set.tune ? meta('k') || 1 : 1 });
export const k = () => setK().k;

// ---- WaniKani stage helpers -------------------------------------------------
const SRS_H = { 1: [4, 8, 23, 47, 167, 335, 719, 2879], 2: [2, 4, 8, 23, 167, 335, 719, 2879] };
export const stageHours = (s, n) => (meta('srs')?.[s?.ss] || SRS_H[s?.ss] || SRS_H[1])[n - 1] || 0;
export function predict(a, s, at, wrong) {
  let n = a.st;
  if (!wrong) n++; else n = Math.max(1, n - Math.ceil(wrong / 2) * (n >= 5 ? 2 : 1));
  const av = n >= 9 ? 0 : Math.floor((at + stageHours(s, n) * HOUR) / HOUR) * HOUR;
  return { ...a, st: n, av, pass: a.pass || (n >= 5 ? at : 0), burn: n >= 9 ? at : 0, guess: 1 };
}
const wkReady = (a, at) => a && a.start && a.st >= 1 && a.st <= 8 && a.av && a.av < at;

// ---- Unlocking --------------------------------------------------------------
export const known = (id) => { const c = db.card.get(id); return !!db.asg.get(id)?.pass || !!(c && (c.sus || (c.s >= 6 && c.reps >= 2))); };
export function byLevel() {
  if (byLevel.n !== db.subj.size || byLevel.src !== db.subj) {
    byLevel.src = db.subj; byLevel.n = db.subj.size; byLevel.map = new Map();
    for (const s of db.subj.values()) { if (s.hid) continue; if (!byLevel.map.has(s.l)) byLevel.map.set(s.l, []); byLevel.map.get(s.l).push(s); }
  }
  return byLevel.map;
}
export const resetLevels = () => { byLevel.n = -1; };
/** The level reached inside this app, which can run ahead of WaniKani's. */
export function appLevel() {
  let L = userLevel();
  while (L < maxLevel()) {
    const ks = (byLevel().get(L) || []).filter((s) => s.t === 'k');
    if (!ks.length || ks.filter((s) => known(s.id)).length < Math.ceil(ks.length * 0.9)) break;
    L++;
  }
  return L;
}
export function lessons() {
  const out = [], ahead = db.demo || db.set.ahead, lvl = ahead ? appLevel() : userLevel();
  for (let L = 1; L <= Math.min(lvl, maxLevel()); L++) for (const s of byLevel().get(L) || []) {
    if (db.card.has(s.id)) continue;
    const a = db.asg.get(s.id);
    if (a?.start) continue;
    if (a?.unl || (ahead && s.cs.every(known))) out.push(s);
  }
  const T = { r: 0, k: 1, v: 2, n: 2 };
  const base = (a, b) => a.l - b.l || T[a.t] - T[b.t] || a.p - b.p;
  if (db.set.order === 'fast') return out.sort((a, b) => (T[a.t] < 2 ? 0 : 1) - (T[b.t] < 2 ? 0 : 1) || base(a, b));
  if (db.set.order === 'mix') { // steady shuffle: same order all day
    const h = (s) => ((s.id * 2654435761) ^ (dayIdx(now()) * 40503)) >>> 0;
    return out.sort((a, b) => h(a) - h(b));
  }
  return out.sort(base);
}

// ---- Today ------------------------------------------------------------------
export function today() {
  const d = dayIdx(now()), rev = new Set(), les = new Set();
  for (let i = db.logs.length - 1; i >= 0; i--) {
    const l = db.logs[i];
    if (dayIdx(l.t) !== d) break;
    if (l.k === 'rev') rev.add(l.sid); else if (l.k === 'les') les.add(l.sid);
  }
  const b = meta('bonus');
  return { d, rev, les, bonusR: b?.d === d ? b.r : 0, bonusL: b?.d === d ? b.l : 0 };
}
export function addBonus(r, l) { const t = today(); setMeta('bonus', { d: t.d, r: t.bonusR + r, l: t.bonusL + l }); }

const active = (c) => !c.sus && !(c.burn && !db.set.burned) && usable(db.subj.get(c.id));
/** Items holding up the next WaniKani level. */
export const holdsLevel = (s) => s && (s.t === 'r' || s.t === 'k') && s.l === userLevel();
/** WaniKani is ready for these although the app's own date hasn't come. */
function wantsPace(c, s, at) {
  const how = db.set.wkPace;
  if (how === 'off' || db.demo) return false;
  const a = db.asg.get(c.id);
  if (!wkReady(a, at)) return false;
  return how === 'all' || (a.st < 5 && holdsLevel(s));
}
export function dueList(at = now()) {
  const d = dayIdx(at), out = [];
  for (const c of db.card.values()) {
    if (!active(c)) continue;
    const s = db.subj.get(c.id);
    if (dayIdx(c.due) <= d) out.push({ c, s, why: c.re ? 'again' : 'due' });
    else if (wantsPace(c, s, at)) out.push({ c, s, why: 'pace' });
  }
  return out;
}
/** What today still asks for, after the daily limit. */
export function plan(at = now()) {
  const t = today(), all = dueList(at), kk = k();
  const left = Math.max(0, db.set.revPerDay + t.bonusR - t.rev.size);
  // Unfinished items were already counted today, so they never use up the limit.
  const again = all.filter((x) => t.rev.has(x.c.id)), fresh = all.filter((x) => !t.rev.has(x.c.id));
  let pick = fresh;
  if (fresh.length > left) {
    // Over the limit: level-up items first, then whatever is still most rescuable.
    const rank = (x) => (holdsLevel(x.s) ? 10 : 0) + srs.recall(x.c, at, kk);
    pick = fresh.map((x) => [rank(x), x]).sort((a, b) => b[0] - a[0]).slice(0, left).map((p) => p[1]);
  }
  const backlog = fresh.length - pick.length;
  const les = lessons(), held = db.set.holdNew && backlog > db.set.revPerDay / 2;
  const lesLeft = Math.max(0, (held ? 0 : db.set.newPerDay) + t.bonusL - t.les.size);
  return { reviews: [...again, ...pick], backlog, doneRev: t.rev.size, lessons: les, lessonsToday: les.slice(0, lesLeft), doneLes: t.les.size, held };
}
export function loadMap() {
  const m = new Map();
  for (const c of db.card.values()) if (active(c)) { const d = dayIdx(c.due); m.set(d, (m.get(d) || 0) + 1); }
  return m;
}
export function forecast(days = 14) {
  const m = loadMap(), d = dayIdx(now()), out = [];
  let late = 0;
  for (const [i, n] of m) if (i <= d) late += n;
  for (let i = 0; i < days; i++) out.push(i ? m.get(d + i) || 0 : late);
  return out;
}

// ---- A study session --------------------------------------------------------
// kind: rev (reviews), les (lesson quiz), prac (extra practice, never affects timing)
export function newSession(kind, ids, opt = {}) {
  const items = {}, q = [];
  const split = kind !== 'prac' && (db.set.mode === 'type' || db.set.split);
  const mixed = apart(kind === 'rev' || opt.shuffle ? shuffle([...ids]) : ids);
  for (const id of mixed) {
    const s = db.subj.get(id);
    items[id] = { todo: split && isKV(s) ? 2 : 1, of: split && isKV(s) ? 2 : 1, g: 4, fail: 0 };
    if (split && isKV(s)) {
      const two = [{ id, p: 'm' }, { id, p: 'r' }];
      if (Math.random() < 0.5) two.reverse();
      q.push(...two);
    } else q.push({ id, p: isKV(s) ? 'b' : 'm' });
  }
  if (split && kind === 'rev') spreadPairs(q);
  return { kind, q, items, total: mixed.length, done: 0, right: 0, missed: [], front: opt.front || 'std', title: opt.title || '', at: now(), n: 0, type: kind !== 'prac' && db.set.mode === 'type' };
}
/** Keeps a kanji and a word that contains it from giving each other away. */
function apart(ids) {
  const a = [...ids], rel = (x, y) => { const s = db.subj.get(x), t = db.subj.get(y); return s.cs.includes(y) || t.cs.includes(x) || (s.c && s.c === t.c); };
  for (let i = 1; i < a.length; i++) if (rel(a[i - 1], a[i])) {
    const j = a.findIndex((x, n) => n > i && !rel(a[i - 1], x));
    if (j > 0) { const [x] = a.splice(j, 1); a.splice(i, 0, x); }
  }
  return a;
}
function spreadPairs(q) {
  for (let i = 0; i < q.length - 1; i += 2) { const j = Math.min(q.length - 1, i + 1 + Math.floor(Math.random() * 8)); const [x] = q.splice(i + 1, 1); q.splice(j, 0, x); }
}

/** What each button would do, for the labels on them. */
export function preview(sess, id) {
  const at = now(), set = setK(), lm = loadMap(), load = (d) => lm.get(d) || 0;
  const c = db.card.get(id), it = sess.items[id];
  const out = {};
  for (const g of [2, 3, 4]) {
    let n;
    if (!c) n = srs.schedule({ ...srs.grade({ id }, Math.min(g, 3), at), first: 1 }, at, set, load);
    else n = srs.schedule({ ...srs.grade(c, it.fail || c.re ? Math.min(g, 3) : Math.min(g, it.g), at, set.k), first: newToday(c, at) }, at, set, load);
    out[g] = n.iv;
  }
  if (out[4] <= out[3] && out[3] > 2) out[4] = out[3] + 1;
  return out;
}

/**
 * Records one answer. miss: which part was wrong ('m','r','b') when g is 1.
 * Returns an undo record.
 */
export function answer(sess, g, miss) {
  const { id, p } = sess.q[0], at = now(), set = setK(), s = db.subj.get(id);
  const undo = { sess: JSON.parse(JSON.stringify(sess)), id, card: db.card.get(id) || null, asg: db.asg.get(id) || null, logs: [], ops: [] };
  atomic(() => {
    sess.q.shift(); sess.n++;
    const it = sess.items[id];
    if (g === 1) {
      const part = p === 'b' ? miss || 'b' : p;
      if (!it.fail) { sess.missed.push(id); }
      it.fail++;
      // Ask again a few cards later, and only for the part that was missed.
      sess.q.splice(Math.min(sess.q.length, 4 + Math.floor(Math.random() * 3)), 0, { id, p: part, again: 1 });
      if (sess.kind === 'prac') return;
      const old = db.card.get(id);
      const c = old ? { ...old } : { id, pend: 0 };
      if (it.fail === 1 && old && !old.re) {
        undo.logs.push(addLog(logOf('rev', id, 1, at, old)));
        Object.assign(c, srs.grade(old, 1, at, set.k), { laps: (old.laps || 0) + 1, reps: (old.reps || 0) + 1, re: 1, due: at });
      }
      if (sess.kind === 'rev') {
        c.pm = (c.pm || 0) + (part !== 'r' ? 1 : 0); c.pr = (c.pr || 0) + (part !== 'm' ? 1 : 0);
        put('card', c);
      }
      return;
    }
    it.g = Math.min(it.g, g);
    if (--it.todo > 0) return;
    sess.done++;
    if (!it.fail) sess.right++;
    if (sess.kind === 'prac') return;
    finish(sess, it, s, at, set, undo);
  });
  return undo;
}
const logOf = (kind, sid, g, t, c) => ({ k: kind, sid, g, t, ...(c?.s ? { el: (t - c.last) / DAY, s: c.s, f: c.f, d: c.d } : {}) });

// Learned today: however well a repeat goes now, it is still checked tomorrow.
const newToday = (c, at) => (c.st && dayIdx(c.st) === dayIdx(at) ? 1 : 0);

function finish(sess, it, s, at, set, undo) {
  const lm = loadMap(), load = (d) => lm.get(d) || 0, id = s.id, old = db.card.get(id);
  let c;
  if (sess.kind === 'les') {
    c = { ...srs.grade({ id }, it.fail ? 2 : Math.min(it.g, 3), at), st: at, reps: 1, laps: 0, first: 1 };
    undo.logs.push(addLog(logOf('les', id, it.fail ? 1 : it.g, at)));
    undo.ops.push(...startOnWk(s, at));
  } else {
    const lapse = old.re || it.fail;
    c = { ...srs.grade(old, lapse ? Math.min(it.g, 3) : it.g, at, set.k) };
    if (!lapse) { undo.logs.push(addLog(logOf('rev', id, it.g, at, old))); c.reps = (old.reps || 0) + 1; }
    const a = db.asg.get(id);
    if (wkReady(a, at) && !db.demo) {
      undo.ops.push(addOp({ type: 'rev', sid: id, at, m: old.pm || 0, r: isKV(s) ? old.pr || 0 : 0, ...(a.guess ? {} : { was: a }) }));
      put('asg', predict(a, s, at, (old.pm || 0) + (isKV(s) ? old.pr || 0 : 0)));
    }
    if (newToday(old, at)) c.first = 1;
    delete c.re; delete c.pm; delete c.pr; delete c.burn;
  }
  const n = srs.schedule(c, at, set, load);
  if (it.g === 4 && !it.fail && sess.kind === 'rev' && !old.re && !newToday(old, at)) { // Easy always lands after Good
    const good = srs.schedule(srs.grade(old, 3, at, set.k), at, set, load);
    if (n.iv <= good.iv && good.iv > 2 && good.iv < set.maxGap) { n.iv = good.iv + 1; n.due = at + n.iv * DAY; }
  }
  put('card', n);
}
function startOnWk(s, at) {
  if (db.demo) return [];
  const a = db.asg.get(s.id), ids = [addOp({ type: 'start', sid: s.id, at, ...(a?.unl && !a.guess ? { was: a } : {}) })];
  if (a?.unl) put('asg', { ...a, start: at, st: 1, av: Math.floor((at + stageHours(s, 1) * HOUR) / HOUR) * HOUR, guess: 1 });
  return ids;
}

export function undoAnswer(u) {
  atomic(() => {
    u.card ? put('card', u.card) : del('card', u.id);
    if (u.asg) put('asg', u.asg);
    u.logs.forEach(dropLog);
    u.ops.forEach((o) => del('op', o));
  });
  return u.sess;
}
/** Undo works until the result has gone to WaniKani. */
export const canUndo = (u) => !!u && u.ops.every((o) => db.op.has(o));

/** Drops everything not yet attempted, so a session can end cleanly. */
export function wrapUp(sess) {
  const begun = (id) => sess.items[id].fail || sess.items[id].todo < sess.items[id].of;
  sess.q = sess.q.filter((x) => begun(x.id));
  sess.total = sess.done + new Set(sess.q.map((x) => x.id)).size;
}

// ---- One-tap changes to an item ---------------------------------------------
export function alreadyKnow(s) {
  atomic(() => {
    const at = now();
    let c = { ...srs.grade(srs.grade({ id: s.id }, 4, at - 7 * DAY), 3, at), st: at, reps: 2, laps: 0 };
    c = srs.schedule(c, at, { ...setK(), maxGap: 90 }, null);
    put('card', c);
    addLog({ k: 'know', sid: s.id, g: 4, t: at });
    if (!db.asg.get(s.id)?.start) startOnWk(s, at);
  });
}
export const setPaused = (id, on) => { const c = { ...db.card.get(id) }; on ? (c.sus = 1) : delete c.sus; put('card', c); };
export const reviewToday = (id) => put('card', { ...db.card.get(id), due: now() });

export function material(id) { return db.mat.get(id) || { id, syn: [], mn: '', rn: '' }; }
export function saveMaterial(id, patch) {
  atomic(() => {
    put('mat', { ...material(id), ...patch });
    if (!db.demo && !hasOp(id, 'mat')) addOp({ type: 'mat', sid: id, at: now() });
  });
}
export const meaningsOf = (s) => [...s.m, ...material(s.id).syn];

export function addMixup(a, b) {
  atomic(() => { for (const [x, y] of [[a, b], [b, a]]) { const m = meta('mix') || {}; m[x] = [...new Set([...(m[x] || []), y])]; setMeta('mix', m); } });
}
export function dropMixup(a, b) { const m = { ...(meta('mix') || {}) }; for (const [x, y] of [[a, b], [b, a]]) { m[x] = (m[x] || []).filter((z) => z !== y); if (!m[x].length) delete m[x]; } setMeta('mix', m); }
export function mixPairs() {
  const m = meta('mix') || {}, out = [];
  for (const a in m) for (const b of m[a]) if (+a < b && db.subj.has(+a) && db.subj.has(b)) out.push([+a, b]);
  return out;
}
/** Studied items that are easy to confuse with this one. */
export function lookalikes(s) {
  const out = new Map(), seen = (id) => db.card.has(id) || db.asg.get(id)?.start;
  const add = (id, why) => { if (id !== s.id && db.subj.has(id) && !out.has(id)) out.set(id, why); };
  (meta('mix')?.[s.id] || []).forEach((id) => add(id, 'You mixed these up before'));
  s.vs.filter(seen).forEach((id) => add(id, 'Looks alike'));
  if (isKV(s)) for (const o of db.subj.values()) {
    if (out.size > 11) break;
    if (o.t !== s.t || o.id === s.id || !seen(o.id)) continue;
    if (s.t === 'v' && o.r.some((r) => s.r.includes(r))) add(o.id, 'Same reading');
    else if (o.m.some((m) => s.m.includes(m))) add(o.id, 'Same meaning');
    else if (s.t === 'v' && s.cs.length > 1 && o.cs.some((c) => s.cs.includes(c)) && o.c.length === s.c.length) add(o.id, 'Shares a kanji');
  }
  return [...out].map(([id, why]) => ({ s: db.subj.get(id), why }));
}

// ---- Practice sets ----------------------------------------------------------
export function practiceSets() {
  const at = now(), recent = new Set(), started = [];
  for (let i = db.logs.length - 1; i >= 0 && at - db.logs[i].t < 3 * DAY; i--) if (db.logs[i].g === 1) recent.add(db.logs[i].sid);
  for (const c of db.card.values()) { const s = db.subj.get(c.id); if (usable(s)) started.push(s); }
  const cards = (s) => db.card.get(s.id);
  const voc = started.filter((s) => s.t === 'v' || s.t === 'n');
  return {
    recent: [...recent].filter((i) => usable(db.subj.get(i))),
    trouble: started.filter((s) => isTrouble(cards(s))).map((s) => s.id),
    listen: voc.filter((s) => s.au || db.demo).map((s) => s.id),
    recallJ: started.filter(isKV).map((s) => s.id),
    sentence: voc.filter((s) => s.sx).map((s) => s.id),
    pairs: mixPairs(),
  };
}
export const isTrouble = (c) => c && ((c.laps || 0) >= 3 || (c.seeded && c.d >= 7.5 && c.s < 30));
/** Practice favours what is closest to being forgotten. */
export function pickPractice(ids, n = 20) {
  const at = now();
  return shuffle(ids.map((id) => [srs.recall(db.card.get(id) || {}, at, k()) + Math.random() * 0.3, id]).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]));
}

// ---- Progress ---------------------------------------------------------------
export const WK_NAMES = ['Lesson', 'Apprentice 1', 'Apprentice 2', 'Apprentice 3', 'Apprentice 4', 'Guru 1', 'Guru 2', 'Master', 'Enlightened', 'Burned'];
export const strength = (c) => (!c ? 0 : c.burn || c.sus ? 4 : c.s < 4 ? 1 : c.s < 21 ? 2 : c.s < 90 ? 3 : 4);
export const STRENGTH = ['Not started', 'Fresh', 'Growing', 'Solid', 'Deep'];
/** Durtles-style bars: segments from passed on the left to locked on the right. */
export function levelBars(view = 'wk') {
  const out = [], top = Math.min(maxLevel(), Math.max(userLevel(), db.set.ahead || db.demo ? appLevel() : 0));
  const les = new Set(lessons().map((s) => s.id));
  for (let L = top; L >= 1; L--) for (const t of ['r', 'k', 'v']) {
    const ss = (byLevel().get(L) || []).filter((s) => (t === 'v' ? s.t === 'v' || s.t === 'n' : s.t === t));
    if (!ss.length) continue;
    const b = view === 'wk' ? [0, 0, 0, 0, 0, 0, 0] : [0, 0, 0, 0, 0, 0]; // wk: passed, A4..A1, lesson, locked
    for (const s of ss) {
      const a = db.asg.get(s.id), c = db.card.get(s.id);
      if (view === 'wk') b[a?.pass ? 0 : a?.st ? 5 - Math.min(4, a.st) : a?.unl ? 5 : 6]++;
      else b[c ? 4 - strength(c) : les.has(s.id) ? 4 : 5]++;
    }
    const doneN = view === 'wk' ? b[0] : b[0] + b[1];
    if (doneN === ss.length && L < userLevel()) continue;
    out.push({ l: L, t, n: ss.length, b, view, target: t === 'k' && L === userLevel() ? Math.ceil(ss.length * 0.9) : 0 });
  }
  return out;
}
/** Earliest WaniKani level-up if every review from here is right and on time. */
export function levelUpEta() {
  const at = now(), ks = (byLevel().get(userLevel()) || []).filter((s) => s.t === 'k');
  if (!ks.length || userLevel() >= maxLevel()) return 0;
  const toGuru = (s) => {
    const a = db.asg.get(s.id);
    if (a?.pass) return 0;
    let t, n;
    if (a?.st) { t = Math.max(at, a.av || at); n = a.st + 1; }
    else {
      t = a?.unl ? at : Math.max(at, ...s.cs.map((c) => (db.subj.get(c) ? toGuru(db.subj.get(c)) : 0)));
      t += stageHours(s, 1) * HOUR; n = 2;
    }
    for (; n < 5; n++) t += stageHours(s, n) * HOUR;
    return t;
  };
  return ks.map(toGuru).sort((a, b) => a - b)[Math.ceil(ks.length * 0.9) - 1];
}
export function recallStats(days = 30) {
  const from = now() - days * DAY;
  let n = 0, ok = 0;
  const kinds = { r: [0, 0], k: [0, 0], v: [0, 0] };
  for (let i = db.logs.length - 1; i >= 0 && db.logs[i].t > from; i--) {
    const l = db.logs[i];
    if (l.k !== 'rev' || !(l.el >= 0.8)) continue;
    const t = db.subj.get(l.sid)?.t, b = kinds[t === 'n' ? 'v' : t];
    n++; if (b) b[1]++;
    if (l.g > 1) { ok++; if (b) b[0]++; }
  }
  return { n, ok, kinds };
}
export function perDay(days = 21) {
  const d = dayIdx(now()), out = Array.from({ length: days }, () => ({ rev: 0, les: 0 }));
  const seen = new Set();
  for (let i = db.logs.length - 1; i >= 0; i--) {
    const l = db.logs[i], o = d - dayIdx(l.t);
    if (o >= days) break;
    if (l.k !== 'rev' && l.k !== 'les') continue;
    const key = o + l.k + l.sid;
    if (o >= 0 && !seen.has(key)) { seen.add(key); out[days - 1 - o][l.k]++; }
  }
  return out;
}
export function retune() {
  if (!db.set.tune || meta('kDay') === dayIdx(now())) return;
  setMeta('kDay', dayIdx(now()));
  setMeta('k', srs.tune(db.logs));
}
export function reminderCounts() {
  const d = dayIdx(now()), o = {};
  let sum = 0;
  forecast(14).forEach((n, i) => { sum += i ? n : plan().reviews.length; o[dayKey(d + i)] = Math.min(db.set.revPerDay, sum); });
  return o;
}
export { detail };
