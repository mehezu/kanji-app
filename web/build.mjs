// node build.mjs [outdir]  ->  index.html, app.js, app.css
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const out = process.argv[2] || 'dist', dev = process.argv.includes('--dev');
mkdirSync(out, { recursive: true });
await build({ entryPoints: ['src/main.jsx'], bundle: true, minify: !dev, format: 'iife', target: 'chrome83', outfile: out + '/app.js', jsx: 'automatic', jsxImportSource: 'preact', define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'warning' });
await build({ entryPoints: ['src/style.css'], bundle: true, minify: true, outfile: out + '/app.css', external: ['/fonts/*'], target: 'chrome83', logLevel: 'warning' });
let html = readFileSync('src/index.html', 'utf8');
if (dev) html = html.replace('<!--dev-->', '<script src="/dev.js"></script>');
writeFileSync(out + '/index.html', html);
