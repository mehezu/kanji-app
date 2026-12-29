// All data lives in memory and is written through to the phone's database.
import { P } from './platform.js';

export const STORES = ['meta', 'subj', 'asg', 'mat', 'card', 'log', 'op'];
export const DEFAULTS = {
  target: 0.9, maxGap: 365, tune: true,
  newPerDay: 10, revPerDay: 100, batch: 5, holdNew: true,
  mode: 'flip', split: false, order: 'level', ahead: false, wkPace: 'level', burned: false,
  audio: true, voice: 'any', font: 'textbook', theme: 'auto', keepMeaning: false,
  remind: false, remindAt: '08:00',
};
export const db = { demo: false };
let prefix = '';
let tx = null;

export function openDb(demo = false) {
  prefix = demo ? 'demo.' : '';
  db.demo = demo;
  for (const s of STORES) db[s] = new Map(P.load(prefix + s).map((v) => [v._k ?? v.id, v]));
  db.set = { ...DEFAULTS, ...(meta('set') || {}) };
  db.logs = [...db.log.values()].sort((a, b) => a.t - b.t);
}
export const meta = (k) => db.meta.get(k)?.v;
export const setMeta = (k, v) => put('meta', { _k: k, v });
export function saveSettings(patch) { db.set = { ...db.set, ...patch }; setMeta('set', db.set); }
export function put(store, v) {
  db[store].set(v._k ?? v.id, v);
  write(['put', prefix + store, String(v._k ?? v.id), JSON.stringify(v)]);
}
export function del(store, k) { db[store].delete(k); write(['del', prefix + store, String(k)]); }
export const putDetail = (id, v) => write(['put', prefix + 'detail', String(id), JSON.stringify(v)]);
export const detail = (id) => P.get(prefix + 'detail', id) || {};
export const wipe = (stores) => { for (const s of stores) { db[s]?.clear?.(); write(['wipe', prefix + s]); } };
function write(op) { tx ? tx.push(op) : P.batch([op]); }
/** Groups writes so they all land or none do. */
export function atomic(fn) {
  if (tx) return fn();
  tx = [];
  let r, ops;
  try { r = fn(); } finally { ops = tx; tx = null; }
  if (ops.length) P.batch(ops);
  return r;
}
export function addLog(l) { l.id = l.t * 1000 + Math.floor(Math.random() * 1000); put('log', l); db.logs.push(l); return l.id; }
export function dropLog(id) { del('log', id); const i = db.logs.findIndex((l) => l.id === id); if (i >= 0) db.logs.splice(i, 1); }
let opSeq = 0;
export function addOp(o) { o.id = `${o.at}-${String(++opSeq).padStart(5, '0')}-${o.sid}`; put('op', o); return o.id; }
export const hasOp = (sid, type) => { for (const o of db.op.values()) if (o.sid === sid && (!type || o.type === type)) return true; return false; };
