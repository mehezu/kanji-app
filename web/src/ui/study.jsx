import { useEffect, useRef, useState, useMemo } from 'preact/hooks';
import { P } from '../platform.js';
import { db, meta, setMeta, detail } from '../db.js';
import * as St from '../study.js';
import * as Sy from '../sync.js';
import { check, kanaInput } from '../text.js';
import { fmtIv, plural } from '../util.js';
import { Glyph, Rich, Sentence, Icon, IconBtn, Sheet, Line, Tile, Bar, go, swap, back, bump, toast, play, stopSound, warm, nav, TYPES } from './core.jsx';

export const undoStack = [];
export const heldOps = () => new Set(undoStack.flatMap((u) => u.ops));
export function startReviews() {
  const ids = St.plan().reviews.map((x) => x.c.id);
  if (!ids.length) return;
  go('study', { sess: St.newSession('rev', ids) });
}
export const startPractice = (ids, opt) => go('study', { sess: St.newSession('prac', ids, { shuffle: true, ...opt }) });

const save = (s) => { if (s.kind === 'rev') setMeta('sess', s.q.length ? s : null); };

export function Study({ sess: s0, resume }) {
  const [sess, setSess] = useState(() => { const s = resume ? meta('sess') : s0; if (s.kind === 'rev') { s.q = s.q.filter((x) => db.subj.has(x.id) && db.card.has(x.id)); save(s); } return s; });
  const [open, setOpen] = useState(false), [res, setRes] = useState(null), [ask, setAsk] = useState(false), [menu, setMenu] = useState(false);
  const cur = sess.q[0], s = cur && db.subj.get(cur.id);
  useEffect(() => { undoStack.length = 0; warm(sess.q.slice(0, 12).map((x) => x.id)); return () => { undoStack.length = 0; stopSound(); }; }, []);
  useEffect(() => { if (s && sess.front === 'audio') play(s); }, [sess.n]);
  const leave = () => { undoStack.length = 0; back(); if (sess.kind !== 'prac') Sy.sync(); };
  useEffect(() => { nav.guard = () => { if (menu) setMenu(false); else if (ask) setAsk(false); else if (cur && sess.kind === 'les') setMenu(true); else leave(); return true; }; return () => { nav.guard = null; }; });

  const reveal = (r) => { setRes(r || null); setOpen(true); if (db.set.audio && (s.t === 'v' || s.t === 'n') && cur.p !== 'm' && sess.front !== 'audio') play(s, true); if (s.t === 'n' && db.set.audio) play(s, true); };
  const grade = (g, miss) => {
    if (g === 1 && cur.p === 'b' && !miss && sess.kind !== 'prac') return setAsk(true);
    let u;
    try { u = St.answer(sess, g, miss); } catch (e) { return toast(e.message); }
    undoStack.push(u); if (undoStack.length > 10) undoStack.shift();
    const n = { ...sess }; save(n); setSess(n); setOpen(false); setRes(null); setAsk(false); stopSound();
    if (sess.n % 10 === 0 && sess.kind !== 'prac') Sy.flush(heldOps()).catch(() => {});
    document.querySelector('.back')?.scrollTo(0, 0);
  };
  const last = undoStack[undoStack.length - 1], can = St.canUndo(last);
  const undo = () => { if (!can) return; undoStack.pop(); const n = St.undoAnswer(last); save(n); setSess(n); setOpen(false); setRes(null); setAsk(false); };
  const pv = useMemo(() => (open && s && sess.kind !== 'prac' ? St.preview(sess, s.id) : null), [open, sess.n]);

  useEffect(() => {
    const f = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || nav.sheet || !cur) return;
      if (!open && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); reveal(); }
      else if (open && '1234'.includes(e.key)) grade(+e.key);
      else if (e.key === 'z') undo();
    };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });

  if (!cur) return <Done sess={sess} undo={can ? undo : null} leave={leave} />;
  const typing = sess.type, front = sess.front;
  const q = front === 'en' ? 'Say it in Japanese' : front === 'audio' ? 'What did you hear?' : front === 'sentence' ? 'What does the marked word mean, and how is it read?' : cur.p === 'b' ? 'Reading and meaning' : cur.p === 'r' ? 'Reading' : 'Meaning';
  return <main class={'study t-' + s.t}>
    <div class="field">
      <header class="bar"><IconBtn n="close" label="Stop" onClick={() => (sess.kind === 'les' || (sess.kind === 'rev' && sess.done) ? setMenu(true) : leave())} />
        <div class="meter" role="progressbar" aria-valuenow={sess.done} aria-valuemax={sess.total}><i style={{ width: (sess.done / sess.total) * 100 + '%' }} /></div>
        <span class="count">{sess.total - sess.done}</span><IconBtn n="undo" label="Undo last answer" onClick={undo} disabled={!can} /></header>
      <div class="face" onClick={() => !open && !typing && reveal()}>
        {front === 'std' || open ? <Glyph s={s} n={sess.n} cls="huge" />
          : front === 'en' ? <span class="glyph word huge">{s.m.slice(0, 3).join(', ')}</span>
          : front === 'audio' ? <button class="hear" onClick={(e) => { e.stopPropagation(); play(s); }} aria-label="Play again"><Icon n="sound" s={64} /></button>
          : <Marked s={s} />}
      </div>
      <p class="q">{cur.again ? 'Again: ' : ''}{TYPES[s.t]}. {q}</p>
    </div>
    {!open ? (typing ? <Typing key={sess.n} s={s} part={cur.p} done={reveal} /> : <button class="reveal" onClick={() => reveal()}>Show answer</button>)
      : <>
        <Back key={sess.n} s={s} part={front === 'std' ? cur.p : 'b'} res={res} />
        {ask ? <div class="grades miss"><p>What did you miss?</p><button onClick={() => grade(1, 'r')}>Reading</button><button onClick={() => grade(1, 'm')}>Meaning</button><button onClick={() => grade(1, 'b')}>Both</button></div>
          : sess.kind === 'prac' ? <div class="grades two"><button class="g1" onClick={() => grade(1)}>Missed it</button><button class="g3" onClick={() => grade(3)}>Got it</button></div>
          : <div class="grades">{[[1, 'Again'], [2, 'Hard'], [3, 'Good'], [4, 'Easy']].map(([g, t]) => <button class={`g${g} ${res && (res.ok ? 3 : 1) === g ? 'hint' : ''}`} onClick={() => grade(g)}><b>{t}</b><small>{g === 1 ? 'soon' : fmtIv(pv[g])}</small></button>)}</div>}
      </>}
    {menu && <Sheet title="Stop here?" onClose={() => setMenu(false)}>
      {sess.kind === 'les' ? <p>Items you’ve finished are kept. The rest stay in your lessons.</p> : <p>Everything you’ve answered is saved.</p>}
      {sess.kind === 'rev' && sess.missed.some((id) => sess.q.some((x) => x.id === id)) && <button onClick={() => { St.wrapUp(sess); save(sess); undoStack.length = 0; setSess({ ...sess }); setMenu(false); }}>Finish the ones I missed, then stop</button>}
      <button onClick={leave}>Stop now</button></Sheet>}
  </main>;
}
function Marked({ s }) { const c = useMemo(() => { const x = detail(s.id).cx || []; return x[Math.floor(Math.random() * x.length)]; }, [s.id]); return c ? <div class="marked"><Sentence s={s} ja={c[0]} en={c[1]} /></div> : <Glyph s={s} cls="huge" />; }

function Typing({ s, part, done }) {
  const [v, set] = useState(''), [msg, setMsg] = useState(''), ref = useRef();
  useEffect(() => ref.current?.focus(), []);
  const submit = (e) => { e.preventDefault(); const r = check(s, part, v); if (r.again) { setMsg(r.again); P.buzz(); return; } ref.current.blur(); done(r); };
  return <form class="typing" onSubmit={submit}>
    <input ref={ref} value={v} lang={part === 'r' ? 'ja' : 'en'} aria-label={part === 'r' ? 'Reading' : 'Meaning'} placeholder={part === 'r' ? 'よみ' : 'Meaning'} autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck={false} enterkeyhint="done"
      onInput={(e) => { const x = part === 'r' ? kanaInput(e.target.value) : e.target.value; e.target.value = x; set(x); setMsg(''); }} />
    {msg && <p class="msg">{msg}</p>}
    <div class="row"><button type="button" class="ghost" onClick={() => done(null)}>Show answer</button><button>Check</button></div></form>;
}

/** The answer side of a card. */
function Back({ s, part, res }) {
  const d = detail(s.id), [story, setStory] = useState(false), [sheet, setSheet] = useState(null), m = St.material(s.id);
  const cx = d.cx?.length ? d.cx[(St.today().d + s.id) % d.cx.length] : null;
  const R = s.r.length && s.t !== 'n' ? <p class="reading" lang="ja">{s.r.join('、')}{(s.t === 'v') && <IconBtn n="sound" label="Play" onClick={() => play(s)} />}</p> : s.t === 'n' ? <p class="reading"><IconBtn n="sound" label="Play" onClick={() => play(s)} /></p> : null;
  const M = <p class="meaning">{s.m.join(', ')}{m.syn.length > 0 && <span class="dim">, {m.syn.join(', ')}</span>}</p>;
  return <div class="back">
    {res && <p class={'verdict ' + (res.ok ? 'yes' : 'no')}>{res.ok ? (res.typo ? `Close enough: you typed “${res.v}”` : 'Correct') : `You typed “${res.v}”`}</p>}
    {part === 'm' ? <>{M}{R && <details><summary>Reading</summary>{R}</details>}</> : part === 'r' ? <>{R}<details><summary>Meaning</summary>{M}</details></> : <>{R}{M}</>}
    <div class="tools"><button class="link" aria-expanded={story} onClick={() => setStory(!story)}>Story</button><button class="link" onClick={() => setSheet('syn')}>Add synonym</button>{St.isKV(s) && <button class="link" onClick={() => setSheet('mix')}>Mixed it up</button>}<button class="link" onClick={() => setSheet('item')}>Details</button></div>
    {story && <Stories s={s} d={d} part={part} />}
    {cx && <Sentence s={s} ja={cx[0]} en={cx[1]} />}
    {sheet === 'syn' && <SynSheet s={s} close={() => { setSheet(null); }} />}
    {sheet === 'mix' && <MixSheet s={s} close={() => setSheet(null)} />}
    {sheet === 'item' && <Sheet title={TYPES[s.t]} onClose={() => setSheet(null)}><ItemBody s={s} /></Sheet>}
  </div>;
}

export function Stories({ s, d, part = 'b', edit }) {
  const m = St.material(s.id), [ed, setEd] = useState(null);
  const One = ({ k, title, wk, hint }) => { const mine = m[k]; if (!wk && !mine && !edit && k === 'rn') return null;
    return <section class="story"><div class="row"><h3>{title}</h3><span class="grow" /><button class="link" onClick={() => setEd({ k, title, wk })}><Icon n="edit" s={16} /> {mine ? 'Edit yours' : 'Write your own'}</button></div>
      {mine ? <><p class="rich mine">{mine}</p>{wk && <details><summary>Original story</summary><Rich t={wk} />{hint && <Rich t={hint} />}</details>}</> : <>{wk ? <Rich t={wk} /> : <p class="dim">No story yet.</p>}{hint && <Rich t={hint} />}</>}</section>; };
  return <>{part !== 'r' && One({ k: 'mn', title: 'Meaning story', wk: d.mm, hint: d.mh })}{part !== 'm' && St.isKV(s) && One({ k: 'rn', title: 'Reading story', wk: d.rm, hint: d.rh })}
    {ed && <EditStory s={s} {...ed} close={() => setEd(null)} />}</>;
}
function EditStory({ s, k, title, wk, close }) {
  const m = St.material(s.id), [v, set] = useState(m[k] || '');
  return <Sheet title={title} onClose={close}><textarea rows={7} value={v} onInput={(e) => set(e.target.value)} placeholder="Your own story. It shows first, in place of the original." aria-label={title} />
    <div class="row wrap">{!v && wk && <button class="ghost" onClick={() => set(plainText(wk))}>Start from the original</button>}<span class="grow" />{m[k] && <button class="ghost" onClick={() => { St.saveMaterial(s.id, { [k]: '' }); close(); bump(); }}>Remove mine</button>}<button onClick={() => { St.saveMaterial(s.id, { [k]: v.trim() }); close(); toast('Story saved'); }}>Save story</button></div></Sheet>;
}
import { plain as plainText } from '../text.js';
export function SynSheet({ s, close }) {
  const [v, set] = useState(''), m = St.material(s.id);
  const add = (e) => { e.preventDefault(); const x = v.trim(); if (!x) return; if (x.length > 60) return toast('Keep it under 60 characters'); if (!St.meaningsOf(s).some((y) => y.toLowerCase() === x.toLowerCase())) St.saveMaterial(s.id, { syn: [...m.syn, x] }); set(''); bump(); };
  return <Sheet title="Your synonyms" onClose={close}><p class="dim">Counts as correct for {s.c || s.m[0]}, next to {s.m.join(', ')}.</p>
    <div class="chips">{m.syn.map((x) => <button class="pill" onClick={() => { St.saveMaterial(s.id, { syn: m.syn.filter((y) => y !== x) }); bump(); }} aria-label={'Remove ' + x}>{x} <Icon n="close" s={14} /></button>)}</div>
    <form class="row" onSubmit={add}><input value={v} onInput={(e) => set(e.target.value)} placeholder="New synonym" aria-label="New synonym" /><button>Add</button></form></Sheet>;
}
function MixSheet({ s, close }) {
  const l = useMemo(() => St.lookalikes(s), [s.id]);
  return <Sheet title="What did you mix it up with?" onClose={close}>{l.length ? l.map((x) => <Line s={x.s} note={x.why} on={() => { St.addMixup(s.id, x.s.id); close(); toast('Added to Mix-ups in Practice'); }} />) : <p>No similar items among the ones you’ve studied.</p>}</Sheet>;
}

import { ItemBody } from './item.jsx';

function Done({ sess, undo, leave }) {
  useEffect(() => { nav.guard = () => { leave(); return true; }; });
  const miss = sess.missed.map((i) => db.subj.get(i)), p = sess.kind === 'prac' ? null : St.plan();
  return <main class="page"><header class="bar"><IconBtn n="close" label="Close" onClick={leave} /><h1>{sess.kind === 'les' ? 'Lessons done' : sess.kind === 'prac' ? 'Practice done' : 'Reviews done'}</h1><span class="grow" />{undo && <IconBtn n="undo" label="Undo last answer" onClick={undo} />}</header>
    <p class="big">{sess.right} of {sess.done} right the first time</p>
    {sess.kind === 'les' && <p>They come back tomorrow for a first check.</p>}
    {p && sess.kind === 'rev' && p.backlog > 0 && <p class="dim">{p.backlog} more are waiting behind your daily limit. They’ll keep.</p>}
    {miss.length > 0 && <section class="block"><h2>Missed</h2>{miss.map((s) => <Line s={s} />)}</section>}
    <div class="stack">
      {miss.length > 0 && <button class="ghost" onClick={() => { undoStack.length = 0; swap('study', { sess: St.newSession('prac', miss.map((s) => s.id), { shuffle: true }) }); if (sess.kind !== 'prac') Sy.sync(); }}>Go over the ones I missed</button>}
      {sess.kind === 'les' && p.lessonsToday.length > 0 && <button class="ghost" onClick={() => { undoStack.length = 0; swap('learn', { ids: p.lessonsToday.slice(0, db.set.batch).map((s) => s.id) }); Sy.sync(); }}>Next {Math.min(db.set.batch, p.lessonsToday.length)} lessons</button>}
      <button onClick={leave}>Done</button></div></main>;
}

// ---- Lessons
export function Lessons() {
  const p = St.plan(), [sel, setSel] = useState(new Set()), n = db.set.batch;
  const over = !p.lessonsToday.length, next = p.lessonsToday.slice(0, n).map((s) => s.id), ids = sel.size ? [...sel] : next;
  const groups = {}; p.lessons.forEach((s) => (groups[s.l] = groups[s.l] || []).push(s));
  const flip = (id) => { const x = new Set(sel); x.has(id) ? x.delete(id) : x.add(id); setSel(x); };
  return <main class="page haslow"><Bar title="Lessons" />
    <p class="dim">{p.lessons.length} unlocked. {over ? (p.held ? 'New lessons are paused while reviews are piling up. Pick some below if you want them anyway.' : 'You’ve reached today’s limit. Pick some below to do more anyway.') : 'Start the next few, or tap the ones you want.'}</p>
    {Object.entries(groups).map(([l, ss]) => <section class="block"><h2>Level {l}</h2><div class="tiles">{ss.map((s) => <Tile s={s} on={() => flip(s.id)} pressed={sel.has(s.id)} />)}</div></section>)}
    <div class="low"><button disabled={!ids.length} onClick={() => swap('learn', { ids })}>{ids.length ? `Start ${plural(ids.length, 'lesson')}` : 'Pick lessons to start'}</button></div></main>;
}
export function Learn({ ids: all }) {
  const [ids, setIds] = useState(all), [i, setI] = useState(0), s = db.subj.get(ids[i]);
  useEffect(() => { scrollTo(0, 0); if (s && db.set.audio && (s.t === 'v' || s.t === 'n')) play(s, true); return stopSound; }, [i, ids.length]);
  useEffect(() => { warm(all); }, []);
  if (!s) { return <main class="page"><Bar title="Lessons" /><p class="big">Nothing left in this batch.</p><button onClick={back}>Done</button></main>; }
  const lastOne = i === ids.length - 1;
  return <main class={'page learn haslow t-' + s.t}><Bar title={`${i + 1} of ${ids.length}`} right={<button class="link" onClick={() => { St.alreadyKnow(s); const n = ids.filter((x) => x !== s.id); setIds(n); setI(Math.min(i, n.length - 1)); toast(`${s.c || s.m[0]} comes back in about 3 months`); }}>I know this already</button>} />
    <div class="field solo"><Glyph s={s} cls="huge" /></div><ItemBody s={s} lesson />
    <div class="low"><button class="ghost" disabled={!i} onClick={() => setI(i - 1)}>Previous</button><button onClick={() => (lastOne ? swap('study', { sess: St.newSession('les', ids, { shuffle: true }) }) : setI(i + 1))}>{lastOne ? 'Start the quiz' : 'Next'}</button></div></main>;
}
