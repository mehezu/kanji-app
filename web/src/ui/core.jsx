import { h, Fragment } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { P } from '../platform.js';
import { db, detail } from '../db.js';
import { pieces, locate } from '../text.js';

let render = () => {};
export const onBump = (f) => { render = f; };
export const bump = () => render();

// ---- Moving between screens
export const nav = { tab: 'home', stack: [], toast: null };
export const go = (page, props = {}) => { nav.stack.push({ page, props, key: Math.random() }); bump(); scrollTo(0, 0); };
export const swap = (page, props = {}) => { nav.stack.pop(); go(page, props); };
export const back = () => { nav.stack.pop(); bump(); };
export const tab = (t) => { nav.tab = t; nav.stack = []; bump(); scrollTo(0, 0); };
let toastT;
export function toast(msg) { nav.toast = msg; clearTimeout(toastT); toastT = setTimeout(() => { nav.toast = null; bump(); }, 2600); bump(); }

export const COLOR = { r: 'var(--r)', k: 'var(--k)', v: 'var(--v)', n: 'var(--v)' };
export const TYPES = { r: 'Radical', k: 'Kanji', v: 'Word', n: 'Word' };

const FONTS = ['textbook', 'gothic', 'mincho', 'brush'];
export const fontFor = (id, n = 0) => 'f-' + (db.set.font === 'mix' ? FONTS[(id * 7 + n * 3 + Math.floor(Date.now() / 36e5)) % 4] : db.set.font);

const D = {
  gear: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.2 2.2M16.9 16.9l2.2 2.2M4.9 19.1l2.2-2.2M16.9 7.1l2.2-2.2',
  sync: 'M20 11a8 8 0 0 0-14.3-4M4 13a8 8 0 0 0 14.3 4M5 3v4.5h4.5M19 21v-4.5h-4.5', back: 'M15 5l-7 7 7 7', undo: 'M8 5L4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-4',
  close: 'M6 6l12 12M18 6L6 18', sound: 'M4 10v4h3.5L12 18V6L7.5 10zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11', home: 'M4 11l8-7 8 7M6 10v10h12V10', find: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16.2 16.2L21 21',
  practice: 'M4 20l4-1L19.5 7.5a2.1 2.1 0 0 0-3-3L5 16zM14.5 6.5l3 3', stats: 'M5 20v-7M12 20V5M19 20v-10', edit: 'M4 20l4-1L19.5 7.5a2.1 2.1 0 0 0-3-3L5 16z', check: 'M5 12.5l4.5 4.5L19 7.5', flag: 'M6 21V4h11l-2 4 2 4H6',
};
export const Icon = ({ n, s = 22 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={D[n]} /></svg>;
export const IconBtn = ({ n, label, onClick, cls = '', disabled }) => <button class={'icon ' + cls} aria-label={label} title={label} onClick={onClick} disabled={disabled}><Icon n={n} /></button>;

/** The item itself, large or small. A few radicals only exist as drawings. */
export function Glyph({ s, cls = '', n = 0, plain }) {
  if (s.c) return <span lang="ja" class={`glyph ${plain ? '' : fontFor(s.id, n)} ${cls}`} style={{ '--n': [...s.c].length }}>{s.c}</span>;
  if (s.img) { const u = `url("${P.media(s.img)}")`; return <span role="img" aria-label={s.m[0]} class={'glyph pic ' + cls} style={{ maskImage: u, WebkitMaskImage: u }} />; }
  return <span class={'glyph word ' + cls}>{s.m[0]}</span>;
}
export const Rich = ({ t }) => <p class="rich">{pieces(t).map(([k, x]) => (k ? <mark class={'m-' + k} lang={k === 'ja' ? 'ja' : undefined}>{x}</mark> : x))}</p>;
export function Sentence({ s, ja, en, open }) {
  const [show, setShow] = useState(!!open), at = locate(ja, s.c || '');
  return <div class="sentence">
    <p lang="ja">{at ? <>{ja.slice(0, at[0])}<b>{ja.slice(at[0], at[0] + at[1])}</b>{ja.slice(at[0] + at[1])}</> : ja}</p>
    <div class="row"><IconBtn n="sound" label="Read the sentence aloud" onClick={() => P.speak(ja)} />
      {show ? <p class="dim">{en}</p> : <button class="link" onClick={() => setShow(true)}>Show English</button>}</div>
  </div>;
}

let audio = null, playId = 0;
export async function play(s, quiet) {
  const id = ++playId, d = detail(s.id), want = db.set.voice;
  let list = (d.au || []).filter((a) => !a.p || !s.r.length || a.p === s.r[0]);
  if (!list.length) list = d.au || [];
  const v = list.filter((a) => want === 'any' || a.g === want), src = (v.length ? v : list)[Math.floor(Math.random() * (v.length || list.length))];
  if (!src) { if (!quiet) P.speak(s.r[0] || s.c); return; }
  try {
    const r = await fetch(P.media(src.u));
    if (!r.ok) throw 0;
    const u = URL.createObjectURL(await r.blob());
    if (id !== playId) return URL.revokeObjectURL(u);
    audio?.pause(); audio = new Audio(u); audio.onended = () => URL.revokeObjectURL(u);
    await audio.play();
  } catch { if (!quiet) P.speak(s.r[0] || s.c); }
}
export const stopSound = () => { playId++; audio?.pause(); };
/** Fetches sounds ahead of time so they work offline. */
export async function warm(ids) { for (const id of ids) for (const a of (detail(id).au || []).slice(0, 2)) await fetch(P.media(a.u)).catch(() => {}); }

export const Bar = ({ title, right, onBack = back }) => <header class="bar"><IconBtn n="back" label="Back" onClick={onBack} /><h1>{title}</h1><span class="grow" />{right}</header>;
export const Seg = ({ v, opts, on, label }) => <div class="seg" role="group" aria-label={label}>{opts.map(([k, t]) => <button aria-pressed={v === k} onClick={() => on(k)}>{t}</button>)}</div>;
export function Sheet({ title, onClose, children }) {
  useEffect(() => { const old = nav.sheet; nav.sheet = onClose; return () => { nav.sheet = old; }; });
  return <div class="veil" onClick={(e) => e.target === e.currentTarget && onClose()}><section class="sheet" role="dialog" aria-label={title}><div class="row"><h2>{title}</h2><span class="grow" /><IconBtn n="close" label="Close" onClick={onClose} /></div>{children}</section></div>;
}
export const Tile = ({ s, sub, on, pressed }) => <button class={'tile t-' + s.t} onClick={on} aria-pressed={pressed}><Glyph s={s} plain /><small>{sub ?? s.m[0]}</small></button>;
export const Line = ({ s, note, on }) => <button class="line" onClick={on || (() => go('item', { id: s.id }))}><span class={'chip t-' + s.t}><Glyph s={s} plain /></span><span class="what"><span lang="ja">{s.r[0] || ''}</span> {s.m[0]}</span>{note && <small class="dim">{note}</small>}</button>;
