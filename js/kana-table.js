// The one reference table for kana. Each row: hiragana, katakana, shown romaji, other accepted spellings.
// Hiragana is '' for sounds that only exist in katakana.

const BASIC = [
  ['あ', 'ア', 'a'], ['い', 'イ', 'i'], ['う', 'ウ', 'u'], ['え', 'エ', 'e'], ['お', 'オ', 'o'],
  ['か', 'カ', 'ka'], ['き', 'キ', 'ki'], ['く', 'ク', 'ku'], ['け', 'ケ', 'ke'], ['こ', 'コ', 'ko'],
  ['さ', 'サ', 'sa'], ['し', 'シ', 'shi', 'si'], ['す', 'ス', 'su'], ['せ', 'セ', 'se'], ['そ', 'ソ', 'so'],
  ['た', 'タ', 'ta'], ['ち', 'チ', 'chi', 'ti'], ['つ', 'ツ', 'tsu', 'tu'], ['て', 'テ', 'te'], ['と', 'ト', 'to'],
  ['な', 'ナ', 'na'], ['に', 'ニ', 'ni'], ['ぬ', 'ヌ', 'nu'], ['ね', 'ネ', 'ne'], ['の', 'ノ', 'no'],
  ['は', 'ハ', 'ha'], ['ひ', 'ヒ', 'hi'], ['ふ', 'フ', 'fu', 'hu'], ['へ', 'ヘ', 'he'], ['ほ', 'ホ', 'ho'],
  ['ま', 'マ', 'ma'], ['み', 'ミ', 'mi'], ['む', 'ム', 'mu'], ['め', 'メ', 'me'], ['も', 'モ', 'mo'],
  ['や', 'ヤ', 'ya'], ['ゆ', 'ユ', 'yu'], ['よ', 'ヨ', 'yo'],
  ['ら', 'ラ', 'ra'], ['り', 'リ', 'ri'], ['る', 'ル', 'ru'], ['れ', 'レ', 're'], ['ろ', 'ロ', 'ro'],
  ['わ', 'ワ', 'wa'], ['を', 'ヲ', 'wo', 'o'], ['ん', 'ン', 'n', 'nn', "n'"],
];

const VOICED = [
  ['が', 'ガ', 'ga'], ['ぎ', 'ギ', 'gi'], ['ぐ', 'グ', 'gu'], ['げ', 'ゲ', 'ge'], ['ご', 'ゴ', 'go'],
  ['ざ', 'ザ', 'za'], ['じ', 'ジ', 'ji', 'zi'], ['ず', 'ズ', 'zu'], ['ぜ', 'ゼ', 'ze'], ['ぞ', 'ゾ', 'zo'],
  ['だ', 'ダ', 'da'], ['ぢ', 'ヂ', 'ji', 'di', 'zi'], ['づ', 'ヅ', 'zu', 'du', 'dzu'], ['で', 'デ', 'de'], ['ど', 'ド', 'do'],
  ['ば', 'バ', 'ba'], ['び', 'ビ', 'bi'], ['ぶ', 'ブ', 'bu'], ['べ', 'ベ', 'be'], ['ぼ', 'ボ', 'bo'],
  ['ぱ', 'パ', 'pa'], ['ぴ', 'ピ', 'pi'], ['ぷ', 'プ', 'pu'], ['ぺ', 'ペ', 'pe'], ['ぽ', 'ポ', 'po'],
];

// Combination sounds: first kana, then the spellings that go in front of a / u / o.
const COMBO_BASES = [
  ['き', 'キ', 'ky'], ['し', 'シ', 'sh', 'sy'], ['ち', 'チ', 'ch', 'ty', 'cy'], ['に', 'ニ', 'ny'],
  ['ひ', 'ヒ', 'hy'], ['み', 'ミ', 'my'], ['り', 'リ', 'ry'], ['ぎ', 'ギ', 'gy'],
  ['じ', 'ジ', 'j', 'zy', 'jy'], ['び', 'ビ', 'by'], ['ぴ', 'ピ', 'py'],
];
const COMBO_ENDINGS = [['ゃ', 'ャ', 'a'], ['ゅ', 'ュ', 'u'], ['ょ', 'ョ', 'o']];
const COMBOS = COMBO_BASES.flatMap(([hira, kata, ...starts]) =>
  COMBO_ENDINGS.map(([smallHira, smallKata, vowel]) =>
    [hira + smallHira, kata + smallKata, ...starts.map((start) => start + vowel)]));

const FOREIGN = [
  ['', 'ヴァ', 'va'], ['', 'ヴィ', 'vi'], ['', 'ヴ', 'vu'], ['', 'ヴェ', 've'], ['', 'ヴォ', 'vo'],
  ['', 'ウィ', 'wi'], ['', 'ウェ', 'we'], ['', 'ウォ', 'wo'],
  ['', 'ファ', 'fa'], ['', 'フィ', 'fi'], ['', 'フェ', 'fe'], ['', 'フォ', 'fo'], ['', 'フュ', 'fyu'],
  ['', 'ティ', 'ti', 'thi'], ['', 'トゥ', 'tu', 'twu'], ['', 'ディ', 'di', 'dhi'], ['', 'ドゥ', 'du', 'dwu'],
  ['', 'デュ', 'dyu', 'dhu'],
  ['', 'シェ', 'she', 'sye'], ['', 'ジェ', 'je', 'zye', 'jye'], ['', 'チェ', 'che', 'tye'],
  ['', 'ツァ', 'tsa'], ['', 'ツェ', 'tse'], ['', 'ツォ', 'tso'],
];

// Rare sounds: understood in words but not asked in the quiz.
const RARE = [
  ['ぢゃ', 'ヂャ', 'ja', 'dya'], ['ぢゅ', 'ヂュ', 'ju', 'dyu'], ['ぢょ', 'ヂョ', 'jo', 'dyo'],
  ['', 'クァ', 'kwa'], ['', 'クィ', 'kwi'], ['', 'クェ', 'kwe'], ['', 'クォ', 'kwo'], ['', 'グァ', 'gwa'],
  ['', 'スィ', 'swi', 'si'], ['', 'ツィ', 'tsi'], ['', 'イェ', 'ye'], ['', 'テュ', 'thu', 'tyu'], ['', 'ヴュ', 'vyu'],
];

function toSounds(group, rows) {
  return rows.map(([hiragana, katakana, romaji, ...others]) =>
    ({ group, hiragana, katakana, romaji, accepted: [romaji, ...others] }));
}

export const SOUNDS = [
  ...toSounds('basic', BASIC),
  ...toSounds('voiced', VOICED),
  ...toSounds('combos', COMBOS),
  ...toSounds('foreign', FOREIGN),
  ...toSounds('rare', RARE),
];

export const GROUPS = [
  { id: 'basic', label: 'Basic (a, ka, sa…)' },
  { id: 'voiced', label: 'Voiced (ga, za, pa…)' },
  { id: 'combos', label: 'Combinations (kya, hya…)' },
  { id: 'foreign', label: 'Foreign sounds (va, fa, ti…) – katakana only' },
];
