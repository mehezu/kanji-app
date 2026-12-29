import test from 'node:test';
import assert from 'node:assert/strict';
import { setPlatform } from '../src/platform.js';
import { MockWK, fakePhone } from './mock-wk.mjs';
import * as D from '../src/db.js';
import * as St from '../src/study.js';
import * as Sy from '../src/sync.js';
import * as srs from '../src/srs.js';
import { DAY, HOUR, dayIdx } from '../src/util.js';
import { loadDemo } from '../src/demo.js';
const { db } = D;

function setup(opt = {}) {
  const clock = { t: new Date(2026, 11, 28, 9, 0).getTime() }, wk = new MockWK({ now: () => clock.t, ...opt }), p = fakePhone(wk, clock);
  setPlatform(p); p.setToken('good-token'); D.openDb();
  return { clock, wk, p };
}
const ok = (g = 3) => (s) => { while (s.q.length) St.answer(s, g); return s; };
const all = (ids, g) => ok(g)(St.newSession('rev', ids));
const kan = (wk, l) => wk.subs.filter((s) => s.object === 'kanji' && s.data.level === l).map((s) => s.id);

test('first sync downloads everything over pages and seeds memory from stages', async () => {
  const { wk } = setup();
  wk.place(5, 4, 10); wk.place(6, 7, 100); wk.place(7, 9, 100);
  assert.ok(await Sy.sync());
  assert.equal(db.subj.size, wk.subs.length);
  assert.equal(db.card.size, 3);
  assert.ok(db.card.get(6).s > db.card.get(5).s);
  assert.ok(Math.abs(db.card.get(6).iv - 30) < 7, 'a 30-day stage keeps roughly a 30-day gap: ' + db.card.get(6).iv);
  assert.equal(db.card.get(7).burn, 1);
  const n = wk.log.length; await Sy.sync();
  assert.ok(wk.log.length - n < 10, 'later syncs are light');
});
test('a download cut off half way resumes where it stopped', async () => {
  const { wk } = setup();
  wk.fail = [null, null, null, 'drop'];
  assert.equal(await Sy.sync(), false);
  const got = db.subj.size; assert.ok(got > 0 && got < wk.subs.length);
  const mark = wk.log.length; assert.ok(await Sy.sync());
  assert.equal(db.subj.size, wk.subs.length);
  assert.ok(wk.log.slice(mark).some((l) => l.includes('subjects?page_after_id')));
});
test('a due review reaches WaniKani once, with the right wrong-counts', async () => {
  const { wk, clock } = setup(); wk.place(5, 4, 60); await Sy.sync();
  clock.t += 60e3;
  const s = St.newSession('rev', [5]);
  St.answer(s, 1, 'r'); assert.equal(s.q[0].p, 'r', 'only the missed half comes back');
  St.answer(s, 3); assert.equal(s.done, 1);
  await Sy.sync();
  assert.deepEqual(wk.reviews.map((r) => [r.sid, r.m, r.r]), [[5, 0, 1]]);
  assert.equal(db.op.size, 0); assert.equal(db.asg.get(5).st, wk.asg.get(5).st);
  assert.ok(db.card.get(5).laps === 1 && dayIdx(db.card.get(5).due) > dayIdx(clock.t));
});
test('answer lost after arriving: not sent twice', async () => {
  const { wk, clock } = setup(); wk.place(5, 4, 60); await Sy.sync(); clock.t += 60e3;
  all([5]); wk.fail = [null, 'lost'];
  assert.equal(await Sy.sync(), false); assert.equal(db.op.size, 1); assert.equal(wk.reviews.length, 1);
  assert.ok(await Sy.sync()); assert.equal(wk.reviews.length, 1); assert.equal(db.op.size, 0); assert.equal(db.asg.get(5).st, 5);
});
test('request that never arrived: sent again later', async () => {
  const { wk, clock } = setup(); wk.place(5, 4, 60); await Sy.sync(); clock.t += 60e3;
  all([5]); wk.fail = [null, 'drop']; await Sy.sync(); assert.equal(wk.reviews.length, 0);
  clock.t += 3 * HOUR; await Sy.sync(); assert.equal(wk.reviews.length, 1);
});
test('server errors and an expired token keep results safe', async () => {
  const { wk, p, clock } = setup(); wk.place(5, 4, 60); await Sy.sync(); clock.t += 60e3; all([5]);
  wk.fail = [null, 503]; await Sy.sync(); assert.equal(db.op.size, 1);
  wk.token = 'changed'; await Sy.sync(); assert.equal(Sy.status.auth, false); assert.equal(db.op.size, 1);
  p.setToken('changed'); await Sy.sync(); assert.equal(wk.reviews.length, 1);
});
test('lessons start on WaniKani; days offline replay in order', async () => {
  const { wk, clock } = setup({ level: 1 }); await Sy.sync();
  const ids = St.lessons().slice(0, 3).map((s) => s.id); assert.equal(ids.length, 3);
  ok()(St.newSession('les', ids));
  assert.equal(db.card.size, 3); assert.equal(dayIdx(db.card.get(ids[0]).due) - dayIdx(clock.t), 1, 'new items come back the next day');
  clock.t += DAY; assert.equal(St.plan().reviews.length, 3); all(ids);
  clock.t += DAY; const pace = St.dueList(); assert.ok(pace.every((x) => x.why === 'pace') && pace.length === 3); all(ids);
  assert.equal(db.op.size, 9);
  await Sy.sync();
  assert.equal(wk.starts.length, 3); assert.equal(wk.reviews.length, 6); assert.equal(db.op.size, 0);
  assert.equal(wk.asg.get(ids[0]).st, 3);
});
test('a same-day repeat still comes back tomorrow, and yesterday\'s limits reset', async () => {
  const { clock } = setup({ level: 1 }); await Sy.sync(); const ids = St.lessons().slice(0, 2).map((s) => s.id); ok()(St.newSession('les', ids));
  clock.t += 5 * HOUR; assert.equal(St.dueList().length, 2); all(ids, 4); assert.equal(dayIdx(db.card.get(ids[0]).due) - dayIdx(clock.t), 1); assert.equal(St.plan().doneRev, 2);
  clock.t += DAY; assert.equal(St.plan().doneRev, 0);
});
test('a review done before WaniKani is ready counts here and is not sent', async () => {
  const { wk, clock } = setup(); wk.place(5, 6, 10); await Sy.sync(); clock.t += 60e3;
  const before = db.card.get(5).s; all([5]); assert.equal(db.op.size, 0); assert.ok(db.card.get(5).s > before);
});
test('undo restores everything, and nothing is sent', async () => {
  const { wk, clock } = setup(); wk.place(5, 4, 60); await Sy.sync(); clock.t += 60e3;
  const c = JSON.stringify(db.card.get(5)), a = JSON.stringify(db.asg.get(5));
  let s = St.newSession('rev', [5]); const u = St.answer(s, 4);
  assert.equal(db.op.size, 1); assert.ok(St.canUndo(u));
  await Sy.sync({ held: new Set(u.ops) }); assert.equal(wk.reviews.length, 0, 'held while undo is possible');
  s = St.undoAnswer(u); assert.equal(s.q.length, 1);
  assert.equal(JSON.stringify(db.card.get(5)), c); assert.equal(JSON.stringify(db.asg.get(5)), a); assert.equal(db.op.size, 0); assert.equal(db.logs.length, 0);
});
test('missing an item, quitting, and finishing later still reports the miss', async () => {
  const { wk, clock, p } = setup(); wk.place(5, 4, 60); await Sy.sync(); clock.t += 60e3;
  St.answer(St.newSession('rev', [5]), 1, 'm'); assert.equal(db.op.size, 0);
  D.openDb(); clock.t += HOUR; // app restarted
  assert.equal(St.plan().reviews.length, 1); all([5]); await Sy.sync();
  assert.equal(wk.reviews[0].m, 1); assert.equal(db.logs.filter((l) => l.k === 'rev').length, 1);
});
test('daily limits hold, "more" lifts them, unfinished items are free', async () => {
  const { wk, clock } = setup({ perLevel: [10, 40, 60] });
  const ids = wk.subs.filter((s) => s.data.level <= 2).map((s) => s.id); ids.forEach((i) => wk.place(i, 4, 72)); await Sy.sync(); clock.t += 60e3;
  D.saveSettings({ revPerDay: 50, newPerDay: 7 });
  let p = St.plan(); assert.equal(p.reviews.length, 50); assert.equal(p.backlog, ids.length - 50); assert.ok(p.held); assert.equal(p.lessonsToday.length, 0);
  all(p.reviews.map((x) => x.c.id)); p = St.plan(); assert.equal(p.reviews.length, 0); assert.equal(p.doneRev, 50);
  St.addBonus(20, 0); assert.equal(St.plan().reviews.length, 20);
  clock.t += DAY; assert.equal(St.plan().reviews.length, 50);
  D.saveSettings({ holdNew: false }); assert.ok(St.plan().lessonsToday.length <= 7);
});
test('500 reviews: rate limiting is waited out and all arrive once', async () => {
  const { wk, clock } = setup({ perLevel: [30, 60, 60], levels: 4 });
  const ids = wk.subs.map((s) => s.id).slice(0, 500); ids.forEach((i) => wk.place(i, 3, 72)); await Sy.sync(); clock.t += 60e3; all(ids);
  assert.ok(await Sy.sync()); assert.equal(wk.reviews.length, 500); assert.equal(new Set(wk.reviews.map((r) => r.sid)).size, 500);
});
test('studying elsewhere is picked up', async () => {
  const { wk, clock } = setup(); wk.place(5, 4, 60); await Sy.sync(); const s0 = db.card.get(5).s;
  clock.t += HOUR; wk.route('POST', new URL('https://x/v2/reviews'), { review: { assignment_id: 90005, incorrect_meaning_answers: 0, incorrect_reading_answers: 0 } });
  await Sy.sync(); assert.ok(db.card.get(5).s > s0); assert.equal(db.card.get(5).wk, 5); assert.equal(db.logs[0].k, 'ext');
});
test('own results are not mistaken for studying elsewhere', async () => {
  const { wk, clock } = setup(); wk.place(5, 4, 60); await Sy.sync(); clock.t += 60e3; all([5]); await Sy.sync(); await Sy.sync();
  assert.equal(db.logs.filter((l) => l.k === 'ext').length, 0);
});
test('level up on WaniKani unlocks new lessons here', async () => {
  const { wk, clock } = setup({ level: 1 }); wk.subs.filter((s) => s.data.level === 1).forEach((s) => wk.place(s.id, 4, 60)); await Sy.sync(); clock.t += 60e3;
  all(St.plan().reviews.map((x) => x.c.id)); await Sy.sync(); await Sy.sync();
  assert.equal(St.userLevel(), 2); assert.ok(St.lessons().some((s) => s.l === 2)); assert.ok(St.levelUpEta() > clock.t);
});
test('learning ahead: starts are held until WaniKani unlocks them', async () => {
  const { wk, clock } = setup({ level: 1 }); wk.subs.filter((s) => s.data.level === 1 && s.object === 'radical').forEach((s) => wk.place(s.id, 6, 10)); wk.unlock(); await Sy.sync();
  D.saveSettings({ ahead: true }); const k0 = kan(wk, 1);
  k0.forEach((i) => St.alreadyKnow(db.subj.get(i))); await Sy.sync(); assert.equal(St.appLevel(), 2);
  const l2 = St.lessons().filter((s) => s.l === 2).slice(0, 2).map((s) => s.id); ok()(St.newSession('les', l2)); await Sy.sync();
  assert.equal(db.op.size, 2, 'waiting'); assert.equal((await Sy.sync(), wk.starts.length), k0.length);
  clock.t += HOUR; wk.level = 2; wk.unlock(); await Sy.sync(); assert.equal(db.op.size, 0); assert.ok(l2.every((i) => wk.starts.includes(i)));
});
test('synonyms and own mnemonics sync both ways', async () => {
  const { wk, clock } = setup(); wk.place(5, 4); await Sy.sync();
  St.saveMaterial(5, { syn: ['Foo'] }); St.saveMaterial(5, { mn: 'My story' }); await Sy.sync();
  const m = [...wk.mat.values()][0]; assert.deepEqual([m.syn, m.mn], [['Foo'], 'My story']); assert.equal(db.op.size, 0);
  St.saveMaterial(5, { syn: [] }); await Sy.sync(); assert.deepEqual(m.syn, []);
  clock.t += 1000; m.syn = ['Web']; m.up = clock.t; await Sy.sync(); assert.deepEqual(St.meaningsOf(db.subj.get(5)).slice(-1), ['Web']);
});
test('lost answer while creating a synonym does not break it', async () => {
  const { wk } = setup(); wk.place(5, 4); await Sy.sync(); St.saveMaterial(5, { syn: ['Foo'] }); wk.fail = [null, null, 'lost']; await Sy.sync(); await Sy.sync();
  assert.equal(wk.mat.size, 1); assert.equal(db.op.size, 0);
});
test('subscription limit hides higher levels', async () => {
  const { wk } = setup({ max: 3, level: 4 }); wk.place(kan(wk, 4)[0], 3, 60); await Sy.sync();
  assert.ok(St.lessons().every((s) => s.l <= 3)); assert.equal(St.dueList().length, 0);
});
test('a read-only token gives a clear message and keeps results', async () => {
  const { wk, clock } = setup(); wk.canWrite = false; wk.place(5, 4, 60); await Sy.sync(); clock.t += 60e3; all([5]); await Sy.sync();
  assert.equal(db.op.size, 1); assert.match(Sy.status.error, /permission/); wk.canWrite = true; await Sy.sync(); assert.equal(wk.reviews.length, 1);
});
test('vacation: nothing is sent, study still works', async () => {
  const { wk, clock } = setup(); wk.place(5, 4, 60); wk.vac = clock.t; await Sy.sync(); clock.t += 60e3; all([5]); assert.equal(db.op.size, 0);
});
test('a level reset on WaniKani returns items to lessons', async () => {
  const { wk, clock } = setup(); wk.place(1, 4, 60); await Sy.sync(); clock.t += HOUR;
  Object.assign(wk.asg.get(1), { st: 0, start: 0, av: 0, pass: 0, up: clock.t }); await Sy.sync(); assert.ok(!db.card.has(1)); assert.ok(St.lessons().some((s) => s.id === 1));
});
test('buttons are ordered and match what happens', async () => {
  const { wk, clock } = setup(); [5, 6, 8].forEach((i, n) => wk.place(i, 4 + n, 3000)); await Sy.sync(); clock.t += 60e3;
  for (const id of [5, 6, 8]) for (const g of [2, 3, 4]) {
    const s = St.newSession('rev', [id]), p = St.preview(s, id); assert.ok(p[2] <= p[3] && p[3] <= p[4], JSON.stringify(p));
    const u = St.answer(s, g); assert.equal(db.card.get(id).iv, p[g]); St.undoAnswer(u);
  }
});
test('split mode asks both halves and grades by the weaker one', async () => {
  const { wk, clock } = setup(); wk.place(5, 4, 60); await Sy.sync(); clock.t += 60e3; D.saveSettings({ split: true });
  const s = St.newSession('rev', [5]); assert.equal(s.q.length, 2); St.answer(s, 4); assert.equal(s.done, 0); const c = St.preview(s, 5)[4]; St.answer(s, 2); assert.equal(s.done, 1); assert.ok(c > 0);
  assert.equal(db.logs[0].g, 2);
});
test('personal tuning finds a faster-forgetting learner', () => {
  const logs = []; let r = 7; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 1500; i++) { const c = { s: 5 + rnd() * 40, f: 40, d: 5, last: 0 }, el = c.s * (0.5 + rnd()); logs.push({ k: 'rev', s: c.s, f: c.f, d: c.d, el, g: rnd() < srs.recall(c, el * DAY, 0.6) ? 3 : 1 }); }
  const k = srs.tune(logs); assert.ok(k > 0.45 && k < 0.78, 'k=' + k); assert.equal(srs.tune(logs.slice(0, 50)), 1);
});
test('a year of study in the demo stays sane', () => {
  const clock = { t: new Date(2026, 0, 1, 8).getTime() }; setPlatform(fakePhone(null, clock)); D.openDb(true); loadDemo(D); let n = 0;
  for (let d = 0; d < 365; d++) { const p = St.plan(); if (p.reviews.length) { all(p.reviews.map((x) => x.c.id), Math.random() < 0.9 ? 3 : 1 + 1); n += p.reviews.length; } if (p.lessonsToday.length) ok()(St.newSession('les', p.lessonsToday.map((s) => s.id))); clock.t += DAY; }
  assert.equal(db.card.size, db.subj.size); assert.ok(n > 60 && n < 300, 'reviews: ' + n); assert.equal(St.forecast().length, 14); St.levelBars(); St.practiceSets();
});
