// The words on Tokyo's signs. All of it is invented; no shop, station or street here is
// real. `means` is there so that the wording can be checked by somebody who doesn't read it.
//
// Left out on purpose: snack bars, clubs, lounges and massage (they say hostess bar), mahjong
// and pachinko (gambling), chrysanthemums, willows, crows and 4 and 9 (funerals and bad luck),
// rays of the sun, and animals that are a well-known brand. Ask a reader before adding to these.
//
// up      a tall sign, its letters one above the other
// across  a long sign; `sub` is a second, smaller line
// tenant  one floor of the stack at the edge of a building; | is where its second line starts

const up = (text, means, more) => ({ shape: 'up', text, means, ...more });
const across = (text, means, more) => ({ shape: 'across', text, means, ...more });
const tenant = (words, means, sub) => { const [first, second] = words.split('|'); return { shape: 'tenant', text: first + (second ?? ''), means, ...(sub ? { sub } : {}), ...(second ? { break: [...first].length } : {}) }; };
const shop = (kind, text, sub, means) => ({ shape: 'shop', kind, text, sub, means });

// The small tenants: what they are, and a name for each that is used only once
const NAMED = [
  ['居酒屋', 'izakaya', { さざなみ: 'Ripple', とんぼ: 'Dragonfly', どびん: 'Teapot', こもの: 'Odds and Ends', おかわり: 'Seconds Please', そらまめ: 'Broad Bean', れんこん: 'Lotus Root', やどかり: 'Hermit Crab', まわり道: 'The Long Way Round', ふろしき: 'Wrapping Cloth', いかだ: 'Raft', きまぐれ: 'Whim' }],
  ['喫茶', 'cafe', { つばめ: 'Swallow', こじか: 'Fawn', すみれ: 'Violet', くるみ: 'Walnut', そよかぜ: 'Breeze', らんぷ: 'Oil Lamp', ぶらんこ: 'Swing', あくび: 'Yawn', やまね: 'Dormouse', ゆりかご: 'Cradle', きりさめ: 'Drizzle', ひなた: 'Sunny Side' }],
  ['焼き鳥', 'yakitori', { ひばち: 'Brazier', ちょうちん: 'Paper Lantern', うちわ: 'Round Fan', まんぷく: 'Full Up', いっぷく: 'A Short Rest', やかん: 'Kettle', こがらし: 'Winter Wind' }],
  ['ラーメン', 'ramen', { ごま: 'Sesame', しょうが: 'Ginger', まんげつ: 'Full Moon', もやし: 'Bean Sprouts', すりばち: 'Grinding Bowl', わらじ: 'Straw Sandal', もぐら: 'Mole', くしゃみ: 'Sneeze', だるま: 'Daruma Doll' }],
  ['寿司', 'sushi', { なぎさ: 'Shore', いそべ: 'Rocky Shore', さんばし: 'Pier', わさび: 'Wasabi', みさき: 'Cape', いるか: 'Dolphin', ほかけ: 'Sail' }],
  ['そば処', 'soba', { すいしゃ: 'Water Wheel', あぜみち: 'Path by the Paddies', わらび: 'Bracken', すだち: 'Citrus', せせらぎ: 'Brook', かかし: 'Scarecrow', とうげ: 'Mountain Pass' }],
  ['バー', 'bar', { ほたる: 'Firefly', あまのがわ: 'Milky Way', くらげ: 'Jellyfish', らしんばん: 'Compass', ふくろう: 'Owl', つらら: 'Icicle', かわうそ: 'Otter', ないしょ: 'Secret', はつゆき: 'First Snow', いかり: 'Anchor' }],
  ['カレー', 'curry', { かぼちゃ: 'Pumpkin', ゆうひ: 'Setting Sun', きんかん: 'Kumquat', ざくろ: 'Pomegranate', らっきょう: 'Pickled Shallot' }],
  ['食堂', 'diner', { しゃもじ: 'Rice Paddle', ただいま: 'I\'m Home', おひつ: 'Rice Tub', まないた: 'Chopping Board', すずめ: 'Sparrow', さんま: 'Saury', たけのこ: 'Bamboo Shoot', めだか: 'Little Fish' }],
  ['小料理', 'small dishes', { ゆず: 'Yuzu', すだれ: 'Reed Blind', みずうみ: 'Lake', かすみ: 'Mist', つくし: 'Horsetail Shoot', なずな: 'Shepherd\'s Purse', いずみ: 'Spring' }],
  ['洋食', 'western dishes', { びわ: 'Loquat', とまと: 'Tomato', あひる: 'Duck', まっしゅ: 'Mash' }],
  ['甘味処', 'sweets', { いちじく: 'Fig', あんず: 'Apricot', わたがし: 'Candyfloss', こんぺいとう: 'Star Candy', おてだま: 'Beanbags', しゃぼん玉: 'Soap Bubbles' }],
  ['美容室', 'hair salon', { めじろ: 'White-eye Bird', たんぽぽ: 'Dandelion', あじさい: 'Hydrangea', みつばち: 'Honeybee', にじ: 'Rainbow', てんとう虫: 'Ladybird', かえで: 'Maple' }],
  ['歯科', 'dentist', { りす: 'Squirrel', きつつき: 'Woodpecker', ひよこ: 'Chick', とうもろこし: 'Sweetcorn', ことり: 'Little Bird' }],
  ['整体', 'back and shoulder clinic', { のんびり: 'Easygoing', ほっこり: 'Warm and Cosy', かわせみ: 'Kingfisher', ねこのび: 'Cat Stretch', ゆきどけ: 'Thaw' }],
  ['学習塾', 'cram school', { もみじ: 'Maple Leaf', ひばり: 'Skylark', いちょう: 'Ginkgo', まつぼっくり: 'Pine Cone', けんだま: 'Cup and Ball', すごろく: 'Board Game' }],
  ['診療所', 'clinic', { さくら草: 'Primrose', あさつゆ: 'Morning Dew', まきば: 'Pasture', れんげ草: 'Milk Vetch' }],
  ['古書', 'old books', { ろうそく: 'Candle', かるた: 'Playing Cards', ゆびきり: 'Pinky Promise', あめだま: 'Boiled Sweet' }],
  ['雑貨', 'gifts', { こま: 'Spinning Top', おはじき: 'Glass Counters', てぬぐい: 'Hand Towel', ふうせん: 'Balloon', ひとで: 'Starfish', なわとび: 'Skipping Rope' }],
  ['写真室', 'photo studio', { まばたき: 'Blink', こだま窓: 'Echo Window', にっこり: 'Big Smile' }],
];
const small = NAMED.flatMap(([kind, what, names]) => Object.entries(names).map(([name, means]) => tenant(`${kind}|${name}`, `${means}, ${what}`)));

export const TOKYO_SIGNS = {
  lang: 'ja',
  fonts: [
    '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans CJK JP", "Noto Sans JP", Meiryo, sans-serif',
    '"Hiragino Kaku Gothic ProN", "Hiragino Sans", "Yu Gothic", "Noto Sans CJK JP", Meiryo, sans-serif',
    '"Hiragino Maru Gothic ProN", "Hiragino Sans", "Yu Gothic", "Noto Sans CJK JP", Meiryo, sans-serif',
    '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", "Noto Serif JP", serif',
  ],
  latin: '"Avenir Next", "Futura", "Helvetica Neue", Arial, sans-serif',

  boards: [
    ...small,
    // Along the edges of narrow buildings
    tenant('喫茶|ひだまり', 'Sunny Spot Cafe', 'COFFEE ROOM'), tenant('珈琲|みみずく', 'Horned Owl Coffee'), tenant('純喫茶|レモン', 'Lemon, an old-style cafe', 'SINCE LAST WEEK'), tenant('紅茶|しずく', 'Droplet Tea', 'TEA ROOM'),
    tenant('甘味|あずき', 'Red Bean Sweets'), tenant('おでん|湯気', 'Steaming Oden'), tenant('焼き鳥|のれん', 'Shop Curtain Yakitori', 'CHICKEN SKEWERS'), tenant('串かつ|三角', 'Triangle Fried Skewers'),
    tenant('天ぷら|衣', 'Batter Tempura'), tenant('そば|石うす', 'Millstone Soba'), tenant('うどん|太鼓', 'Drum Udon'), tenant('寿司|まる', 'Round Sushi', 'SUSHI BAR'),
    tenant('釜めし|木べら', 'Wooden Spoon Kettle Rice'), tenant('鉄板焼|こがね', 'Golden Griddle', 'TEPPANYAKI'), tenant('餃子|月光', 'Moonlight Gyoza'), tenant('カレー|南風', 'South Wind Curry', 'CURRY & RICE'),
    tenant('洋食|スプーン', 'Spoon, Western dishes'), tenant('定食|ちゃぶ台', 'Low Table Set Meals'), tenant('居酒屋|あかり', 'Lamplight Izakaya'), tenant('炉端|いろり', 'Hearthside Grill'),
    tenant('海鮮|網元', 'Net Master Seafood', 'SEAFOOD'), tenant('おにぎり|結び', 'Rice balls'), tenant('湯豆腐', 'Simmered tofu'), tenant('バー|月の舟', 'Moon Boat Bar', 'BAR'),
    tenant('バー|琥珀', 'Amber Bar', 'WHISKY'), tenant('ワイン蔵', 'Wine Storehouse', 'WINE CELLAR'), tenant('ジャズ|喫茶', 'Jazz cafe', 'JAZZ ON RECORD'), tenant('ピアノ|教室', 'Piano lessons', 'PIANO'),
    tenant('ギター|教室', 'Guitar lessons'), tenant('英会話', 'English conversation', 'ENGLISH'), tenant('書道|教室', 'Calligraphy class'), tenant('そろばん|塾', 'Abacus school'),
    tenant('料理|教室', 'Cooking class', 'COOKING'), tenant('生け花|教室', 'Flower arranging class'), tenant('囲碁|教室', 'Go lessons'), tenant('将棋|道場', 'Shogi hall'),
    tenant('ダンス|教室', 'Dance lessons', 'DANCE'), tenant('ヨガ|教室', 'Yoga class', 'YOGA'), tenant('学習塾|えんぴつ', 'Pencil Cram School'), tenant('進学塾|こつこつ', 'Step by Step Cram School'),
    tenant('歯科', 'Dentist', 'DENTIST'), tenant('眼科', 'Eye clinic'), tenant('皮膚科', 'Skin clinic'), tenant('耳鼻科', 'Ear and nose clinic'), tenant('内科|小児科', 'Doctor for adults and children'), tenant('動物|病院', 'Vet', 'ANIMAL CLINIC'),
    tenant('美容室|くるり', 'Twirl Hair Salon', 'HAIR'), tenant('理容|いろは', 'ABC Barber'), tenant('ネイル|あめ玉', 'Sweetie Nails', 'NAILS'), tenant('着付け|教室', 'Kimono dressing lessons'),
    tenant('写真館', 'Photo studio', 'PORTRAITS'), tenant('証明|写真', 'Photos for papers'), tenant('古着|ポケット', 'Pocket Old Clothes', 'VINTAGE'), tenant('靴修理', 'Shoe repairs'), tenant('合鍵', 'Keys cut'),
    tenant('時計|修理', 'Watch repairs'), tenant('傘の|専門店', 'Umbrella specialist'), tenant('眼鏡|工房', 'Glasses workshop'), tenant('画材|パレット', 'Palette Art Supplies', 'ART SUPPLIES'), tenant('切手と|コイン', 'Stamps and coins'),
    tenant('古書|しおり', 'Bookmark Old Books'), tenant('まんが|図書室', 'Comics library', 'COMICS'), tenant('模型|倶楽部', 'Model club'), tenant('鉄道|模型', 'Model railways', 'MODEL TRAINS'), tenant('手芸|ボタン', 'Button Handicrafts'),
    tenant('毛糸だま', 'Ball of Wool'), tenant('布地', 'Fabrics'), tenant('帽子屋', 'Hatter', 'HATS'), tenant('カラオケ|音符', 'Musical Note Karaoke', 'SING'), tenant('ボード|ゲーム', 'Board games', 'BOARD GAMES'),
    tenant('卓球場', 'Table tennis hall'), tenant('ビリヤード', 'Billiards', 'BILLIARDS'), tenant('ダーツ', 'Darts', 'DARTS'), tenant('ボウリング', 'Bowling', 'BOWL'), tenant('レコード|専門店', 'Record shop', 'VINYL'),
    tenant('楽器|修理', 'Instrument repairs'), tenant('弦楽器|工房', 'String instrument workshop'), tenant('貸|スタジオ', 'Studio for hire', 'STUDIO'), tenant('小劇場', 'Little theatre', 'THEATRE'), tenant('ミニ|シアター', 'Small cinema', 'CINEMA'),
    tenant('設計|事務所', 'Architects', 'ARCHITECTS'), tenant('税理士', 'Tax accountant'), tenant('翻訳|事務所', 'Translators'), tenant('旅行|案内', 'Travel desk', 'TRAVEL'), tenant('不動産', 'Property agent'),
    tenant('印刷と|製本', 'Printing and binding', 'PRINTING'), tenant('生花店', 'Florist'), tenant('盆栽', 'Bonsai', 'BONSAI'), tenant('観葉|植物', 'House plants'), tenant('熱帯魚', 'Tropical fish', 'AQUARIUMS'),
    tenant('猫|カフェ', 'Cat cafe', 'CATS'), tenant('犬の|美容室', 'Dog grooming'), tenant('パン工房|しっぽ', 'Tail Bakery'), tenant('洋菓子|カカオ', 'Cacao Confectionery', 'CAKES'), tenant('和菓子|うさぎ', 'Rabbit Japanese Sweets'),
    tenant('三色|団子', 'Three-colour dumplings'), tenant('たい焼き', 'Fish-shaped cakes'), tenant('たこ焼き', 'Octopus balls'), tenant('かき氷', 'Shaved ice'), tenant('クレープ', 'Crepes', 'CREPES'), tenant('ラーメン|どんぶり', 'Big Bowl Ramen'),
    tenant('つけ麺|うず', 'Whirl Dipping Noodles'), tenant('焼肉|炭火', 'Charcoal grilled meat'), tenant('中華|食堂', 'Chinese diner'), tenant('タイ|料理', 'Thai food', 'THAI'), tenant('インド|カリー', 'Indian curry'),
    tenant('スペイン|バル', 'Spanish bar', 'TAPAS'), tenant('イタリア|食堂', 'Italian diner', 'TRATTORIA'), tenant('フランス|料理', 'French food', 'BISTRO'), tenant('うなぎ', 'Eel'), tenant('とんかつ', 'Pork cutlets'), tenant('ハンバーグ', 'Hamburg steak'),
    tenant('オムライス', 'Omelette on rice'), tenant('ナポリタン', 'Ketchup spaghetti'), tenant('抹茶', 'Powdered green tea', 'MATCHA'), tenant('整骨院', 'Bone-setter'), tenant('鍼灸院', 'Acupuncture'), tenant('手品|用品', 'Magic tricks', 'MAGIC SHOP'),
    tenant('おもちゃ|修理', 'Toy repairs'), tenant('紙|ひこうき', 'Paper Planes'), tenant('万華鏡', 'Kaleidoscopes'), tenant('オルゴール', 'Music boxes'), tenant('宇宙|食堂', 'Space Diner', 'SPACE DINER'), tenant('夜ふかし|食堂', 'Up Late Diner'),
    tenant('ねこ背|書店', 'Round Shoulders Bookshop'), tenant('絵本の|へや', 'Picture Book Room', 'PICTURE BOOKS'), tenant('星図と|地球儀', 'Star maps and globes'), tenant('昼寝|クッション', 'Afternoon Nap Cushions'), tenant('万年筆', 'Fountain pens'),
    tenant('切り絵', 'Paper cutting'), tenant('陶芸|教室', 'Pottery class'), tenant('落語|教室', 'Comic storytelling lessons'), tenant('太極拳', 'Tai chi'), tenant('水彩画', 'Watercolours'), tenant('編み物', 'Knitting'),

    // Tall ones
    up('カラオケ', 'Karaoke'), up('ラーメン', 'Ramen'), up('居酒屋', 'Izakaya'), up('喫茶店', 'Cafe'), up('焼肉', 'Grilled meat'), up('寿司', 'Sushi'), up('そば', 'Soba'), up('うどん', 'Udon'),
    up('天ぷら', 'Tempura'), up('くすり', 'Medicine', { icon: 'cross' }), up('珈琲', 'Coffee', { icon: 'cup' }), up('ホテル月見草', 'Evening Primrose Hotel'), up('ビジネスホテル', 'Business hotel'), up('映画館', 'Cinema'),
    up('楽器', 'Musical instruments'), up('時計', 'Clocks and watches'), up('めがね', 'Glasses'), up('写真', 'Photographs'), up('古本', 'Old books'), up('電器', 'Electrical goods'), up('文具', 'Stationery'), up('洋服', 'Clothes'),
    up('靴', 'Shoes'), up('かばん', 'Bags'), up('駐車場', 'Car park', { sub: 'P' }), up('餃子', 'Gyoza'), up('串焼き', 'Grilled skewers'), up('おでん', 'Oden stew'), up('定食', 'Set meals'), up('牛丼', 'Beef on rice'),
    up('カレー', 'Curry'), up('銭湯', 'Public bath'), up('旅館', 'Japanese inn'), up('お茶', 'Tea'), up('和菓子', 'Japanese sweets'), up('とうふ', 'Tofu'), up('漬物', 'Pickles'), up('海苔', 'Seaweed'),
    up('鮮魚', 'Fresh fish', { icon: 'fish' }), up('青果', 'Fruit and vegetables'), up('大衆酒場', 'Tavern for everyone'), up('食堂', 'Diner'), up('電球', 'Light bulbs'), up('おもちゃ', 'Toys'), up('模型', 'Models'), up('画廊', 'Gallery'),
    up('陶器', 'Pottery'), up('太鼓', 'Drums'), up('三味線', 'Shamisen'), up('地図', 'Maps'), up('楽譜', 'Sheet music'), up('畳', 'Tatami mats'), up('扇子', 'Folding fans'), up('風鈴', 'Wind chimes'),
    up('ゆかた', 'Summer kimono'), up('下駄', 'Wooden clogs'), up('金物', 'Ironmongery'), up('自転車', 'Bicycles'), up('寝具', 'Bedding'), up('家具', 'Furniture'), up('雑貨', 'Household bits'), up('花火', 'Fireworks'),
    up('駄菓子', 'Penny sweets'), up('甘酒', 'Sweet rice drink'), up('ゲームセンター', 'Games arcade'), up('プラモデル', 'Plastic kits'),

    // Long ones, on roofs and walls
    across('月うさぎ', 'Moon Rabbit', { icon: 'rabbit' }), across('ほうき星カメラ', 'Comet Camera', { sub: 'COMET CAMERA' }), across('風見鶏ビル', 'Weathercock Building'), across('綿雲ホテル', 'Cotton Cloud Hotel', { sub: 'COTTON CLOUD HOTEL' }),
    across('夜空ミュージック', 'Night Sky Music', { sub: 'NIGHT SKY MUSIC' }), across('七色フィルム', 'Seven Colour Film', { sub: 'SEVEN COLOUR FILM' }), across('くじら海運', 'Whale Shipping', { icon: 'waves' }), across('みかん運輸', 'Tangerine Transport', { sub: 'TANGERINE TRANSPORT' }),
    across('ペンギン製氷', 'Penguin Ice Makers', { sub: 'PENGUIN ICE' }), across('こぐま牛乳', 'Little Bear Milk', { sub: 'LITTLE BEAR MILK' }), across('かたつむり文具', 'Snail Stationery'), across('らくだ寝具', 'Camel Bedding', { sub: 'CAMEL BEDS' }),
    across('ラッコ石けん', 'Sea Otter Soap', { sub: 'SEA OTTER SOAP' }), across('はりねずみ楽器', 'Hedgehog Instruments'), across('雪だるま冷房', 'Snowman Cooling', { sub: 'SNOWMAN COOLING' }), across('ひつじ毛糸', 'Sheep Wool', { sub: 'SHEEP YARN' }),
    across('かえる傘店', 'Frog Umbrellas'), across('流れ星ソーダ', 'Shooting Star Soda', { icon: 'star' }), across('朝焼けコーヒー', 'Red Dawn Coffee', { icon: 'cup' }), across('北風アイス', 'North Wind Ices', { sub: 'NORTH WIND ICES' }),
    across('気球旅行社', 'Balloon Travel', { sub: 'BALLOON TRAVEL' }), across('灯台ラジオ', 'Lighthouse Radio', { icon: 'rings' }), across('電波堂', 'House of Radio Waves', { icon: 'bars' }), across('ねじまき時計', 'Wind-up Clocks', { sub: 'WIND-UP CLOCKS' }),
    across('竹とんぼ模型', 'Bamboo Copter Models'), across('木かげ書房', 'Tree Shade Books', { sub: 'TREE SHADE BOOKS' }), across('真珠めがね', 'Pearl Glasses', { sub: 'PEARL GLASSES' }), across('かもめ旅客船', 'Seagull Passenger Boats', { sub: 'SEAGULL FERRIES' }),
    across('土曜劇場', 'Saturday Theatre', { sub: 'SATURDAY THEATRE' }), across('波音レコード', 'Sound of Waves Records', { sub: 'SOUND OF WAVES' }), across('ぶどう座', 'Grape Theatre'), across('どんぐり玩具', 'Acorn Toys', { sub: 'ACORN TOYS' }),
    across('歯車工業', 'Cogwheel Industries'), across('ねこ舌スープ', 'Cat Tongue Soup (for those who can\'t take it hot)', { icon: 'bowl' }), across('湯たんぽ本舗', 'House of Hot Water Bottles'), across('三日月ミシン', 'Crescent Sewing Machines', { icon: 'moon' }),
    across('ころころ鉛筆', 'Rolling Pencils'), across('びっくり箱', 'Jack-in-the-box', { sub: 'JACK IN THE BOX TOYS' }), across('入道雲電機', 'Thundercloud Electric', { sub: 'THUNDERCLOUD ELECTRIC' }), across('かばの歯みがき', 'Hippo Toothpaste', { sub: 'HIPPO TOOTHPASTE' }),
    across('うたたね枕', 'Doze Pillows'), across('ひまわり油', 'Sunflower Oil', { sub: 'SUNFLOWER OIL' }), across('空色ペイント', 'Sky Colour Paint', { sub: 'SKY BLUE PAINT' }), across('銀河天文台', 'Galaxy Observatory', { icon: 'star' }),
    across('かくれんぼ', 'Hide and Seek', { sub: 'HIDE & SEEK' }), across('よりみち', 'Going the Long Way Home'), across('KARAOKE', '', { sub: '歌いほうだい', subMeans: 'Sing as much as you like' }), across('RAMEN', '', { sub: '大盛り無料', subMeans: 'Large helpings at no extra cost' }),
    across('GAME', '', { sub: 'ゲーム館', subMeans: 'Games hall' }), across('HOTEL', '', { sub: '朝食つき', subMeans: 'Breakfast included' }), across('CAMERAS', '', { sub: '写真機', subMeans: 'Cameras' }), across('BOOKS', '', { sub: '本と雑誌', subMeans: 'Books and magazines' }),
    across('LIVE MUSIC', '', { sub: '生演奏', subMeans: 'Played live' }), across('SHOES', '', { sub: '靴専門', subMeans: 'Shoe specialists' }), across('TOYS', '', { sub: '玩具', subMeans: 'Toys' }), across('GALLERY', '', { sub: '美術', subMeans: 'Art' }),
    across('24H', '', { sub: '年中無休', subMeans: 'Open all year round' }), across('OPEN', '', { icon: 'arrow' }),
  ],

  shops: [
    shop('izakaya', 'のれん三枚', 'THREE CURTAINS', 'Three Curtains'), shop('izakaya', '酒場ほろり', 'TAVERN', 'Misty-eyed Tavern'), shop('izakaya', 'とっくり酒場', 'SAKE & BITES', 'Sake Flask Tavern'), shop('izakaya', '串焼きけむり', 'SKEWERS', 'Smoky Skewers'),
    shop('izakaya', '立ち飲み樽', 'STANDING BAR', 'Barrel Standing Bar'), shop('izakaya', '煮込み鍋', 'STEW POT', 'Stew Pot'), shop('izakaya', '小料理おたま', 'LADLE KITCHEN', 'Ladle, small dishes'), shop('izakaya', 'ほたて網焼き', 'GRILLED SCALLOPS', 'Grilled scallops'),
    shop('izakaya', '焼き鳥横丁', 'YAKITORI ALLEY', 'Yakitori Alley'), shop('izakaya', '炭火と月', 'COALS & MOON', 'Coals and Moon'), shop('izakaya', '枝豆亭', 'GREEN SOYBEANS', 'House of Green Soybeans'), shop('izakaya', 'だし巻き屋', 'ROLLED OMELETTE', 'The rolled omelette shop'),
    shop('ramen', '湯気ラーメン', 'STEAMY RAMEN', 'Steamy Ramen'), shop('ramen', '味噌ラーメン', 'MISO RAMEN', 'Miso ramen'), shop('ramen', '手打ちうどん', 'HAND-MADE UDON', 'Hand-made udon'), shop('ramen', '立ち食いそば', 'STAND & SLURP SOBA', 'Soba eaten standing up'),
    shop('ramen', '天丼どころ', 'TEMPURA BOWLS', 'The place for tempura on rice'), shop('ramen', 'どんぶり飯', 'RICE BOWLS', 'Big bowls of rice'), shop('ramen', '三日月餃子', 'CRESCENT GYOZA', 'Crescent Gyoza'), shop('ramen', 'とんこつ麺', 'PORK BONE NOODLES', 'Pork bone noodles'),
    shop('ramen', '回転寿司', 'SUSHI ON A BELT', 'Sushi on a belt'), shop('ramen', 'カレーなべ', 'CURRY POT', 'Curry Pot'), shop('ramen', '冷やし中華', 'COLD NOODLES', 'Cold Chinese-style noodles'), shop('ramen', '塩ラーメン', 'SALT RAMEN', 'Salt ramen'),
    shop('fruit', 'やおや人参', 'CARROT GREENGROCER', 'Carrot Greengrocer'), shop('fruit', 'くだもの屋', 'FRUIT', 'The fruit shop'), shop('fruit', '朝どれ野菜', 'PICKED THIS MORNING', 'Vegetables picked this morning'), shop('fruit', 'みかん箱', 'TANGERINE CRATE', 'Tangerine Crate'),
    shop('konbini', 'よるねこマート', 'NIGHT CAT MART', 'Night Cat Mart'), shop('konbini', 'ほしぞらストア', 'STARRY SKY STORE', 'Starry Sky Store'), shop('konbini', 'こんばんは商店', 'GOOD EVENING STORE', 'Good Evening Store'), shop('konbini', 'おむすびマート', 'RICE BALL MART', 'Rice Ball Mart'),
    shop('konbini', 'かどのストア', 'CORNER STORE', 'The store on the corner'), shop('konbini', 'ねぼすけマート', 'SLEEPYHEAD MART', 'Sleepyhead Mart'), shop('konbini', 'まんまるマート', 'FULL CIRCLE MART', 'Perfectly Round Mart'), shop('konbini', 'おかえりストア', 'WELCOME HOME STORE', 'Welcome Home Store'),
    shop('konbini', 'よふかしマート', 'STAY UP LATE MART', 'Stay Up Late Mart'), shop('konbini', 'ひとやすみ', 'TAKE A BREAK STORE', 'Take a Break'),
    shop('arcade', 'ゲームの森', 'GAME FOREST', 'Game Forest'), shop('arcade', 'クレーンゲーム', 'CRANE GAMES', 'Crane games'), shop('arcade', 'あそびの城', 'PLAY CASTLE', 'Play Castle'), shop('arcade', 'ピコピコ館', 'BLEEP BLOOP HALL', 'Bleep Bloop Hall'),
    shop('arcade', 'ぬいぐるみ', 'SOFT TOYS TO WIN', 'Soft toys'),
    shop('drugstore', 'くすりの小箱', 'MEDICINE BOX', 'Little Medicine Box'), shop('drugstore', '薬局かりん', 'QUINCE PHARMACY', 'Quince Pharmacy'), shop('drugstore', '薬と化粧品', 'DRUGSTORE', 'Medicines and cosmetics'), shop('drugstore', 'のど飴薬局', 'COUGH DROP PHARMACY', 'Cough Drop Pharmacy'),
    shop('electrics', '電球と電池', 'BULBS & BATTERIES', 'Light bulbs and batteries'), shop('electrics', 'ラジオ部品', 'RADIO PARTS', 'Radio parts'), shop('electrics', 'カメラの瞳', 'CAMERA EYE', 'Eye of the Camera'), shop('electrics', 'テレビ修理', 'TV REPAIRS', 'Televisions repaired'),
    shop('electrics', '中古ゲーム機', 'OLD CONSOLES', 'Second-hand games consoles'),
    shop('clothes', '古着ゆうやけ', 'SUNSET VINTAGE', 'Sunset Old Clothes'), shop('clothes', 'くつした専門', 'SOCKS ONLY', 'Sock specialists'), shop('clothes', '呉服あさがお', 'MORNING GLORY KIMONO', 'Morning Glory Kimono'), shop('clothes', 'ジーンズ蔵', 'JEANS STOREHOUSE', 'Jeans Storehouse'),
    shop('clothes', '手袋と襟巻', 'GLOVES & SCARVES', 'Gloves and scarves'), shop('clothes', 'パジャマ店', 'PYJAMAS', 'The pyjama shop'),
    shop('books', '本の虫', 'BOOKWORM', 'Bookworm'), shop('books', '漫画の山', 'MOUNTAIN OF COMICS', 'Mountain of Comics'), shop('books', '地図と旅', 'MAPS & JOURNEYS', 'Maps and journeys'), shop('books', 'レコードの溝', 'THE GROOVE', 'The Record\'s Groove'),
    shop('books', '紙と鉛筆', 'PAPER & PENCILS', 'Paper and pencils'), shop('books', '古地図堂', 'OLD MAPS', 'House of Old Maps'),
    shop('laundry', 'コインランドリー', 'COIN LAUNDRY', 'Coin laundry'), shop('laundry', 'あわあわ洗濯', 'BUBBLY LAUNDRY', 'Bubbly Laundry'), shop('laundry', '洗濯日和', 'FINE DAY FOR WASHING', 'Fine Day for Washing'),
    shop('bakery', 'パンの耳', 'CRUSTS BAKERY', 'Crusts Bakery'), shop('bakery', 'あんぱん堂', 'BEAN PASTE BUNS', 'House of Bean Paste Buns'), shop('bakery', 'メロンパン', 'MELON BREAD', 'Melon bread'), shop('bakery', '夜明けのパン', 'DAYBREAK BREAD', 'Daybreak Bread'), shop('bakery', 'どら焼き', 'PANCAKE SANDWICHES', 'Bean paste pancakes'),
    shop('barber', '床屋くるくる', 'ROUND & ROUND BARBER', 'Round and Round Barber'), shop('barber', '理髪はさみ', 'SCISSORS BARBER', 'Scissors Barber'), shop('barber', '前髪専門', 'FRINGES ONLY', 'Fringe specialists'),
    shop('cafe', '窓ぎわ喫茶', 'WINDOW SEAT CAFE', 'Window Seat Cafe'), shop('cafe', '珈琲豆挽', 'FRESH GROUND COFFEE', 'Ground coffee beans'), shop('cafe', '喫茶プリン', 'CUSTARD CAFE', 'Custard Cafe'), shop('cafe', 'ミルクホール', 'MILK HALL', 'Milk hall, an old kind of cafe'),
    shop('cafe', '珈琲ゆっくり', 'SLOW COFFEE', 'Slow Coffee'), shop('cafe', '雨やどり', 'OUT OF THE RAIN', 'Out of the Rain'), shop('cafe', '厚切りトースト', 'THICK TOAST', 'Thick toast'),
    shop('flowers', '花屋つぼみ', 'BUD FLORIST', 'Bud Florist'), shop('flowers', '鉢植え', 'POTTED PLANTS', 'Potted plants'), shop('flowers', '花束', 'BOUQUETS', 'Bouquets'), shop('flowers', '苔玉と水草', 'MOSS & WATER PLANTS', 'Moss balls and water plants'),
  ],

  drawings: ['bowl', 'cup', 'fish', 'star', 'rabbit', 'waves', 'moon', 'cross', 'rings', 'bars'],

  streets: [
    ['かざぐるま通り', 'PINWHEEL ST.', 'Pinwheel Street'], ['木もれび通り', 'DAPPLED LIGHT ST.', 'Dappled Light Street'], ['石だたみ小路', 'COBBLE LANE', 'Cobble Lane'], ['縁側通り', 'VERANDA ST.', 'Veranda Street'],
    ['丸太橋通り', 'LOG BRIDGE ST.', 'Log Bridge Street'], ['水たまり横丁', 'PUDDLE ALLEY', 'Puddle Alley'], ['竹馬坂', 'STILTS HILL', 'Stilts Hill'], ['糸電話通り', 'STRING TELEPHONE ST.', 'String Telephone Street'],
  ],
  directions: [
    ['海辺', 'SEASIDE', 'Seaside'], ['遊園地', 'FUNFAIR', 'Funfair'], ['灯台', 'LIGHTHOUSE', 'Lighthouse'], ['大時計前', 'BIG CLOCK', 'In front of the big clock'],
  ],
  station: ['綿雲駅', 'WATAGUMO STATION', 'Cotton Cloud Station'],
};
