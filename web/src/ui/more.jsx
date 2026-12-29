import { useMemo, useState, useEffect } from 'preact/hooks';
import { P, now } from '../platform.js';
import { db, meta, setMeta, saveSettings } from '../db.js';
import * as St from '../study.js';
import * as Sy from '../sync.js';
import { romajiQuery } from '../text.js';
import { shuffle, plural, fmtIv } from '../util.js';
import { Glyph, Icon, IconBtn, Seg, Tile, Line, Bar, go, back, bump, toast, Sheet } from './core.jsx';
import { startPractice } from './study.jsx';
import { update, makeBackup, startDemo, leaveDemo, signOut, report, setReminder } from '../boot.js';

// ---- Browse
export function Browse() {
  const [q, set] = useState(meta('q') || ''), found = useMemo(() => search(q), [q]);
  const lv = [...St.byLevel().keys()].sort((a, b) => a - b), L = St.userLevel();
  return <main class="page"><h1>Browse</h1>
    <input type="search" value={q} onInput={(e) => set(e.target.value)} placeholder="Kanji, kana, romaji or English" aria-label="Search" autocapitalize="off" autocomplete="off" />
    {q.trim() ? (found.length ? <section class="block">{found.map((s) => <Line s={s} note={'Level ' + s.l} />)}</section> : <p class="dim">Nothing matches “{q}”.</p>)
      : <div class="levels">{lv.map((l) => <button aria-current={l === L} class={l > St.maxLevel() ? 'off' : ''} onClick={() => go('list', { l })}>{l}</button>)}</div>}</main>;
}
function search(q) {
  q = q.trim().toLowerCase(); if (!q) return [];
  const k = romajiQuery(q), out = [];
  for (const s of db.subj.values()) {
    if (s.hid) continue;
    const ms = St.meaningsOf(s).map((m) => m.toLowerCase());
    let n = 0;
    if (s.c === q) n = 100; else if (ms.includes(q)) n = 90; else if (s.r.includes(k)) n = 85; else if (s.c?.includes(q)) n = 60 - s.c.length;
    else if (ms.some((m) => m.startsWith(q))) n = 40; else if (ms.some((m) => (' ' + m).includes(' ' + q))) n = 30; else if (k.length > 1 && s.r.some((r) => r.startsWith(k))) n = 20;
    if (n) out.push([n - s.l / 100, s]);
  }
  return out.sort((a, b) => b[0] - a[0]).slice(0, 80).map((x) => x[1]);
}
export function List({ l, t }) {
  const all = (St.byLevel().get(l) || []).filter((s) => !t || s.t === t || (t === 'v' && s.t === 'n')).sort((a, b) => a.p - b.p), learned = all.filter((s) => db.card.has(s.id));
  const G = [['r', 'Radicals'], ['k', 'Kanji'], ['v', 'Words']];
  const state = (s) => { const c = db.card.get(s.id); return c ? St.STRENGTH[St.strength(c)] : db.asg.get(s.id)?.unl ? 'Lesson' : 'Locked'; };
  return <main class="page"><Bar title={`Level ${l}`} right={learned.length > 0 && <button class="link" onClick={() => startPractice(St.pickPractice(learned.map((s) => s.id), 30))}>Practice these</button>} />
    {G.map(([k, name]) => { const ss = all.filter((s) => s.t === k || (k === 'v' && s.t === 'n')); return ss.length ? <section class="block"><h2>{name}</h2><div class="tiles">{ss.map((s) => <Tile s={s} on={() => go('item', { id: s.id })} sub={<>{s.m[0]}<i class={'st q' + (db.card.has(s.id) ? St.strength(db.card.get(s.id)) : 0)} title={state(s)} /></>} />)}</div></section> : null; })}</main>;
}

// ---- Practice
export function Practice() {
  const p = St.practiceSets(), run = (ids, opt) => startPractice(St.pickPractice(ids), opt);
  const Row = ({ n, title, text, on }) => <button class="set" disabled={!n} onClick={on}><b>{title}</b><span>{text}</span><em>{n}</em></button>;
  return <main class="page"><h1>Practice</h1><p class="dim">Extra rounds of 20. They never change your review dates.</p>
    <Row n={p.recent.length} title="Recent misses" text="Anything you got wrong in the last three days" on={() => run(p.recent)} />
    <Row n={p.trouble.length} title="Trouble items" text="The ones that keep slipping" on={() => run(p.trouble)} />
    <Row n={p.pairs.length} title="Mix-ups" text="Two at a time, side by side. Add pairs with “Mixed it up” on a review" on={() => go('mix')} />
    <Row n={p.sentence.length} title="In a sentence" text="Read the word where it’s actually used" on={() => run(p.sentence, { front: 'sentence' })} />
    <Row n={p.listen.length} title="Listening" text="Hear the word, then say what it means" on={() => run(p.listen, { front: 'audio' })} />
    <Row n={p.recallJ.length} title="English to Japanese" text="See the meaning, recall the word or kanji" on={() => run(p.recallJ, { front: 'en' })} /></main>;
}
export function Mix() {
  const [round, setRound] = useState(() => mk()), [pick, setPick] = useState(null), [score, setScore] = useState([0, 0]);
  function mk() { return shuffle(St.mixPairs()).slice(0, 20).map((p) => { const two = shuffle([...p]), t = p[Math.floor(Math.random() * 2)], s = db.subj.get(t), byR = St.isKV(s) && Math.random() < 0.5 && db.subj.get(p[0]).r[0] !== db.subj.get(p[1]).r[0]; return { two, t, ask: byR ? s.r[0] : s.m[0], ja: byR }; }); }
  const r = round[0];
  if (!r) return <main class="page"><Bar title="Mix-ups" /><p class="big">{score[1] ? `${score[0]} of ${score[1]} right` : 'No pairs yet'}</p>{score[1] > 0 && <button class="ghost" onClick={() => { setScore([0, 0]); setRound(mk()); }}>Go again</button>}<button onClick={back}>Done</button></main>;
  return <main class="page haslow"><Bar title="Which one?" /><p class="big center" lang={r.ja ? 'ja' : 'en'}>{r.ask}</p>
    <div class="versus">{r.two.map((id) => { const s = db.subj.get(id); return <button class={`t-${s.t} ${pick ? (id === r.t ? 'yes' : id === pick ? 'no' : '') : ''}`} onClick={() => { if (!pick) { setPick(id); setScore([score[0] + (id === r.t), score[1] + 1]); } else go('item', { id }); }}><Glyph s={s} />{pick && <><span lang="ja">{s.r[0]}</span><small>{s.m[0]}</small></>}</button>; })}</div>
    {pick && <p class="dim center">{pick === r.t ? 'Right.' : 'Not this time.'} Tap either one to see its parts and story.</p>}
    <div class="low">{pick && <button class="ghost" onClick={() => { St.dropMixup(...r.two); toast('Pair removed'); setPick(null); setRound(round.slice(1)); }}>I’ve got this pair</button>}<button disabled={!pick} onClick={() => { setPick(null); setRound(round.slice(1)); }}>Next</button></div></main>;
}

// ---- Stats
export function Stats() {
  const r = St.recallStats(), pd = St.perDay(), max = Math.max(1, ...pd.map((x) => x.rev)), f = St.forecast(14), fm = Math.max(1, ...f), k = St.k();
  const st = [0, 0, 0, 0, 0], tr = []; for (const c of db.card.values()) { const s = db.subj.get(c.id); if (!St.usable(s)) continue; st[St.strength(c)]++; if (St.isTrouble(c)) tr.push([c.laps * 2 + c.d / 3, s]); }
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : 'no data yet'), total = st[1] + st[2] + st[3] + st[4];
  return <main class="page"><h1>Stats</h1>
    <section class="block"><h2>Remembering</h2>{r.n < 20 ? <p>Do a few days of reviews and this will compare how much you really remember with your {Math.round(db.set.target * 100)}% target.</p> : <>
      <p class="big">{pct(r.ok, r.n)} <span class="dim">of {plural(r.n, 'review')} in 30 days</span></p><p>Your target is {Math.round(db.set.target * 100)}%.{db.set.tune && k !== 1 ? ` Your gaps are ${Math.abs(Math.round((k - 1) * 100))}% ${k < 1 ? 'shorter' : 'longer'} than average to match how you forget.` : ''}</p>
      <dl><dt>Radicals</dt><dd>{pct(...r.kinds.r)}</dd><dt>Kanji</dt><dd>{pct(...r.kinds.k)}</dd><dt>Words</dt><dd>{pct(...r.kinds.v)}</dd></dl></>}</section>
    <section class="block"><h2>How well you know them</h2><div class="mem">{[4, 3, 2, 1].map((i) => <div><i class={'st q' + i} /><span>{St.STRENGTH[i]}</span><span class="fill"><i style={{ width: (st[i] / Math.max(1, total)) * 100 + '%' }} /></span><b>{st[i]}</b></div>)}</div><p class="dim">Fresh lasts days, Growing up to three weeks, Solid up to three months, Deep longer.</p></section>
    <section class="block"><h2>Next two weeks</h2><div class="cols thin">{f.map((n, i) => <div class={i ? '' : 'now'}><span>{n || ''}</span><i style={{ height: 3 + (n / fm) * 64 + 'px' }} /></div>)}</div></section>
    <section class="block"><h2>Last three weeks</h2><div class="cols thin">{pd.map((x, i) => <div class={i === 20 ? 'now' : ''} title={`${x.rev} reviews, ${x.les} lessons`}><i style={{ height: 3 + (x.rev / max) * 64 + 'px' }} /></div>)}</div><p class="dim">{pd.reduce((a, x) => a + x.rev, 0)} reviews and {pd.reduce((a, x) => a + x.les, 0)} lessons.</p></section>
    {tr.length > 0 && <section class="block"><h2>Hardest for you</h2>{tr.sort((a, b) => b[0] - a[0]).slice(0, 10).map(([, s]) => <Line s={s} />)}</section>}</main>;
}

// ---- Settings
const Num = ({ v, on, min, max, step = 1, label, unit = '' }) => <span class="num"><button aria-label={`Less: ${label}`} onClick={() => on(Math.max(min, v - step))} disabled={v <= min}>−</button><b>{v}{unit}</b><button aria-label={`More: ${label}`} onClick={() => on(Math.min(max, v + step))} disabled={v >= max}>+</button></span>;
const Sw = ({ v, on, label }) => <button class="sw" role="switch" aria-checked={!!v} aria-label={label} onClick={() => on(!v)}><i /></button>;
const Opt = ({ t, d, children, col }) => <div class={'opt' + (col ? ' col' : '')}><div><b>{t}</b>{d && <p class="dim">{d}</p>}</div>{children}</div>;
export function Settings() {
  const s = db.set, u = (p) => { saveSettings(p); bump(); }, i = P.info(), user = meta('user'), notes = meta('notes') || [], [out, setOut] = useState(false);
  return <main class="page settings"><Bar title="Settings" />
    <section class="block"><h2>Each day</h2>
      <Opt t="New lessons per day"><Num label="lessons per day" v={s.newPerDay} min={0} max={100} on={(newPerDay) => u({ newPerDay })} /></Opt>
      <Opt t="Reviews per day" d="Level-up items come first, then what you’re about to lose."><Num label="reviews per day" v={s.revPerDay} min={10} max={500} step={10} on={(revPerDay) => u({ revPerDay })} /></Opt>
      <Opt t="Lessons at a time"><Num label="lessons at a time" v={s.batch} min={1} max={20} on={(batch) => u({ batch })} /></Opt>
      <Opt t="Pause lessons when reviews pile up" d="Holds new items while more than half a day’s reviews are waiting behind your limit."><Sw label="Pause lessons" v={s.holdNew} on={(holdNew) => u({ holdNew })} /></Opt>
      <Opt t="Daily reminder">{s.remind && <input type="time" value={s.remindAt} aria-label="Reminder time" onChange={(e) => { u({ remindAt: e.target.value || '08:00' }); setReminder(); }} />}<Sw label="Daily reminder" v={s.remind} on={(remind) => { u({ remind }); setReminder(); }} /></Opt></section>
    <section class="block"><h2>Answering</h2>
      <Opt col t="How you answer"><Seg label="How you answer" v={s.mode} opts={[['flip', 'Flip and judge'], ['type', 'Type, then judge']]} on={(mode) => u({ mode })} /></Opt>
      {s.mode === 'flip' && <Opt t="Ask reading and meaning separately" d="Two cards for each kanji and word, like WaniKani does. Doubles the taps."><Sw label="Ask separately" v={s.split} on={(split) => u({ split })} /></Opt>}
      <Opt t="Play words aloud" d="When the answer shows"><Sw label="Play words aloud" v={s.audio} on={(audio) => u({ audio })} /></Opt>
      <Opt col t="Voice"><Seg label="Voice" v={s.voice} opts={[['any', 'Either'], ['f', 'Female'], ['m', 'Male']]} on={(voice) => u({ voice })} /></Opt></section>
    <section class="block"><h2>Review timing</h2>
      <Opt t="Target memory" d="How much you want to remember when a review comes up. Higher means more reviews."><Num label="target" v={Math.round(s.target * 100)} unit="%" min={80} max={97} on={(n) => u({ target: n / 100 })} /></Opt>
      <Opt t="Adjust to how I forget" d={St.k() === 1 ? 'Starts changing your gaps after about 100 reviews.' : `Your gaps are ${Math.abs(Math.round((St.k() - 1) * 100))}% ${St.k() < 1 ? 'shorter' : 'longer'} than average.`}><Sw label="Adjust to me" v={s.tune} on={(tune) => u({ tune })} /></Opt>
      <Opt t="Longest gap"><Num label="longest gap" v={Math.round(s.maxGap / 30.4)} unit=" mo" min={3} max={36} step={3} on={(m) => u({ maxGap: Math.round(m * 30.4) })} /></Opt>
      {!db.demo && <Opt t="Keep burned items burned" d="Turn off to bring back a burned item about a year later."><Sw label="Keep burned items burned" v={!s.burned} on={(x) => u({ burned: !x })} /></Opt>}</section>
    <section class="block"><h2>Lessons</h2>
      <Opt col t="Order"><Seg label="Order" v={s.order} opts={[['level', 'By level'], ['fast', 'Kanji first'], ['mix', 'Mixed']]} on={(order) => u({ order })} /></Opt>
      {!db.demo && <><Opt col t="Extra reviews to keep WaniKani moving" d="WaniKani wants more early repeats than this app does. These are added when WaniKani is ready for them."><Seg label="Extra reviews" v={s.wkPace} opts={[['level', 'Level-up items'], ['all', 'Everything'], ['off', 'None']]} on={(wkPace) => u({ wkPace })} /></Opt>
        <Opt t="Learn ahead of WaniKani" d="Unlocks new items as soon as you know their parts here. WaniKani catches up later."><Sw label="Learn ahead" v={s.ahead} on={(ahead) => u({ ahead })} /></Opt></>}</section>
    <section class="block"><h2>Look</h2>
      <Opt col t="Theme"><Seg label="Theme" v={s.theme} opts={[['auto', 'Match phone'], ['dark', 'Dark'], ['light', 'Light']]} on={(theme) => u({ theme })} /></Opt>
      <Opt col t="Kanji font" d="Changing it up helps you recognise a kanji anywhere, not only in one font."><Seg label="Kanji font" v={s.font} opts={[['textbook', 'Textbook'], ['gothic', 'Screen'], ['mincho', 'Print'], ['mix', 'Change it up']]} on={(font) => u({ font })} /></Opt>
      <p class={'sample f-' + (s.font === 'mix' ? 'brush' : s.font)} lang="ja">木を見て森を見ず</p></section>
    <section class="block"><h2>Account and backup</h2>
      {db.demo ? <><p>You’re in the demo.</p>{P.preview ? <p class="dim">Connecting WaniKani only works in the phone app.</p> : <button onClick={leaveDemo}>Connect WaniKani</button>}</> : <><p>{user?.name}, WaniKani level {user?.level}. Content up to level {user?.max}.</p>
        {notes.length > 0 && <details><summary>Sync notes ({notes.length})</summary>{[...notes].reverse().map((n) => <p class="dim">{new Date(n.t).toLocaleString()}: {n.m}</p>)}</details>}
        <div class="row wrap"><button class="ghost" onClick={() => go('token')}>Change token</button><button class="ghost" onClick={() => { makeBackup(); }}>Save a backup</button><button class="ghost" onClick={() => P.pickFile()}>Restore a backup</button></div>
        <button class="link danger" onClick={() => setOut(true)}>Disconnect and erase this phone’s copy</button></>}</section>
    <section class="block"><h2>About</h2><p>Kigumi {i.web} (app {i.shell}). An unofficial study app for one person, not connected with WaniKani or Tofugu.</p>
      <p class="dim">{update.msg || 'Checks for updates when it opens.'}</p>
      <div class="row wrap"><button class="ghost" onClick={() => { update.msg = 'Checking…'; bump(); P.checkUpdate(true); }}>Check for updates</button><button class="ghost" onClick={() => { P.copy(report()); toast('Copied. Paste it to Claude with what went wrong'); }}>Copy a problem report</button></div></section>
    {out && <Sheet title="Erase this phone’s copy?" onClose={() => setOut(false)}><p>This removes your review dates, history and token from the phone. Your WaniKani account isn’t touched.{db.op.size ? ` ${plural(db.op.size, 'change')} haven’t reached WaniKani yet and would be lost.` : ''} Save a backup first if you might come back.</p><button class="danger" onClick={signOut}>Erase and disconnect</button></Sheet>}
  </main>;
}

// ---- First run
export function Welcome() {
  const old = useMemo(() => { try { return JSON.parse(P.readAutoBackup() || 'null'); } catch { return null; } }, []);
  return <main class="page welcome"><div class="mark" aria-hidden="true"><i /><i /></div><h1>Kigumi</h1><p>Your WaniKani kanji and words, on a schedule that fits your memory.</p>
    {old && <div class="note"><span>A backup from {new Date(old.at).toLocaleDateString()} is on this phone.</span><button class="small" onClick={() => window.__kg.restore(JSON.stringify(old))}>Restore it</button></div>}
    <TokenForm />
    <button class="link" onClick={startDemo}>Try the demo first</button><button class="link" onClick={() => P.pickFile()}>Restore a backup</button></main>;
}
export const Token = () => <main class="page"><Bar title="WaniKani token" /><TokenForm done={back} /></main>;
function TokenForm({ done }) {
  const [v, set] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const go2 = async (e) => { e.preventDefault(); const t = v.trim();
    if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(t)) return setErr('That doesn’t look like a WaniKani token. It has five groups of letters and numbers joined by dashes.');
    const had = P.hasToken();
    setBusy(true); setErr(''); P.setToken(t);
    try { const u = await Sy.connect(); if (had && meta('who') && meta('who') !== u.username) { setErr(`This token belongs to ${u.username}, but this phone holds ${meta('who')}’s progress. Disconnect in Settings first.`); P.setToken(''); setBusy(false); return; } setMeta('who', u.username); Sy.status.auth = true; Sy.status.error = ''; bump(); done?.(); Sy.sync(); }
    catch (x) { if (!had) P.setToken(''); setErr(x.message + '.'); setBusy(false); } };
  return <form class="stack" onSubmit={go2}><label><b>WaniKani API token</b><input value={v} onInput={(e) => set(e.target.value)} autocomplete="off" autocapitalize="off" spellcheck={false} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" /></label>
    {err && <p class="msg" role="alert">{err}</p>}
    <button disabled={busy}>{busy ? 'Connecting…' : 'Connect'}</button>
    <details><summary>Where do I get one?</summary><ol><li>On wanikani.com, open Settings, then API Tokens.</li><li>Generate a new token.</li><li>Tick the boxes for starting assignments, creating reviews, and creating and updating study materials.</li><li>Copy it and paste it here.</li></ol><p class="dim">It’s stored encrypted on this phone and only ever sent to WaniKani.</p></details></form>;
}
export function Loading() {
  const st = Sy.status;
  return <main class="page welcome"><div class="mark" aria-hidden="true"><i /><i /></div><h1>Setting up</h1><p aria-live="polite">{st.error || st.step || 'Getting ready'}</p>{st.total ? <><div class="meter wide"><i style={{ width: (st.done / st.total) * 100 + '%' }} /></div><p class="dim">{st.done} of {st.total}</p></> : null}
    {st.error ? <><button onClick={() => Sy.sync()}>Try again</button><button class="link" onClick={signOut}>Use another token</button></> : <p class="dim">This happens once and takes a minute or two.</p>}</main>;
}
