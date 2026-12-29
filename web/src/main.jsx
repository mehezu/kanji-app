import { render } from 'preact';
import { useState } from 'preact/hooks';
import { nativePlatform, setPlatform, P } from './platform.js';
import { db, meta } from './db.js';
import { start } from './boot.js';
import { nav, onBump, tab, Icon } from './ui/core.jsx';
import { Home } from './ui/home.jsx';
import { Study, Lessons, Learn } from './ui/study.jsx';
import { Item } from './ui/item.jsx';
import { Browse, List, Practice, Mix, Stats, Settings, Welcome, Token, Loading } from './ui/more.jsx';

const PAGES = { study: Study, lessons: Lessons, learn: Learn, item: Item, list: List, mix: Mix, settings: Settings, token: Token };
const TABS = { home: [Home, 'Home'], find: [Browse, 'Browse'], practice: [Practice, 'Practice'], stats: [Stats, 'Stats'] };
const mq = matchMedia('(prefers-color-scheme: dark)');
function paint() { const d = db.set.theme === 'dark' || (db.set.theme === 'auto' && mq.matches); const v = d ? 'dark' : 'light'; if (document.documentElement.dataset.theme !== v) { document.documentElement.dataset.theme = v; P.theme(d); } }
function App() {
  const [, tick] = useState(0);
  onBump(() => { paint(); tick((n) => n + 1); });
  let body;
  const top = nav.stack[nav.stack.length - 1];
  if (!db.demo && !P.hasToken()) body = <Welcome />;
  else if (!meta('ready')) body = <Loading />;
  else if (top) { const X = PAGES[top.page]; body = <X key={top.key} {...top.props} />; }
  else { const X = TABS[nav.tab][0]; body = <><X key={nav.tab} /><nav class="tabs">{Object.entries(TABS).map(([k, [, t]]) => <button aria-current={nav.tab === k ? 'page' : undefined} onClick={() => tab(k)}><Icon n={k} /><span>{t}</span></button>)}</nav></>; }
  return <>{body}{nav.toast && <div class="toast" role="status">{nav.toast}</div>}</>;
}
setPlatform(nativePlatform());
start(); paint(); mq.addEventListener?.('change', paint);
render(<App />, document.getElementById('app'));
requestAnimationFrame(() => P.ready());
