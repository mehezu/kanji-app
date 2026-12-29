import { toKana, isKana, isKanji } from 'wanakana';
import { lev } from './util.js';
import { meaningsOf } from './study.js';
export const kanaInput = (v) => toKana(v, { IMEMode: true });
const norm = (x) => x.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/^(to|the|a|an) /, '').replace(/\s+/g, ' ').trim();
/** Checks a typed answer. again: true means "not wrong, but try once more". */
export function check(s, part, raw) {
  const v = raw.trim();
  if (!v) return { again: 'Type an answer first.' };
  if (part === 'r') {
    const k = toKana(v).replace(/\s/g, '');
    if (!isKana(k)) return { again: 'That isn’t complete kana yet.' };
    const hira = (x) => [...x].map((c) => (c >= 'ァ' && c <= 'ヶ' ? String.fromCharCode(c.charCodeAt(0) - 96) : c)).join('');
    if (s.r.some((r) => hira(r) === hira(k))) return { ok: true, v: k };
    if ((s.or || []).some((r) => hira(r.replace(/[.\-ー〜~]/g, '')) === hira(k) || hira(r.split('.')[0]) === hira(k))) return { again: `${k} is a real reading, but not the one taught for this kanji.` };
    return { ok: false, v: k };
  }
  const n = norm(v);
  if ((s.bl || []).some((x) => norm(x) === n)) return { ok: false, v };
  const all = [...meaningsOf(s), ...(s.wl || [])].map(norm);
  if (all.includes(n)) return { ok: true, v };
  const near = all.find((m) => !/\d/.test(m + n) && lev(m, n) <= (m.length <= 3 ? 0 : m.length <= 5 ? 1 : m.length <= 8 ? 2 : 3) && m[0] === n[0]);
  if (near) return { ok: true, v, typo: near };
  if (s.r?.length && isKana(toKana(v)) && s.r.includes(toKana(v))) return { again: 'That’s the reading. This one asks for the meaning.' };
  return { ok: false, v };
}
/** Splits WaniKani's lightly tagged text into pieces that are safe to render. */
export function pieces(t) {
  const out = [], re = /<(radical|kanji|vocabulary|reading|meaning|ja)>([\s\S]*?)<\/\1>/g;
  let i = 0, m;
  while ((m = re.exec(t || ''))) { if (m.index > i) out.push(['', t.slice(i, m.index)]); out.push([m[1], m[2].replace(/<[^>]+>/g, '')]); i = re.lastIndex; }
  if (i < (t || '').length) out.push(['', t.slice(i)]);
  return out.map(([k, x]) => [k, x.replace(/<[^>]+>/g, '')]);
}
export const plain = (t) => pieces(t).map((p) => p[1]).join('');
/** Finds the studied word inside a sentence, allowing for changed verb endings. */
export function locate(ja, word) {
  let i = ja.indexOf(word);
  if (i >= 0) return [i, word.length];
  let end = word.length;
  while (end > 1 && !isKanji(word[end - 1])) { end--; i = ja.indexOf(word.slice(0, end)); if (i >= 0) return [i, end]; }
  return null;
}
export const romajiQuery = (q) => toKana(q);
