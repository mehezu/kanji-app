// A small made-up set, so the app can be tried without an account. All text here is original.
const R = (id, c, m, mm, l = 1) => ({ id, t: 'r', c, l, m: [m], r: [], cs: [], vs: [], d: { mm } });
const K = (id, c, l, m, r, or, cs, mm, rm, vs = []) => ({ id, t: 'k', c, l, m, r, or, cs, vs, d: { mm, rm, on: r, kun: or } });
const V = (id, c, l, m, r, cs, mm, rm, ja, en) => ({ id, t: 'v', c, l, m, r: [r], cs, vs: [], sx: 1, d: { mm, rm, cx: [[ja, en]], pos: ['noun'] } });
const ITEMS = [
  R(1, '木', 'Tree', 'A trunk, two branches and two roots: a <radical>tree</radical>.'),
  R(2, '日', 'Sun', 'A window with the <radical>sun</radical> sitting on the sill.'),
  R(3, '人', 'Person', 'Two legs mid-stride. That is a <radical>person</radical>.'),
  R(4, '口', 'Mouth', 'A wide-open <radical>mouth</radical>, drawn square.'),
  R(5, '一', 'One', 'A single line: <radical>one</radical>.'),
  R(6, '力', 'Power', 'A flexed arm showing off its <radical>power</radical>.'),
  K(11, '木', 1, ['Tree', 'Wood'], ['もく'], ['き', 'こ'], [1], 'The <radical>tree</radical> piece on its own is a <kanji>tree</kanji>.', 'You knock on the tree and it answers "mock, mock": <reading>もく</reading>.', [14]),
  K(12, '日', 1, ['Sun', 'Day'], ['にち'], ['ひ', 'か'], [2], 'One <radical>sun</radical> crossing the sky is one <kanji>day</kanji>.', 'Every sunny day gives you an itchy knee: <reading>にち</reading>.'),
  K(13, '人', 1, ['Person'], ['にん', 'じん'], ['ひと'], [3], 'The striding <radical>person</radical> is simply a <kanji>person</kanji>.', 'That person is a ninja: <reading>にん</reading>.'),
  K(14, '本', 1, ['Book', 'Origin'], ['ほん'], ['もと'], [1, 5], 'Mark <radical>one</radical> line at the foot of a <radical>tree</radical>: its <kanji>origin</kanji>, and what a <kanji>book</kanji> is made from.', 'You honk (<reading>ほん</reading>) at anyone reading a book in the road.', [11, 15]),
  K(15, '休', 1, ['Rest'], ['きゅう'], ['やす'], [3, 1], 'A <radical>person</radical> leaning on a <radical>tree</radical> is taking a <kanji>rest</kanji>.', 'Resting is the cure: <reading>きゅう</reading>.', [14]),
  K(21, '林', 2, ['Grove', 'Woods'], ['りん'], ['はやし'], [1], 'Two <radical>trees</radical> side by side make a <kanji>grove</kanji>.', 'A ring of trees: <reading>りん</reading>.', [22, 11]),
  K(22, '森', 2, ['Forest'], ['しん'], ['もり'], [1], 'Three <radical>trees</radical> piled up make a <kanji>forest</kanji>.', 'You bang your shin on every trunk: <reading>しん</reading>.', [21]),
  K(23, '品', 2, ['Goods', 'Product'], ['ひん'], ['しな'], [4], 'Three <radical>mouths</radical> all shouting about their <kanji>goods</kanji> at a market.', 'One seller gives you a hint: <reading>ひん</reading>.'),
  V(31, '木', 1, ['Tree', 'Wood'], 'き', [11], 'Same shape as the kanji, same meaning: a <vocabulary>tree</vocabulary>.', 'The key to the garden hangs on the tree: <reading>き</reading>.', '庭に大きい木があります。', 'There is a big tree in the garden.'),
  V(32, '日本', 1, ['Japan'], 'にほん', [12, 14], 'The <kanji>origin</kanji> of the <kanji>sun</kanji>: <vocabulary>Japan</vocabulary>.', 'Readings you know, with にち worn down to に: <reading>にほん</reading>.', '日本の木の家が好きです。', 'I like Japanese wooden houses.'),
  V(33, '休む', 1, ['To Rest', 'To Take A Break'], 'やすむ', [15], 'The む ending makes it an action: <vocabulary>to rest</vocabulary>.', 'Yes, you may rest: <reading>やすむ</reading>.', '木の下で休む。', 'I rest under the tree.'),
  V(34, '本', 1, ['Book'], 'ほん', [14], 'On its own this is a <vocabulary>book</vocabulary>.', 'Same reading as the kanji.', 'この本は古いです。', 'This book is old.'),
  V(35, '日本人', 1, ['Japanese Person'], 'にほんじん', [12, 14, 13], 'A <kanji>person</kanji> from <vocabulary>Japan</vocabulary>.', 'にほん plus じん.', '先生は日本人です。', 'The teacher is Japanese.'),
  V(36, '森林', 2, ['Forest', 'Woodland'], 'しんりん', [22, 21], 'A <kanji>forest</kanji> and a <kanji>grove</kanji> together: <vocabulary>woodland</vocabulary>.', 'Both readings, one after the other.', '日本は森林が多い国です。', 'Japan is a country with a lot of woodland.'),
  V(37, '休日', 2, ['Day Off', 'Holiday'], 'きゅうじつ', [15, 12], 'A <kanji>rest</kanji> <kanji>day</kanji> is a <vocabulary>day off</vocabulary>.', 'きゅう, then じつ, another reading of 日.', '休日は森を歩きます。', 'On my day off I walk in the forest.'),
];
export function loadDemo({ put, putDetail, atomic, setMeta }) {
  atomic(() => {
    ITEMS.forEach((x, i) => {
      const { d, ...s } = x;
      put('subj', { or: [], ss: 1, p: i, ...s, as: ITEMS.filter((y) => y.cs.includes(x.id)).map((y) => y.id) });
      putDetail(x.id, { mm: '', mh: '', rm: '', rh: '', cx: [], pos: [], on: [], kun: [], nan: [], au: [], ...d });
    });
    setMeta('ready', 1);
  });
}
