import { useState } from 'preact/hooks';
import { P, now } from '../platform.js';
import { db, detail } from '../db.js';
import * as St from '../study.js';
import * as srs from '../srs.js';
import { dayIdx, plural } from '../util.js';
import { Glyph, Sentence, Icon, IconBtn, Tile, Bar, go, bump, toast, play, TYPES } from './core.jsx';
import { Stories, SynSheet } from './study.jsx';

const when = (t) => { const n = dayIdx(t) - dayIdx(now()); return n < 0 ? `${plural(-n, 'day')} overdue` : n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${plural(n, 'day')}`; };
export function Item({ id }) {
  const s = db.subj.get(id);
  return <main class={'page t-' + s.t}><Bar title={`${TYPES[s.t]}, level ${s.l}`} /><div class="field solo"><Glyph s={s} cls="huge" /></div><ItemBody s={s} /><Memory s={s} /></main>;
}
export function ItemBody({ s, lesson }) {
  const d = detail(s.id), [syn, setSyn] = useState(false), m = St.material(s.id);
  const rel = (ids) => ids.map((i) => db.subj.get(i)).filter((x) => x && !x.hid);
  const parts = rel(s.cs), used = rel(s.as || []).sort((a, b) => a.l - b.l), sim = lesson ? rel(s.vs).filter((x) => x.l <= St.userLevel()) : rel(s.vs);
  const Row = ({ t, v }) => (v?.length ? <p class="pairs"><span class="dim">{t}</span> <span lang="ja">{v.join('、')}</span></p> : null);
  return <div class="body">
    <p class="meaning">{s.m.join(', ')}{m.syn.length > 0 && <span class="dim">, {m.syn.join(', ')}</span>} <button class="link" onClick={() => setSyn(true)}>{m.syn.length ? 'Edit synonyms' : 'Add synonym'}</button></p>
    {s.t === 'k' && <><p class="reading" lang="ja">{s.r.join('、')}</p><Row t="On" v={d.on} /><Row t="Kun" v={d.kun} /><Row t="Names" v={d.nan} /></>}
    {s.t === 'v' && <p class="reading" lang="ja">{s.r.join('、')}<IconBtn n="sound" label="Play" onClick={() => play(s)} /></p>}
    {s.t === 'n' && <button class="ghost" onClick={() => play(s)}><Icon n="sound" /> Play</button>}
    {d.pos?.length > 0 && <p class="dim">{d.pos.join(', ')}</p>}
    {parts.length > 0 && <section class="block"><h3>Made of</h3><div class="tiles">{parts.map((x) => <Tile s={x} on={lesson ? undefined : () => go('item', { id: x.id })} />)}</div></section>}
    <Stories s={s} d={d} edit />
    {d.cx?.length > 0 && <section class="block"><h3>In sentences</h3>{d.cx.map(([ja, en]) => <Sentence s={s} ja={ja} en={en} />)}</section>}
    {sim.length > 0 && <section class="block"><h3>Easy to mix up with</h3><div class="tiles">{sim.map((x) => <Tile s={x} on={lesson ? undefined : () => go('item', { id: x.id })} />)}</div></section>}
    {!lesson && used.length > 0 && <section class="block"><h3>Used in</h3><div class="tiles">{used.slice(0, 40).map((x) => <Tile s={x} on={() => go('item', { id: x.id })} />)}</div></section>}
    {syn && <SynSheet s={s} close={() => setSyn(false)} />}
  </div>;
}
function Memory({ s }) {
  const c = db.card.get(s.id), a = db.asg.get(s.id), logs = db.logs.filter((l) => l.sid === s.id).slice(-12);
  if (!c) return <section class="block"><h3>Your progress</h3><p>{a?.unl ? 'Waiting in your lessons.' : 'Not unlocked yet.'}</p>{St.usable(s) && <button class="ghost" onClick={() => go('learn', { ids: [s.id] })}>Learn it now</button>}</section>;
  const G = ['', 'Again', 'Hard', 'Good', 'Easy'];
  return <section class="block"><h3>Your progress</h3>
    <dl><dt>Chance you’d recall it now</dt><dd>{Math.round(srs.recall(c, now(), St.k()) * 100)}%</dd>
      <dt>Next review here</dt><dd>{c.sus ? 'paused' : c.burn && !db.set.burned ? 'none, it’s burned' : when(c.due)}</dd>
      {!db.demo && <><dt>On WaniKani</dt><dd>{St.WK_NAMES[a?.st || 0]}</dd></>}
      <dt>Times forgotten here</dt><dd>{c.laps || 0}</dd></dl>
    {logs.length > 0 && <p class="hist">{logs.map((l) => <span class={'g' + l.g} title={new Date(l.t).toLocaleDateString()}>{G[l.g]}</span>)}</p>}
    <div class="row wrap"><button class="ghost" onClick={() => { St.reviewToday(s.id); toast('Added to today’s reviews'); }} disabled={dayIdx(c.due) <= dayIdx(now()) || c.sus}>Review it today</button>
      <button class="ghost" onClick={() => { St.setPaused(s.id, !c.sus); toast(c.sus ? 'Reviews are back on' : 'This item won’t come up here anymore'); }}>{c.sus ? 'Bring it back' : 'Stop reviewing it'}</button></div>
  </section>;
}
