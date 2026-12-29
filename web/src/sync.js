// Two-way sync with WaniKani. The app owns review dates; WaniKani is told about
// every lesson, and every review done while WaniKani considered the item due.
//
// Promises kept here:
//  - results wait on the phone until WaniKani confirms them, so none are lost
//  - after an unclear failure we look before sending again, so none count twice
//  - nothing is ever sent that wasn't actually answered
import { P, now } from './platform.js';
import { db, meta, setMeta, put, putDetail, del, atomic, addLog, hasOp } from './db.js';
import { DAY, HOUR, ts } from './util.js';
import * as srs from './srs.js';
import { stageHours, resetLevels, k } from './study.js';

export const status = { busy: false, step: '', done: 0, total: 0, error: '', auth: true };
let notify = () => {};
export const onStatus = (f) => { notify = f; };
const say = (o) => { Object.assign(status, o); notify(); };

class Stop extends Error { constructor(kind, msg) { super(msg); this.kind = kind; } }
const wait = (ms) => (P.sleep ? P.sleep(ms) : new Promise((r) => setTimeout(r, ms)));

async function call(method, path, body) {
  for (let i = 0; ; i++) {
    const r = await P.wk(method, path, body);
    if (r.status === 429 && i < 4) {
      const reset = +(r.headers['ratelimit-reset'] || 0) * 1000;
      await wait(Math.min(61e3, Math.max(1500, reset - now() + 500)));
      continue;
    }
    if (r.status === 0) throw new Stop('offline', 'No connection to WaniKani');
    if (r.status === 401) throw new Stop('auth', 'WaniKani no longer accepts your token');
    if (r.status === 403 && method === 'GET') throw new Stop('auth', 'Your token is not allowed to read this');
    if (r.status >= 500 || r.status === 429) throw new Stop('server', 'WaniKani is having trouble. Your results are safe on the phone.');
    let j = null;
    try { j = r.text ? JSON.parse(r.text) : null; } catch { throw new Stop('server', 'WaniKani sent something unreadable'); }
    return { status: r.status, j };
  }
}

/** Reads a collection page by page. Remembers its place, so a cut-off download resumes. */
async function pull(name, path, onPage) {
  const curKey = 'cur.' + name, sinceKey = 'since.' + name;
  let cur = meta(curKey);
  if (!cur) {
    const since = meta(sinceKey);
    cur = { url: path + (since ? (path.includes('?') ? '&' : '?') + 'updated_after=' + encodeURIComponent(since) : ''), at: null };
  }
  let n = 0;
  while (cur.url) {
    const { j, status: st } = await call('GET', cur.url);
    if (st !== 200) { setMeta(curKey, null); throw new Stop('server', `WaniKani answered ${st} for ${name}`); }
    n += j.data.length;
    // Keep the timestamp of the first page: later changes then show up next time.
    cur = { url: j.pages?.next_url || null, at: cur.at || j.data_updated_at || meta(sinceKey) || null };
    atomic(() => { onPage(j.data, j.total_count, n); setMeta(curKey, cur.url ? cur : null); if (!cur.url) setMeta(sinceKey, cur.at); });
  }
  return n;
}

const TYPE = { radical: 'r', kanji: 'k', vocabulary: 'v', kana_vocabulary: 'n' };
export function slimSubject(o) {
  const d = o.data, ok = (a) => a.filter((x) => x.accepted_answer).sort((a, b) => b.primary - a.primary);
  const rd = d.readings || [], aux = d.auxiliary_meanings || [];
  const svg = (d.character_images || []).find((i) => i.content_type === 'image/svg+xml');
  const s = {
    id: o.id, t: TYPE[o.object], c: d.characters, l: d.level, p: d.lesson_position || 0,
    m: ok(d.meanings).map((x) => x.meaning), r: ok(rd).map((x) => x.reading),
    cs: d.component_subject_ids || [], as: d.amalgamation_subject_ids || [], vs: d.visually_similar_subject_ids || [],
    ss: d.spaced_repetition_system_id || 1,
  };
  if (o.object === 'kanji') s.or = rd.filter((x) => !x.accepted_answer).map((x) => x.reading);
  if (svg && !d.characters) s.img = svg.url;
  if (d.hidden_at) s.hid = 1;
  if (d.pronunciation_audios?.length) s.au = 1;
  if (d.context_sentences?.length) s.sx = 1;
  const wl = aux.filter((x) => x.type === 'whitelist').map((x) => x.meaning), bl = aux.filter((x) => x.type === 'blacklist').map((x) => x.meaning);
  if (wl.length) s.wl = wl;
  if (bl.length) s.bl = bl;
  const by = (t) => rd.filter((x) => x.type === t).map((x) => x.reading);
  const det = {
    mm: d.meaning_mnemonic || '', mh: d.meaning_hint || '', rm: d.reading_mnemonic || '', rh: d.reading_hint || '',
    cx: (d.context_sentences || []).map((x) => [x.ja, x.en]), pos: d.parts_of_speech || [],
    on: by('onyomi'), kun: by('kunyomi'), nan: by('nanori'), url: d.document_url || '',
    au: (d.pronunciation_audios || []).filter((a) => a.content_type === 'audio/mpeg' || a.content_type === 'audio/webm')
      .sort((a, b) => (a.content_type === 'audio/mpeg' ? 0 : 1) - (b.content_type === 'audio/mpeg' ? 0 : 1))
      .filter((a, i, all) => all.findIndex((b) => b.metadata?.voice_actor_id === a.metadata?.voice_actor_id && b.metadata?.pronunciation === a.metadata?.pronunciation) === i)
      .map((a) => ({ u: a.url, g: a.metadata?.gender === 'female' ? 'f' : 'm', p: a.metadata?.pronunciation || '' })),
  };
  return [s, det];
}
export const slimAsg = (o) => ({
  id: o.data.subject_id, aid: o.id, st: o.data.srs_stage, unl: ts(o.data.unlocked_at), start: ts(o.data.started_at),
  pass: ts(o.data.passed_at), burn: ts(o.data.burned_at), av: ts(o.data.available_at), up: ts(o.data_updated_at),
});

export async function connect() {
  const { j } = await call('GET', '/v2/user');
  saveUser(j.data);
  return j.data;
}
function saveUser(u) {
  setMeta('user', { name: u.username, level: u.level, max: u.subscription?.max_level_granted ?? 3, ends: ts(u.subscription?.period_ends_at), vac: ts(u.current_vacation_started_at) });
}

let running = null;
export function sync(opt = {}) {
  if (db.demo || !P.hasToken()) return Promise.resolve(false);
  if (running) return running;
  running = run(opt).finally(() => { running = null; });
  return running;
}
async function run({ held } = {}) {
  say({ busy: true, error: '', step: 'Checking in with WaniKani', done: 0, total: 0 });
  try {
    await connect();
    if (!meta('srs')) {
      const { j } = await call('GET', '/v2/spaced_repetition_systems'), o = {}, U = { milliseconds: 36e5, seconds: 3600, minutes: 60, hours: 1, days: 1 / 24, weeks: 1 / 168 };
      for (const x of j.data) o[x.id] = x.data.stages.filter((s) => s.position >= 1 && s.position <= 8).sort((a, b) => a.position - b.position).map((s) => s.interval / (U[s.interval_unit] || 3600));
      if (j.data.length) setMeta('srs', o);
    }
    const first = !meta('ready'), whole = !meta('since.subjects');
    if (!first) { say({ step: 'Sending your results' }); await flush(held); }
    say({ step: whole ? 'Downloading kanji and words' : 'Checking for changes' });
    await pull('subjects', '/v2/subjects', (rows, total) => {
      for (const o of rows) { if (!TYPE[o.object]) continue; const [s, d] = slimSubject(o); put('subj', s); putDetail(s.id, d); }
      say({ done: whole ? db.subj.size : 0, total: whole ? total : 0 });
    });
    resetLevels();
    say({ step: 'Reading your progress', done: 0, total: 0 });
    const changed = new Set();
    await pull('assignments', '/v2/assignments', (rows) => {
      for (const o of rows) {
        const a = slimAsg(o);
        if (db.asg.get(a.id)?.guess && (hasOp(a.id, 'rev') || hasOp(a.id, 'start'))) continue; // our own change is still on its way
        put('asg', a); changed.add(a.id);
      }
    });
    await pull('study_materials', '/v2/study_materials', (rows) => {
      for (const o of rows) if (!hasOp(o.data.subject_id, 'mat')) {
        const old = db.mat.get(o.data.subject_id) || {};
        put('mat', { ...old, id: o.data.subject_id, wid: o.id, syn: o.data.meaning_synonyms || [], mn: o.data.meaning_note || '', rn: o.data.reading_note || '' });
      }
    });
    const stats = new Map();
    if (first) await pull('review_statistics', '/v2/review_statistics', (rows) => {
      const m = meta('stats') || {};
      for (const { data: d } of rows) m[d.subject_id] = [d.meaning_correct + d.reading_correct, d.meaning_incorrect + d.reading_incorrect];
      setMeta('stats', m);
    });
    for (const [i, v] of Object.entries(meta('stats') || {})) stats.set(+i, v);
    atomic(() => {
      reconcile(first ? db.asg.keys() : changed, stats);
      if (first) { setMeta('ready', now()); setMeta('stats', null); }
    });
    await flush(held); // lessons that WaniKani has only just unlocked
    setMeta('synced', now());
    say({ busy: false, step: '', auth: true });
    return true;
  } catch (e) {
    say({ busy: false, step: '', auth: e.kind !== 'auth', error: e.kind ? e.message : 'Sync hit a problem: ' + e.message });
    if (!e.kind) console.error(e);
    return false;
  }
}

/** Brings the app's own cards in line with what WaniKani says. */
export function reconcile(ids, stats = new Map()) {
  for (const id of ids) {
    const a = db.asg.get(id), s = db.subj.get(id), c = db.card.get(id);
    if (!a || !s || a.guess) continue;
    if (!a.start) {
      // Started here before and now not started there: the level was reset on WaniKani.
      if (c?.wk && !hasOp(id)) del('card', id);
      continue;
    }
    if (!c) {
      const hrs = stageHours(s, Math.min(8, Math.max(1, a.st))), [ok, bad] = stats.get(id) || [0, 0];
      if (a.st >= 9) {
        const at = a.burn || a.up || now();
        put('card', { id, s: 400, f: 1200, d: 4, last: at, st: a.start, reps: 9, laps: 0, due: at + 365 * DAY, iv: 365, burn: 1, wk: a.st });
        continue;
      }
      const last = Math.min(now(), a.av ? a.av - hrs * HOUR : a.up || a.start);
      const n = srs.seed(id, { stage: Math.max(1, a.st), last, correct: ok, wrong: bad, start: a.start, stageDays: hrs / 24 });
      n.iv = Math.max(1, Math.round(Math.min(db.set.maxGap, srs.gap(n, db.set.target))));
      n.due = last + n.iv * DAY; n.wk = a.st;
      put('card', n);
    } else if (c.wk !== a.st) {
      // Studied somewhere else, such as the website or Smouldering Durtles.
      if (c.wk && !c.burn && a.up > c.last) {
        const g = a.st > c.wk ? 3 : 1, at = Math.min(now(), a.up);
        addLog({ k: 'ext', sid: id, g, t: at });
        put('card', { ...srs.schedule({ ...srs.grade(c, g, at, k()), reps: c.reps + 1, laps: (c.laps || 0) + (g === 1 ? 1 : 0) }, at, { ...db.set, k: k() }, null), wk: a.st });
      } else put('card', { ...c, wk: a.st });
    }
  }
}

// ---- Sending ----------------------------------------------------------------
const note = (t) => setMeta('notes', [...(meta('notes') || []), { t: now(), m: t }].slice(-40));
function settle(op, a) {
  atomic(() => {
    if (a) {
      // Later results for the same item are still waiting: keep our own forecast then.
      const more = [...db.op.values()].some((o) => o.id !== op.id && o.sid === op.sid && o.type === 'rev');
      if (!more) put('asg', a); else put('asg', { ...a, guess: 1 });
      const c = db.card.get(op.sid);
      if (c) put('card', { ...c, wk: a.st });
    }
    del('op', op.id);
  });
}
async function fresh(sid) {
  const { j } = await call('GET', '/v2/assignments?subject_ids=' + sid);
  return j?.data?.[0] ? slimAsg(j.data[0]) : null;
}
let flushing = null;
export function flush(held = new Set()) {
  if (db.demo || !P.hasToken()) return Promise.resolve();
  if (flushing) return flushing;
  flushing = (async () => {
    for (const op of [...db.op.values()].sort((a, b) => (a.id < b.id ? -1 : 1))) {
      if (held.has(op.id) || !db.op.has(op.id)) continue;
      // Keep one item's results in order.
      if ([...db.op.values()].some((o) => o.sid === op.sid && o.type !== 'mat' && op.type !== 'mat' && o.id < op.id)) continue;
      if (op.type === 'mat') await sendMaterial(op); else await sendProgress(op);
      notify();
    }
  })().finally(() => { flushing = null; });
  return flushing;
}
async function sendProgress(op) {
  const s = db.subj.get(op.sid);
  let a = db.asg.get(op.sid);
  // Unsure what WaniKani has? Look first.
  if (op.type === 'start' && !op.tried && !a?.guess && !a?.unl) return; // still locked there: keep it for later
  if (op.was && !op.tried) a = op.was; // exactly what WaniKani told us before this answer
  else if (!a || a.guess || op.tried) a = await fresh(op.sid);
  const name = s?.c || s?.m?.[0] || op.sid;
  if (op.type === 'start') {
    if (a?.start) return settle(op, a);
    if (!a?.unl) return; // not unlocked there yet: keep it for later
    put('op', { ...op, tried: 1 });
    const { status: st, j } = await call('PUT', `/v2/assignments/${a.aid}/start`, { assignment: { started_at: new Date(Math.max(op.at, a.unl)).toISOString() } });
    if (st === 200) return settle(op, slimAsg(j));
    if (st === 403) { note(`Your token can't start lessons, so ${name} stayed a lesson on WaniKani.`); say({ error: 'Your token needs permission to start lessons and create reviews. Make a new one with those boxes ticked.' }); return; }
    note(`WaniKani didn't accept the lesson for ${name} (${st}).`);
    if (st === 422 && (op.no || 0) < 3) return void put('op', { ...op, tried: 1, no: (op.no || 0) + 1 });
    return settle(op, null);
  }
  if (!a) return settle(op, null);
  if (op.tried && op.base && (a.st !== op.base.st || a.av !== op.base.av)) return settle(op, a); // it did arrive
  if (!a.start || !a.av || a.st >= 9 || a.av >= op.at) { // too early for WaniKani; the app has already counted it
    return settle(op, a);
  }
  put('op', { ...op, tried: 1, base: { st: a.st, av: a.av } });
  const { status: st, j } = await call('POST', '/v2/reviews', { review: { assignment_id: a.aid, incorrect_meaning_answers: op.m, incorrect_reading_answers: op.r, created_at: new Date(op.at).toISOString() } });
  if (st === 200 || st === 201) {
    const up = j.resources_updated?.assignment;
    return settle(op, up ? slimAsg(up) : await fresh(op.sid));
  }
  if (st === 403) { say({ error: 'Your token needs permission to create reviews. Make a new one with that box ticked.' }); return void put('op', { ...op, tried: 0 }); }
  note(`WaniKani didn't accept the review of ${name} (${st}).`);
  settle(op, await fresh(op.sid));
}
async function sendMaterial(op) {
  const m = db.mat.get(op.sid);
  if (!m) return void del('op', op.id);
  const body = { study_material: { meaning_synonyms: m.syn, meaning_note: m.mn || null, reading_note: m.rn || null } };
  let wid = m.wid;
  if (!wid) { const { j } = await call('GET', '/v2/study_materials?subject_ids=' + op.sid); wid = j?.data?.[0]?.id; }
  const { status: st, j } = wid ? await call('PUT', `/v2/study_materials/${wid}`, body)
    : await call('POST', '/v2/study_materials', { study_material: { subject_id: op.sid, ...body.study_material } });
  const cur = db.mat.get(op.sid);
  if (st < 300) {
    atomic(() => {
      put('mat', { ...cur, wid: j?.id || wid });
      if (cur === m) del('op', op.id); // edited again meanwhile: the next pass sends the newer version
    });
  } else {
    note(`WaniKani didn't accept your notes or synonyms for item ${op.sid} (${st}). They're still saved here.`);
    del('op', op.id);
  }
}
