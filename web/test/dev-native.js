// Browser stand-in for the Android side (window.Native), for tests only.
(() => {
  const K = 'kg:', mem = {}, bodies = {}, w = window;
  const S = (s) => (mem[s] = mem[s] || JSON.parse(localStorage.getItem(K + s) || '{}'));
  const dirty = new Set(); let off = +(localStorage.getItem('off') || 0);
  const real = Date.now.bind(Date), RD = Date;
  w.Date = class extends RD { constructor(...a) { a.length ? super(...a) : super(real() + off); } static now() { return real() + off; } };
  w.__skip = (ms) => { off += ms; localStorage.setItem('off', off); return fetch('/clock?off=' + off); };
  w.Native = {
    dbLoad: (s) => '[' + Object.values(S(s)).join(',') + ']', dbGet: (s, k) => S(s)[k] || '',
    dbBatch: (j) => { for (const [o, s, k, v] of JSON.parse(j)) { if (o === 'put') S(s)[k] = v; else if (o === 'del') delete S(s)[k]; else mem[s] = {}; dirty.add(s); } dirty.forEach((s) => localStorage.setItem(K + s, JSON.stringify(mem[s]))); dirty.clear(); return true; },
    wk: (id, method, url, body) => { fetch('/wk', { method: 'POST', body: JSON.stringify({ method, url, body, token: localStorage.getItem('tok') }) }).then((r) => r.json()).then((r) => { bodies[id] = r.text; w.__kg.http(id, r.status, JSON.stringify(r.headers)); }).catch(() => { bodies[id] = ''; w.__kg.http(id, 0, '{}'); }); },
    takeBody: (id) => { const b = bodies[id]; delete bodies[id]; return b || ''; },
    setToken: (t) => (t ? localStorage.setItem('tok', t) : localStorage.removeItem('tok')), hasToken: () => !!localStorage.getItem('tok'),
    speak: (t) => { (w.__said = w.__said || []).push(t); }, setReminder: (...a) => { w.__rem = a; }, ready: () => { w.__ready = 1; }, info: () => '{"web":"dev","shell":"dev"}',
    checkUpdate: () => {}, applyWeb: () => location.reload(), installShell: () => {}, saveFile: (n, t) => { w.__file = [n, t]; }, pickFile: () => {}, takeFile: () => w.__file[1],
    autoBackup: (t) => localStorage.setItem('auto', t), readAutoBackup: () => localStorage.getItem('auto') || '', setBars: () => {}, isDark: () => matchMedia('(prefers-color-scheme: dark)').matches, copy: (t) => { w.__copied = t; }, buzz: () => {},
  };
})();
