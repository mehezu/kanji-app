// Everything the app needs from the phone goes through P. On Android it wraps
// window.Native; in tests it is replaced.
export let P = null;
export const setPlatform = (p) => { P = p; };
export const now = () => P.now();

export function nativePlatform() {
  const N = window.Native;
  const waiting = new Map();
  let seq = 0;
  const cbs = (window.__kg = window.__kg || {});
  cbs.http = (id, status, headers) => {
    const w = waiting.get(id);
    if (!w) return;
    waiting.delete(id);
    const text = N.takeBody(id);
    w({ status, headers: JSON.parse(headers || '{}'), text });
  };
  return {
    kind: 'android',
    now: () => Date.now(),
    load: (s) => JSON.parse(N.dbLoad(s)),
    get: (s, k) => { const v = N.dbGet(s, String(k)); return v ? JSON.parse(v) : null; },
    batch: (ops) => { if (!N.dbBatch(JSON.stringify(ops))) throw new Error('Could not save to the phone. Is its storage full?'); },
    // status 0 = no answer (offline, timed out). The token is added on the native side.
    wk: (method, url, body) => new Promise((res) => {
      const id = ++seq; waiting.set(id, res);
      N.wk(id, method, url, body ? JSON.stringify(body) : '');
    }),
    setToken: (t) => N.setToken(t),
    hasToken: () => N.hasToken(),
    media: (u) => '/media?u=' + encodeURIComponent(u),
    speak: (t) => N.speak(t),
    remind: (on, h, m, counts) => N.setReminder(on, h, m, JSON.stringify(counts)),
    ready: () => N.ready(),
    info: () => JSON.parse(N.info()),
    checkUpdate: (force) => N.checkUpdate(!!force),
    applyWeb: () => N.applyWeb(),
    installShell: () => N.installShell(),
    saveFile: (name, text) => N.saveFile(name, text),
    pickFile: () => N.pickFile(),
    takeFile: () => N.takeFile(),
    autoBackup: (text) => N.autoBackup(text),
    readAutoBackup: () => N.readAutoBackup(),
    preview: !!N.preview,
    isDark: () => N.isDark(),
    theme: (dark) => N.setBars(dark),
    copy: (t) => N.copy(t),
    buzz: () => N.buzz(),
  };
}
