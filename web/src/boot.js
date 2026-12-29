// Start-up, updates, backup and everything that talks to the phone itself.
import { P, now } from './platform.js';
import * as D from './db.js';
import * as St from './study.js';
import * as Sy from './sync.js';
import { loadDemo } from './demo.js';
import { dayIdx } from './util.js';
import { bump, toast, nav, back, tab } from './ui/core.jsx';
import { heldOps } from './ui/study.jsx';
const { db, meta, setMeta } = D;

export const update = { state: '', notes: '', msg: '' };
const KEEP = ['meta', 'asg', 'mat', 'card', 'log', 'op'];
const errors = [];

export function start() {
  D.openDb(localDemo());
  if (db.demo && !db.subj.size) loadDemo(D);
  Sy.onStatus(() => bump());
  const kg = (window.__kg = window.__kg || {});
  kg.back = () => {
    if (nav.sheet) { nav.sheet(); return true; }
    if (nav.guard && nav.guard()) return true;
    if (nav.stack.length) { back(); return true; }
    if (nav.tab !== 'home') { tab('home'); return true; }
    return false;
  };
  kg.resume = () => { bump(); if (now() - (meta('synced') || 0) > 6e5) Sy.sync({ held: heldOps() }).then(daily); P.checkUpdate(false); };
  kg.pause = () => { Sy.flush(heldOps()).catch(() => {}); setReminder(); };
  kg.update = (j) => { const u = JSON.parse(j); Object.assign(update, { state: u.state === 'none' || u.state === 'error' ? update.state : u.state, notes: u.notes || '', msg: { none: 'You have the newest version.', error: 'Couldn’t check for updates: ' + (u.error || 'no connection') + '.', web: 'An update is ready. It goes in the next time the app starts.', shell: 'A bigger update is ready to install.' }[u.state] }); bump(); };
  kg.file = () => kg.restore(P.takeFile());
  kg.restore = (t) => { try { restore(t); toast(P.hasToken() ? 'Backup restored' : 'Backup restored. Connect your token to finish'); Sy.sync(); } catch (e) { toast('That file couldn’t be restored: ' + e.message); } };
  kg.toast = (t) => toast(t);
  addEventListener('error', (e) => errors.push(`${new Date().toISOString()} ${e.message} ${e.filename}:${e.lineno}`));
  addEventListener('unhandledrejection', (e) => errors.push(`${new Date().toISOString()} ${e.reason?.stack || e.reason}`));
  St.retune(); setReminder();
  Sy.sync().then(daily);
}
const localDemo = () => !P.hasToken() && !!P.get('meta', 'demo')?.v;
export function startDemo() { P.batch([['put', 'meta', 'demo', '{"_k":"demo","v":1}']]); D.openDb(true); if (!db.subj.size) loadDemo(D); St.resetLevels(); tab('home'); }
export function leaveDemo() { P.batch([['del', 'meta', 'demo']]); D.openDb(false); St.resetLevels(); tab('home'); }
export function signOut() { P.setToken(''); D.wipe([...KEEP, 'subj', 'detail']); D.openDb(false); St.resetLevels(); Sy.status.error = ''; P.remind(false, 8, 0, {}); tab('home'); }

function daily() {
  if (db.demo || !meta('ready') || meta('bkDay') === dayIdx(now())) return;
  setMeta('bkDay', dayIdx(now()));
  P.autoBackup(pack());
}
const pack = () => JSON.stringify({ app: 'kigumi', v: 1, at: now(), data: Object.fromEntries(KEEP.map((s) => [s, [...db[s].values()].filter((x) => !/^(cur\.|since\.|q$|sess$)/.test(x._k || ''))])) });
export function makeBackup() { P.saveFile(`kigumi-backup-${new Date(now()).toISOString().slice(0, 10)}.json`, pack()); }
export function restore(text) {
  const b = JSON.parse(text);
  if (b.app !== 'kigumi' || !b.data?.card) throw new Error('it isn’t a Kigumi backup');
  if (db.demo) leaveDemo();
  const have = meta('who'), theirs = b.data.meta.find((x) => x._k === 'who')?.v;
  if (have && theirs && have !== theirs) throw new Error(`it belongs to ${theirs}`);
  const subs = meta('since.subjects');
  D.atomic(() => { D.wipe(KEEP); for (const s of KEEP) for (const r of b.data[s] || []) D.put(s, r); if (subs) setMeta('since.subjects', subs); });
  D.openDb(false); St.resetLevels(); tab('home');
}
export function setReminder() { const [h, m] = db.set.remindAt.split(':').map(Number); P.remind(!!db.set.remind, h, m, db.set.remind ? St.reminderCounts() : {}); }
/** Enough to diagnose a problem, without the token or any study content. */
export const report = () => JSON.stringify({ ...P.info(), at: new Date().toISOString(), demo: db.demo, level: St.userLevel(), counts: Object.fromEntries(D.STORES.map((s) => [s, db[s].size])), set: db.set, k: meta('k'), synced: meta('synced'), sync: Sy.status, notes: (meta('notes') || []).slice(-15), waiting: [...db.op.values()].slice(0, 5).map(({ type, at, tried }) => ({ type, at, tried })), errors: errors.slice(-10), ua: navigator.userAgent }, null, 1);
