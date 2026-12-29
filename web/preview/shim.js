// Stands in for the phone (window.Native) so the demo runs in a computer's browser.
(() => {
  const w = window, KEY = 'kigumi-preview', D = Date, real = D.now.bind(D);
  let st = { off: 0, mem: {} };
  try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && v.mem) st = v; } catch {}
  st.mem.meta = st.mem.meta || {}; st.mem.meta.demo = '{"_k":"demo","v":1}';
  const S = (s) => (st.mem[s] = st.mem[s] || {});
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {} };
  w.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(real() + st.off); } static now() { return real() + st.off; } };
  w.Native = {
    preview: true,
    dbLoad: (s) => '[' + Object.values(S(s)).join(',') + ']', dbGet: (s, k) => S(s)[k] || '',
    dbBatch: (j) => { for (const [o, s, k, v] of JSON.parse(j)) { if (o === 'put') S(s)[k] = v; else if (o === 'del') delete S(s)[k]; else st.mem[s] = {}; } save(); return true; },
    wk: (id) => setTimeout(() => w.__kg.http(id, 0, '{}')), takeBody: () => '', setToken: () => {}, hasToken: () => false,
    speak: (t) => { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'ja-JP'; speechSynthesis.speak(u); } catch {} },
    info: () => '{"web":"browser preview","shell":"none"}', isDark: () => matchMedia('(prefers-color-scheme: dark)').matches,
    checkUpdate: (f) => f && w.__kg.update('{"state":"none"}'), copy: (t) => navigator.clipboard?.writeText(t).catch(() => {}),
    takeFile: () => '', readAutoBackup: () => '',
  };
  for (const n of ['setReminder', 'ready', 'applyWeb', 'installShell', 'saveFile', 'pickFile', 'autoBackup', 'setBars', 'buzz']) w.Native[n] = () => {};
  addEventListener('DOMContentLoaded', () => {
    document.getElementById('next-day').onclick = () => { st.off += 864e5; save(); w.__kg.resume(); };
    document.getElementById('restart').onclick = () => { try { localStorage.removeItem(KEY); } catch {} location.reload(); };
  });
})();
