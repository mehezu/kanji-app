// Collects the fonts that ship inside the Android app: node fonts.mjs <outdir>
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
const out = process.argv[2]; mkdirSync(out, { recursive: true });
let css = '';
for (const [pkg, w, name] of [['klee-one', 600, 'Klee'], ['shippori-mincho', 500, 'Shippori'], ['yuji-syuku', 400, 'Yuji']]) {
  const dir = `node_modules/@fontsource/${pkg}/`;
  for (const b of readFileSync(`${dir}${w}.css`, 'utf8').match(/@font-face\s*{[^}]+}/g)) {
    const f = b.match(/files\/([^)"']+\.woff2)/)?.[1], r = b.match(/unicode-range:\s*([^;}]+)/)?.[1];
    if (!f || /cyrillic|greek|vietnamese|latin/.test(f)) continue;
    copyFileSync(dir + 'files/' + f, out + '/' + f);
    css += `@font-face{font-family:${name};src:url(${f}) format("woff2");font-display:swap;unicode-range:${r.trim()}}\n`;
  }
}
copyFileSync('node_modules/@fontsource-variable/familjen-grotesk/files/familjen-grotesk-latin-wght-normal.woff2', out + '/familjen.woff2');
writeFileSync(out + '/fonts.css', css);
