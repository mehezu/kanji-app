// node test/dev-server.mjs [port]: serves the dev build with the strict fake WaniKani behind it.
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { MockWK } from './mock-wk.mjs';
export function serve(port, opt = {}) {
  let off = 0; const wk = new MockWK({ now: () => Date.now() + off, page: 200, ...opt }); wk.token = '12345678-1234-1234-1234-123456789012'; let down = false;
  const T = { html: 'text/html', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2' };
  const srv = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/clock') { off = +u.searchParams.get('off'); return r.end('ok'); }
    if (u.pathname === '/wk') { let b = ''; q.on('data', (d) => (b += d)); return q.on('end', () => { const j = JSON.parse(b); if (down) return r.end('{"status":0,"headers":{},"text":""}'); r.end(JSON.stringify(wk.handle(j.method, j.url, j.body || null, j.token))); }); }
    if (u.pathname === '/media') { const x = u.searchParams.get('u'); if (x.includes('/r')) { r.setHeader('content-type', 'image/svg+xml'); return r.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M20 20L80 80M80 20L20 80" stroke="#000" stroke-width="12" fill="none"/></svg>'); } r.statusCode = 404; return r.end(); }
    const f = u.pathname === '/dev.js' ? 'test/dev-native.js' : u.pathname.startsWith('/fonts/') ? '/tmp/fonts' + u.pathname.slice(6) : 'dist-dev' + (u.pathname === '/' ? '/index.html' : u.pathname);
    if (!existsSync(f)) { r.statusCode = 404; return r.end(); }
    r.setHeader('content-type', T[f.split('.').pop()] || 'text/plain'); r.end(readFileSync(f));
  }).listen(port);
  return { wk, srv, setDown: (d) => { down = d; } };
}
if (process.argv[1].endsWith('dev-server.mjs')) serve(+process.argv[2] || 8123);
