import { serve } from './dev-server.mjs';
const { wk } = serve(8123, { level: 4, levels: 6, perLevel: [8, 24, 40] });
for (const s of wk.subs) { const L = s.data.level, r = (s.id * 7919) % 10; if (L < 3) wk.place(s.id, r > 6 ? 9 : 7 + (r % 2), 200 + r * 90, 9, r % 4); else if (L === 3) wk.place(s.id, 3 + (r % 5), 40 + r * 30, 8, r % 5); }
for (const s of wk.subs.filter((s) => s.data.level === 4 && s.object === 'radical')) wk.place(s.id, s.id % 3 ? 5 : 3, 30);
wk.unlock();
for (const s of wk.subs.filter((s) => s.data.level === 4 && s.object === 'kanji').slice(0, 10)) if (wk.asg.has(s.id)) wk.place(s.id, 1 + (s.id % 5), 26);
