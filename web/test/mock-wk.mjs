// A strict stand-in for api.wanikani.com. Rules follow docs.api.wanikani.com.
const HOUR = 36e5, H = [4, 8, 23, 47, 167, 335, 719, 2879];
const iso = (t) => (t ? new Date(t).toISOString() : null);
export class MockWK {
  constructor({ now, level = 3, max = 60, levels = 5, perLevel = [4, 8, 14], page = 60 }) {
    this.now = now; this.token = 'good-token'; this.level = level; this.max = max; this.page = page;
    this.subs = []; this.asg = new Map(); this.stat = new Map(); this.mat = new Map(); this.reviews = []; this.starts = [];
    this.hits = []; this.limit = 60; this.fail = []; this.log = []; this.canWrite = true; this.vac = 0;
    let id = 1;
    const KJ = [...'一二三四五六七八九十上下左右大小中山川田口目耳手足力男女子人入出立本休体何作使住近長高安新古多少早今友父母兄弟姉妹家族海外国内学校先生年月火水木金土曜週毎時間分半前後午朝昼夜晩春夏秋冬東西南北京都市町村駅道店病院電車気天雨雪風花'];
    const KA = [...'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめも'];
    let ki = 0;
    for (let l = 1; l <= levels; l++) {
      const rad = [], kan = [];
      for (let i = 0; i < perLevel[0]; i++) { rad.push(id); this.sub(id++, 'radical', l, i, i % 4 === 3 ? null : KJ[(ki + i) % KJ.length], `Part ${l}-${i}`, [], []); }
      for (let i = 0; i < perLevel[1]; i++) { kan.push(id); this.sub(id++, 'kanji', l, 10 + i, KJ[ki++ % KJ.length], `Kanji ${l}-${i}`, [KA[ki % KA.length] + 'ん'], [rad[i % rad.length]]); }
      for (let i = 0; i < perLevel[2]; i++) {
        const a = kan[i % kan.length], b = kan[(i * 3 + 1) % kan.length], kana = i === 0;
        this.sub(id++, kana ? 'kana_vocabulary' : 'vocabulary', l, 30 + i, kana ? 'これ' + 'あいうえお'[l % 5] : this.by(a).data.characters + this.by(b).data.characters, `Word ${l}-${i}`, kana ? [] : [KA[(ki + i) % KA.length] + 'んこう'], kana ? [] : [...new Set([a, b])]);
      }
    }
    for (const s of this.subs) if (s.data.component_subject_ids) for (const c of s.data.component_subject_ids) this.by(c).data.amalgamation_subject_ids.push(s.id);
    this.unlock();
  }
  by(id) { return this.subs.find((s) => s.id === id); }
  sub(id, object, level, pos, characters, meaning, readings, comp) {
    const d = { characters, level, lesson_position: pos, meanings: [{ meaning, primary: true, accepted_answer: true }], auxiliary_meanings: [], hidden_at: null, slug: String(id), document_url: 'https://www.wanikani.com/x/' + id, spaced_repetition_system_id: 1, created_at: iso(1), meaning_mnemonic: `A made-up story about <${object === 'kana_vocabulary' ? 'vocabulary' : object}>${meaning}</${object === 'kana_vocabulary' ? 'vocabulary' : object}>.` };
    if (object === 'radical') Object.assign(d, { amalgamation_subject_ids: [], character_images: characters ? [] : [{ url: 'https://files.wanikani.com/r' + id, content_type: 'image/svg+xml', metadata: { inline_styles: true } }] });
    if (object === 'kanji') Object.assign(d, { amalgamation_subject_ids: [], component_subject_ids: comp, visually_similar_subject_ids: this.subs.filter((s) => s.object === 'kanji').slice(-1).map((s) => s.id), reading_mnemonic: 'Sounds like <reading>' + readings[0] + '</reading>.', meaning_hint: null, reading_hint: null, readings: [{ reading: readings[0], primary: true, accepted_answer: true, type: 'onyomi' }, { reading: 'ひと', primary: false, accepted_answer: false, type: 'kunyomi' }] });
    if (object === 'vocabulary') Object.assign(d, { component_subject_ids: comp, reading_mnemonic: 'As the kanji.', readings: [{ reading: readings[0], primary: true, accepted_answer: true }] });
    if (object.includes('vocabulary')) Object.assign(d, { parts_of_speech: ['noun'], context_sentences: [{ ja: `これは${characters}です。`, en: `This is ${meaning}.` }], pronunciation_audios: [{ url: 'https://files.wanikani.com/a' + id, content_type: 'audio/mpeg', metadata: { gender: 'female', voice_actor_id: 1, pronunciation: readings[0] || characters } }] });
    this.subs.push({ id, object, url: '', data_updated_at: iso(this.now() - 9e9), data: d });
  }
  mk(s) { const a = { id: 90000 + s.id, sid: s.id, st: 0, unl: this.now(), start: 0, pass: 0, burn: 0, av: 0, up: this.now() }; this.asg.set(s.id, a); return a; }
  unlock() {
    for (const s of this.subs) {
      if (s.data.level > this.level || this.asg.has(s.id)) continue;
      const need = s.data.component_subject_ids || [];
      if (need.every((c) => this.asg.get(c)?.pass)) this.mk(s);
    }
    const ks = this.subs.filter((s) => s.object === 'kanji' && s.data.level === this.level);
    if (ks.length && ks.filter((s) => this.asg.get(s.id)?.pass).length >= Math.ceil(ks.length * 0.9)) { this.level++; this.unlock(); }
  }
  /** Puts an item at a stage, last reviewed `ago` hours ago. */
  place(id, st, ago = 1, ok = 9, bad = 1) {
    const a = this.asg.get(id) || this.mk(this.by(id)), last = this.now() - ago * HOUR;
    Object.assign(a, { st, start: last - 50 * HOUR, unl: last - 60 * HOUR, pass: st >= 5 ? last : 0, burn: st === 9 ? last : 0, av: st === 9 ? 0 : last + H[st - 1] * HOUR, up: last });
    this.stat.set(id, { ok, bad }); return a;
  }
  rA(a) { return { id: a.id, object: 'assignment', data_updated_at: iso(a.up), data: { subject_id: a.sid, subject_type: this.by(a.sid).object, srs_stage: a.st, unlocked_at: iso(a.unl), started_at: iso(a.start), passed_at: iso(a.pass), burned_at: iso(a.burn), available_at: this.vac ? null : iso(a.av), resurrected_at: null } }; }
  rM(m) { return { id: m.id, object: 'study_material', data_updated_at: iso(m.up), data: { subject_id: m.sid, meaning_note: m.mn, reading_note: m.rn, meaning_synonyms: m.syn } }; }
  /** fail queue entries: 'drop' (never arrives), 'lost' (arrives, answer lost), a status number, or null. */
  handle(method, url, body, token) {
    const f = this.fail.length ? this.fail.shift() : null;
    if (f === 'drop') return { status: 0, headers: {}, text: '' };
    const t = this.now(), min = Math.floor(t / 6e4);
    this.hits.push(min); this.log.push(method + ' ' + url);
    const hdr = { 'ratelimit-reset': String((min + 1) * 60) };
    if (this.hits.filter((x) => x === min).length > this.limit) return { status: 429, headers: hdr, text: '{"error":"Rate Limit Exceeded","code":429}' };
    if (typeof f === 'number') return { status: f, headers: hdr, text: '{}' };
    if (token !== this.token) return { status: 401, headers: hdr, text: '{"error":"Unauthorized"}' };
    const r = this.route(method, new URL(url, 'https://api.wanikani.com'), body ? JSON.parse(body) : null);
    if (f === 'lost') return { status: 0, headers: {}, text: '' };
    return { status: r[0], headers: hdr, text: JSON.stringify(r[1]) };
  }
  coll(u, rows) {
    const since = u.searchParams.get('updated_after'), after = +(u.searchParams.get('page_after_id') || 0), ids = u.searchParams.get('subject_ids');
    let r = rows;
    if (since) r = r.filter((x) => Date.parse(x.data_updated_at) > Date.parse(since));
    if (ids) r = r.filter((x) => ids.split(',').includes(String(x.data.subject_id)));
    const total = r.length;
    r = r.filter((x) => x.id > after).sort((a, b) => a.id - b.id);
    const pg = r.slice(0, this.page);
    let next = null;
    if (r.length > pg.length) { const n = new URL(u); n.searchParams.set('page_after_id', pg.at(-1).id); next = n.href; }
    return [200, { object: 'collection', total_count: total, data_updated_at: rows.length ? iso(Math.max(...rows.map((x) => Date.parse(x.data_updated_at)))) : null, pages: { next_url: next }, data: pg }];
  }
  route(method, u, body) {
    const p = u.pathname.replace('/v2/', ''), t = this.now();
    if (p === 'user') return [200, { data: { username: 'tester', level: this.level, current_vacation_started_at: iso(this.vac), subscription: { active: true, type: 'recurring', max_level_granted: this.max, period_ends_at: iso(t + 9e9) } } }];
    if (p === 'spaced_repetition_systems') return [200, { data: [{ id: 1, data: { stages: [0, ...H, 0].map((h, i) => ({ position: i, interval: h ? h * 3600 : null, interval_unit: h ? 'seconds' : null })) } }] }];
    if (p === 'subjects') return this.coll(u, this.subs);
    if (p === 'assignments') return this.coll(u, [...this.asg.values()].map((a) => this.rA(a)));
    if (p === 'review_statistics') return this.coll(u, [...this.stat].map(([sid, s]) => ({ id: sid, data_updated_at: iso(t - HOUR), data: { subject_id: sid, meaning_correct: s.ok, meaning_incorrect: s.bad, reading_correct: 0, reading_incorrect: 0 } })));
    if (!this.canWrite && method !== 'GET') return [403, { error: 'Forbidden' }];
    let m;
    if ((m = p.match(/^assignments\/(\d+)\/start$/)) && method === 'PUT') {
      const a = [...this.asg.values()].find((x) => x.id === +m[1]), at = Date.parse(body.assignment?.started_at || iso(t));
      if (!a || a.st !== 0 || a.start || !a.unl || at < a.unl || at > t + 1000 || this.by(a.sid).data.level > Math.min(this.level, this.max)) return [422, { error: 'cannot start' }];
      Object.assign(a, { st: 1, start: at, av: Math.floor((at + 4 * HOUR) / HOUR) * HOUR, up: t }); this.starts.push(a.sid);
      return [200, this.rA(a)];
    }
    if (p === 'reviews' && method === 'POST') {
      const r = body.review, a = [...this.asg.values()].find((x) => x.id === r.assignment_id), at = Date.parse(r.created_at || iso(t));
      const bad = r.incorrect_meaning_answers + r.incorrect_reading_answers;
      if (!Number.isInteger(bad) || bad < 0) return [422, { error: 'counts' }];
      if (!a || !a.start || !a.av || a.av > t || at <= a.av || at > t + 1000 || a.st < 1 || a.st > 8) return [422, { error: 'not available' }];
      if (this.by(a.sid).object === 'radical' && r.incorrect_reading_answers) return [422, { error: 'radical reading' }];
      a.st = bad ? Math.max(1, a.st - Math.ceil(bad / 2) * (a.st >= 5 ? 2 : 1)) : a.st + 1;
      if (a.st >= 5 && !a.pass) a.pass = at;
      if (a.st === 9) a.burn = at;
      a.av = a.st === 9 ? 0 : Math.floor((at + H[a.st - 1] * HOUR) / HOUR) * HOUR; a.up = t;
      this.reviews.push({ sid: a.sid, at, bad, m: r.incorrect_meaning_answers, r: r.incorrect_reading_answers }); this.unlock();
      return [201, { id: 0, object: 'review', data: {}, resources_updated: { assignment: this.rA(a), review_statistic: {} } }];
    }
    if (p === 'study_materials' && method === 'GET') return this.coll(u, [...this.mat.values()].map((x) => this.rM(x)));
    if (p === 'study_materials') {
      const b = body.study_material;
      if ([...this.mat.values()].some((x) => x.sid === b.subject_id)) return [422, { error: 'exists' }];
      const x = { id: 500 + this.mat.size, sid: b.subject_id, mn: b.meaning_note, rn: b.reading_note, syn: b.meaning_synonyms || [], up: t }; this.mat.set(x.id, x); return [201, this.rM(x)];
    }
    if ((m = p.match(/^study_materials\/(\d+)$/)) && method === 'PUT') { const x = this.mat.get(+m[1]); if (!x) return [404, {}]; const b = body.study_material; Object.assign(x, { mn: b.meaning_note, rn: b.reading_note, syn: b.meaning_synonyms, up: t }); return [200, this.rM(x)]; }
    return [404, { error: 'no route ' + p }];
  }
}
/** An in-memory phone for tests. */
export function fakePhone(wk, clock, disk = new Map()) {
  let token = '';
  const S = (s) => { if (!disk.has(s)) disk.set(s, new Map()); return disk.get(s); };
  return {
    disk, now: () => clock.t, sleep: async (ms) => { clock.t += ms; },
    load: (s) => [...S(s).values()].map((v) => JSON.parse(v)), get: (s, k) => (S(s).has(String(k)) ? JSON.parse(S(s).get(String(k))) : null),
    batch: (ops) => { for (const [o, s, kk, v] of ops) o === 'put' ? S(s).set(kk, v) : o === 'del' ? S(s).delete(kk) : S(s).clear(); },
    wk: async (m, u, b) => wk.handle(m, u, b ? JSON.stringify(b) : null, token), setToken: (x) => { token = x; }, hasToken: () => !!token,
  };
}
