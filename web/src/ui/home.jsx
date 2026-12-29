import { useState } from 'preact/hooks';
import { P, now } from '../platform.js';
import { db, meta } from '../db.js';
import * as St from '../study.js';
import * as Sy from '../sync.js';
import { plural, dayIdx, DAY } from '../util.js';
import { Icon, IconBtn, Seg, go, bump, toast, Sheet } from './core.jsx';
import { startReviews } from './study.jsx';
import { update } from '../boot.js';

const WD = (i) => (i ? new Date(now() + i * DAY).toLocaleDateString('en', { weekday: 'short' }) : 'Today');
const day = (t) => { const n = dayIdx(t) - dayIdx(now()); return n <= 0 ? 'today' : n === 1 ? 'tomorrow' : new Date(t).toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' }); };
const ago = (t) => { const m = Math.round((now() - t) / 6e4); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? plural(Math.round(m / 60), 'hour') + ' ago' : plural(Math.round(m / 1440), 'day') + ' ago'; };
const LBL = { wk: ['Passed', 'Apprentice 4', 'Apprentice 3', 'Apprentice 2', 'Apprentice 1', 'In lessons', 'Locked'], me: ['Deep', 'Solid', 'Growing', 'Fresh', 'In lessons', 'Locked'] };
const NAME = { r: 'radicals', k: 'kanji', v: 'words' };

export function Home() {
  const p = St.plan(), sess = meta('sess'), lvl = St.userLevel(), user = meta('user'), eta = St.levelUpEta();
  const [pend, setPend] = useState(false);
  const waiting = [...db.op.values()], sendable = waiting.filter((o) => o.type !== 'start' || db.asg.get(o.sid)?.unl).length;
  const st = Sy.status, stuck = db.demo ? '' : st.error;
  const left = p.reviews.length, resume = sess && sess.q.length && dayIdx(sess.at) === dayIdx(now());
  return <main class="page home">
    <header class="top">
      <div><h1>Level {lvl}</h1><p class="dim">{db.demo ? 'Demo: made-up items, nothing is synced' : eta ? `Level ${lvl + 1} as early as ${day(eta)}` : user?.name}</p></div>
      <span class="grow" />
      {!db.demo && <IconBtn n="sync" label="Sync now" cls={st.busy ? 'spin' : ''} onClick={() => Sy.sync()} />}
      <IconBtn n="gear" label="Settings" onClick={() => go('settings')} />
    </header>

    {update.state === 'web' && <div class="note"><span>An update is ready. {update.notes}</span><button class="small" onClick={() => P.applyWeb()}>Restart now</button></div>}
    {update.state === 'shell' && <div class="note"><span>A bigger update needs one tap to install. Your progress stays.</span><button class="small" onClick={() => { P.installShell(); toast('Downloading the update'); }}>Install</button></div>}
    {stuck && <div class="note bad"><span>{stuck}</span>{!st.auth && <button class="small" onClick={() => go('token')}>New token</button>}</div>}
    {user?.vac ? <div class="note"><span>WaniKani is in vacation mode, so it isn’t taking results. You can still study here.</span></div> : null}

    <section class="joined">
      <button class="act rev" onClick={() => (resume ? go('study', { resume: true }) : startReviews())} disabled={!left && !resume}>
        <b>{resume ? sess.total - sess.done : left}</b><span>{resume ? 'Continue reviews' : left ? 'Reviews' : p.doneRev ? 'Reviews done' : 'No reviews'}</span></button>
      <button class="act les" onClick={() => go('lessons')} disabled={!p.lessons.length}>
        <b>{p.lessonsToday.length}</b><span>Lessons</span></button>
    </section>
    <p class="dim under">{p.doneRev} of {db.set.revPerDay} reviews and {p.doneLes} of {db.set.newPerDay} lessons done today.
      {p.backlog > 0 && ` ${p.backlog} more reviews are waiting behind your daily limit.`}
      {p.held && ' New lessons are paused until that shrinks.'}</p>
    {p.backlog > 0 && !left && <button class="small" onClick={() => { St.addBonus(20, 0); startReviews(); }}>Do 20 more today</button>}

    <Levels />
    <Upcoming />
    {!db.demo && <footer class="dim foot">{st.busy ? <>{st.step}{st.total ? ` (${st.done} of ${st.total})` : ''}</> : <>Synced {meta('synced') ? ago(meta('synced')) : 'never'}{waiting.length ? <>. <button class="link" onClick={() => setPend(true)}>{plural(waiting.length, 'change')} not on WaniKani yet</button></> : ''}</>}</footer>}
    {pend && <Sheet title="Not on WaniKani yet" onClose={() => setPend(false)}>
      <p>{sendable ? `${plural(sendable, 'result')} will be sent at the next sync. They are saved on this phone.` : ''} {waiting.length - sendable ? `${plural(waiting.length - sendable, 'lesson')} you did early will be sent once WaniKani unlocks them.` : ''}</p>
      {sendable > 0 && <button onClick={() => { setPend(false); Sy.sync(); }}>Sync now</button>}</Sheet>}
  </main>;
}

function Levels() {
  const [view, set] = useState(db.demo ? 'me' : meta('barView') || 'wk'), bars = St.levelBars(view);
  return <section class="block">
    <div class="row"><h2>Level progress</h2><span class="grow" />{!db.demo && <Seg label="Show stages from" v={view} opts={[['wk', 'WaniKani'], ['me', 'Memory']]} on={set} />}</div>
    {bars.slice(0, 12).map((b) => <button class="lvl" key={b.l + b.t} onClick={() => go('list', { l: b.l, t: b.t })} aria-label={`Level ${b.l} ${NAME[b.t]}: ${b.b.map((n, i) => (n ? `${n} ${LBL[view][i]}` : '')).filter(Boolean).join(', ')}`}>
      <span class="name">Lvl {b.l} {NAME[b.t]}</span>
      <span class={`track ${view} t-${b.t}`}>
        {b.b.map((n, i) => (n ? <i class={'s' + i} style={{ flexGrow: n }}><em>{n}</em></i> : null))}
        {b.target ? <u style={{ left: (b.target / b.n) * 100 + '%' }} title={`${b.target} passed kanji to level up`} /> : null}
      </span></button>)}
    {!bars.length && <p class="dim">Everything up to this level is passed.</p>}
    <p class="legend dim">{view === 'wk' ? 'Left is passed, then Apprentice 4 to 1, lessons, and locked. The mark on kanji is the 90% you need to level up.' : 'Left is what you know best, right is not started. Based on your own answers here.'}</p>
  </section>;
}
function Upcoming() {
  const f = St.forecast(7), max = Math.max(1, ...f);
  return <section class="block"><h2>Coming up</h2><div class="cols">{f.map((n, i) => <div class={i ? '' : 'now'}><span>{n}</span><i style={{ height: 4 + (n / max) * 64 + 'px' }} /><small>{WD(i)}</small></div>)}</div></section>;
}
