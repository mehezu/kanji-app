// node preview/build.mjs <outdir>: the demo as a page for a computer's browser. No WaniKani content, no sync.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, rmSync } from 'node:fs';
const out = process.argv[2], tmp = '/tmp/kigumi-fonts'; rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
execFileSync('node', ['build.mjs', out]); execFileSync('node', ['fonts.mjs', tmp]);
// Only the font pieces that the demo's characters need.
const chars = new Set([...(readFileSync('src/demo.js', 'utf8') + '木を見て森を見ず')].map((c) => c.codePointAt(0)).filter((c) => c > 0x2e7f));
const need = (b) => b.match(/unicode-range:([^}]+)/)[1].split(',').some((r) => { const [a, z] = r.trim().slice(2).split('-').map((x) => parseInt(x, 16)); return [...chars].some((c) => c >= a && c <= (z || a)); });
const css = readFileSync(tmp + '/fonts.css', 'utf8').split('\n').filter((l) => l && need(l));
const uri = (f) => 'data:font/woff2;base64,' + readFileSync(`${tmp}/${f}`).toString('base64');
copyFileSync('preview/shim.js', out + '/shim.js');
writeFileSync(out + '/fonts.css', css.map((l) => l.replace(/url\(([^)]+)\)/, (_, f) => `url(${uri(f)})`)).join('\n'));
writeFileSync(out + '/app.css', readFileSync(out + '/app.css', 'utf8').replace(/\/fonts\/familjen\.woff2/g, uri('familjen.woff2')) + '#strip{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:4px 16px;padding:4px 16px;background:var(--soft);font-size:15px;min-height:52px}.study{height:calc(100dvh - 54px)}@media(max-width:560px){.study{height:calc(100dvh - 100px)}}');
writeFileSync(out + '/index.html', `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kigumi demo</title>
<meta name="claude:search" content="A clickable demo of Kigumi, a personal kanji flashcard app. Study lessons and reviews with made-up items, grade yourself Again, Hard, Good or Easy, and skip ahead a day to see what comes back.">
<link rel="stylesheet" href="fonts.css"><link rel="stylesheet" href="app.css"></head>
<body><div id="strip"><span>Browser demo with made-up items</span><button class="link" id="next-day">Skip to tomorrow</button><button class="link" id="restart">Start over</button></div><div id="app"></div><script src="shim.js"></script><script src="app.js"></script></body></html>`);
