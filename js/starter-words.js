// Built-in beginner words for the word quiz: kana, English, and romaji only where the sound differs from the spelling.

const HIRAGANA_WORDS = [
  ['あき', 'autumn'], ['あめ', 'rain'], ['いぬ', 'dog'], ['うみ', 'sea'], ['えき', 'station'], ['おかね', 'money'],
  ['かさ', 'umbrella'], ['かぞく', 'family'], ['きのう', 'yesterday'], ['きょう', 'today'], ['あした', 'tomorrow'],
  ['くるま', 'car'], ['こども', 'child'], ['さかな', 'fish'], ['しごと', 'work'], ['すし', 'sushi'],
  ['せんせい', 'teacher'], ['そら', 'sky'], ['たまご', 'egg'], ['ちち', 'my father'], ['つくえ', 'desk'],
  ['てがみ', 'letter'], ['ともだち', 'friend'], ['なつ', 'summer'], ['にほん', 'Japan'], ['ねこ', 'cat'],
  ['のみもの', 'drink'], ['はな', 'flower'], ['ひと', 'person'], ['ふゆ', 'winter'], ['へや', 'room'],
  ['ほん', 'book'], ['まど', 'window'], ['みず', 'water'], ['むし', 'insect'], ['めがね', 'glasses'],
  ['もの', 'thing'], ['やま', 'mountain'], ['ゆき', 'snow'], ['よる', 'night'], ['りんご', 'apple'],
  ['わたし', 'I, me'], ['がくせい', 'student'], ['ぎんこう', 'bank'], ['ごはん', 'rice, meal'], ['じかん', 'time'],
  ['でんしゃ', 'train'], ['どようび', 'Saturday'], ['ばんごう', 'number'], ['びょういん', 'hospital'],
  ['ぶんぽう', 'grammar'], ['えんぴつ', 'pencil'], ['さんぽ', 'walk'], ['しゃしん', 'photo'], ['しゅくだい', 'homework'],
  ['じしょ', 'dictionary'], ['じゅぎょう', 'class, lesson'], ['おちゃ', 'tea'], ['ちゅうごく', 'China'],
  ['ぎゅうにゅう', 'milk'], ['りょこう', 'trip'], ['りょうり', 'cooking'], ['ひゃく', 'hundred'], ['さんびゃく', 'three hundred'],
  ['きっぷ', 'ticket'], ['きって', 'stamp'], ['ざっし', 'magazine'], ['がっこう', 'school'], ['けっこん', 'marriage'],
  ['にっき', 'diary'], ['おおきい', 'big'], ['ちいさい', 'small'], ['おいしい', 'delicious'], ['あたらしい', 'new'],
  ['たべる', 'to eat'], ['のむ', 'to drink'], ['いく', 'to go'], ['くる', 'to come'], ['みる', 'to see'],
  ['よむ', 'to read'], ['かく', 'to write'], ['はなす', 'to speak'], ['つづく', 'to continue'],
  ['ありがとう', 'thank you'], ['おはよう', 'good morning'],
  ['こんにちは', 'hello', 'konnichiwa'], ['こんばんは', 'good evening', 'konbanwa'],
];

const KATAKANA_WORDS = [
  ['テレビ', 'TV'], ['カメラ', 'camera'], ['ホテル', 'hotel'], ['トイレ', 'toilet'], ['ペン', 'pen'], ['パン', 'bread'],
  ['バス', 'bus'], ['ドア', 'door'], ['ミルク', 'milk'], ['アメリカ', 'America'], ['イギリス', 'UK'], ['レストラン', 'restaurant'],
  ['アイスクリーム', 'ice cream'], ['コーヒー', 'coffee'], ['ケーキ', 'cake'], ['タクシー', 'taxi'], ['ビール', 'beer'],
  ['ノート', 'notebook'], ['スーパー', 'supermarket'], ['デパート', 'department store'], ['コンビニ', 'convenience store'],
  ['エレベーター', 'elevator'], ['スカート', 'skirt'], ['セーター', 'sweater'], ['シャツ', 'shirt'], ['シャワー', 'shower'],
  ['ジュース', 'juice'], ['チョコレート', 'chocolate'], ['ニュース', 'news'], ['コンピューター', 'computer'],
  ['メニュー', 'menu'], ['キャンプ', 'camp'], ['ギャップ', 'gap'], ['ベッド', 'bed'], ['ポケット', 'pocket'],
  ['サッカー', 'football'], ['チケット', 'ticket'], ['スイッチ', 'switch'], ['サンドイッチ', 'sandwich'], ['インターネット', 'internet'],
  ['パーティー', 'party'], ['ディナー', 'dinner'], ['ソフトウェア', 'software'], ['ウィスキー', 'whisky'], ['ウォーター', 'water'],
  ['ファイル', 'file'], ['フィルム', 'film'], ['カフェ', 'café'], ['フォーク', 'fork'], ['スマートフォン', 'smartphone'],
  ['チェック', 'check'], ['シェフ', 'chef'], ['ジェット', 'jet'], ['ヴァイオリン', 'violin'], ['ヴィラ', 'villa'],
  ['ヘリコプター', 'helicopter'], ['エンジン', 'engine'], ['ケーブル', 'cable'], ['センサー', 'sensor'], ['データ', 'data'],
];

export const STARTER_WORDS = [...HIRAGANA_WORDS, ...KATAKANA_WORDS]
  .map(([kana, meaning, romaji = '']) => ({ kana, meaning, romaji }));
