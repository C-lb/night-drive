// What the signs of Hong Kong say. All shops, streets and places are invented.
// `means` is there so that the wording can be checked by somebody who doesn't read it.
//
// Some harmless words have a second meaning in Cantonese: goldfish tanks, tea rooms, fish
// balls and the like. Paper lanterns, boats and cranes belong to funerals, owls are a bad
// omen, and umbrellas and raincoats have been signs of protest. Ask a speaker before adding to these.
//
// up      a tall sign, its characters one above the other
// across  a long sign; `sub` is a second, smaller line
// shop    the board over a shop front, with the kind of shop behind the glass
// icon    a drawing in tubes, from ICONS in signAtlas.js

const up = (text, means, more) => ({ shape: 'up', text, means, ...more });
const across = (text, means, more) => ({ shape: 'across', text, means, ...more });
const shop = (kind, text, sub, means) => ({ shape: 'shop', kind, text, sub, means });

export const HONG_KONG_SIGNS = {
  fonts: [
    '"Weibei TC", "Kaiti TC", "BiauKaiTC", "Songti TC", serif', '"PingFang HK", "PingFang TC", "Heiti TC", sans-serif',
    '"Songti TC", "LiSong Pro", "PingFang HK", serif', '"Yuanti TC", "PingFang HK", "Heiti TC", sans-serif',
  ],
  latin: '"Futura", "Avenir Next Condensed", "Helvetica Neue", sans-serif',

  boards: [
    up('月兔冰室', 'Moon Rabbit Ice Room (a cafe)'), up('紙鳶酒樓', 'Paper Kite Restaurant'), up('雨燕旅館', 'Swift Guesthouse'),
    up('夜鷺海鮮', 'Night Heron Seafood'), up('竹影茶莊', 'Bamboo Shadow Tea Shop'), up('雲吞麵', 'Wonton noodles'),
    up('涼茶', 'Herbal tea'), up('大海螺火鍋', 'Big Conch Hot Pot'), up('燒味飯店', 'Roast meat restaurant'), up('麻雀耍樂', 'Mahjong for fun'),
    up('滿月餅家', 'Full Moon Bakery'), up('跌打中醫', 'Bone-setter and Chinese medicine'), up('星塵影院', 'Stardust Cinema'), up('小舟粥麵', 'Little Boat Congee and Noodles'),
    up('鐘錶', 'Clocks and watches'), up('眼鏡', 'Glasses'), up('木船書店', 'Wooden Boat Bookshop'), up('參茸海味', 'Ginseng, antler and dried seafood'),
    up('綠豆糖水', 'Mung Bean Sweet Soups'), up('風箏琴行', 'Kite Piano Shop'), up('理髮', 'Haircuts'), up('通宵營業', 'Open all night'), up('橙樹酒店', 'Orange Tree Hotel'),
    up('押', 'Pawn', { icon: 'pawn' }), up('藥', 'Medicine', { icon: 'cross' }), up('雲梯點心', 'Cloud Ladder Dim Sum'), up('時裝', 'Fashion'), up('泊車', 'Parking', { sub: 'P' }),
    up('桌球', 'Snooker'), up('唱片', 'Records'),
    up('豆漿油條', 'Soy milk and fried dough'), up('牛腩粉麵', 'Beef brisket noodles'), up('煲仔飯', 'Claypot rice'), up('腸粉', 'Rice rolls'), up('牛丸河粉', 'Beef ball rice noodles'),
    up('蛋撻', 'Egg tarts'), up('奶茶', 'Milk tea'), up('鮮果汁', 'Fresh fruit juice'), up('鮮花', 'Fresh flowers'), up('配鎖匙', 'Keys cut'), up('修錶', 'Watch repairs'),
    up('改衣', 'Clothes altered'), up('皮鞋', 'Leather shoes'), up('文具', 'Stationery'), up('玩具', 'Toys'), up('樂器', 'Musical instruments'), up('涼果', 'Preserved fruit'),
    up('茶樓', 'Tea house'), up('芝麻糊', 'Sesame sweet soup'), up('熱帶魚', 'Tropical fish'), up('影印', 'Photocopies'), up('雪糕', 'Ice cream'), up('地庫桌遊', 'Board games in the basement'), up('棉被', 'Quilts'),
    up('湯圓', 'Sweet rice dumplings'), up('牛角包', 'Croissants'), up('鈕扣', 'Buttons'), up('毛線', 'Knitting wool'), up('郵票', 'Stamps for collectors'), up('單車', 'Bicycles'), up('風扇', 'Electric fans'),
    up('相框', 'Picture frames'), up('竹蓆', 'Bamboo mats'), up('象棋', 'Chinese chess'), up('陶瓷', 'Ceramics'), up('盆栽', 'Potted plants'), up('芋圓', 'Taro balls'), up('炒栗子', 'Roast chestnuts'),
    up('蘿蔔糕', 'Radish cake'), up('楊枝甘露', 'Mango, pomelo and sago'), up('毛巾', 'Towels'), up('水晶燈', 'Chandeliers'), up('望遠鏡', 'Telescopes'), up('手信', 'Gifts to take home'),
    up('棉花糖', 'Candyfloss'), up('窩夫', 'Waffles'), up('餅乾', 'Biscuits'), up('蜂蜜', 'Honey'), up('地圖', 'Maps'), up('口琴', 'Harmonicas'), up('鋼筆', 'Fountain pens'),
    up('拖鞋', 'Slippers'), up('枱燈', 'Desk lamps'), up('花瓶', 'Vases'), up('紅茶', 'Black tea'), up('水彩', 'Watercolours'),

    across('銀魚海鮮酒家', 'Silver Fish Seafood Restaurant', { sub: 'SILVERFISH SEAFOOD' }), across('大帆船', 'Big Sailing Ship', { sub: 'SAILING SHIP' }),
    across('月兔', 'Moon Rabbit', { icon: 'rabbit' }), across('麵', 'Noodles', { icon: 'bowl' }), across('唱到天光', 'Sing until dawn', { sub: 'KARAOKE' }),
    across('北斗宵夜', 'Big Dipper Late Supper', { sub: 'LATE SUPPER' }), across('枕頭大王', 'Pillow King'), across('山貓電器', 'Wildcat Electrics', { sub: 'ELECTRICS' }),
    across('海螺', 'Conch', { icon: 'fish' }), across('冰室', 'Ice room (a cafe)', { icon: 'cup' }), across('滿天星珠寶', 'Sky Full of Stars Jewellery', { icon: 'star' }),
    across('甜品', 'Desserts', { sub: 'DESSERTS' }), across('夜市', 'Night market', { icon: 'arrow' }), across('雀館', 'Mahjong parlour', { icon: 'tile' }),
    across('HOTEL', '', { sub: '橙樹酒店', subMeans: 'Orange Tree Hotel' }), across('NOODLES', '', { sub: '粉麵', subMeans: 'Rice and wheat noodles' }),
    across('TAILOR', '', { sub: '裁縫', subMeans: 'Tailor' }), across('CINEMA', '', { sub: '星塵影院', subMeans: 'Stardust Cinema' }), across('OPEN', '', { icon: 'arrow' }),
    across('粥', 'Congee', { icon: 'bowl' }), across('大押', 'Pawnshop', { icon: 'pawn' }), across('月色', 'Moonlight', { icon: 'moon' }),
    across('燈塔餐廳', 'Lighthouse Diner', { sub: 'LIGHTHOUSE DINER' }), across('鉛筆文具', 'Pencil Stationery', { sub: 'STATIONERY' }), across('火鍋', 'Hot pot', { icon: 'bowl' }),
    across('鮮魚', 'Fresh fish', { icon: 'fish' }), across('點心', 'Dim sum', { sub: 'DIM SUM' }), across('燒鵝', 'Roast goose'), across('茶', 'Tea', { icon: 'cup' }), across('糖水舖', 'Sweet soup shop'),
    across('咖啡', 'Coffee', { icon: 'cup' }), across('RECORDS', '', { sub: '唱片', subMeans: 'Records' }), across('WATCHES', '', { sub: '鐘錶', subMeans: 'Clocks and watches' }),
    across('CAMERAS', '', { sub: '攝影器材', subMeans: 'Camera equipment' }), across('BOOKS', '', { sub: '書店', subMeans: 'Bookshop' }), across('DUMPLINGS', '', { sub: '餃子', subMeans: 'Dumplings' }),
    across('BILLIARDS', '', { sub: '桌球', subMeans: 'Billiards' }), across('LAUNDRY', '', { sub: '洗衣', subMeans: 'Laundry' }), across('棋館', 'Chess club', { sub: 'CHESS' }),
    across('彗星戲院', 'Comet Picture House', { sub: 'COMET' }), across('背包旅館', 'Backpack Guesthouse', { sub: 'BACKPACK INN' }), across('鋼琴酒吧', 'Piano Bar', { sub: 'PIANO BAR' }),
    across('爵士樂', 'Jazz', { sub: 'LIVE JAZZ' }), across('踢躂舞', 'Tap dancing', { icon: 'star' }), across('遊戲機', 'Arcade games', { sub: 'ARCADE' }), across('窗簾布藝', 'Curtains and soft furnishings'),
    across('傢俬', 'Furniture', { sub: 'FURNITURE' }), across('地氈', 'Carpets'), across('燈飾', 'Lamps', { sub: 'LIGHTS' }), across('水族館', 'Aquarium', { sub: 'AQUARIUM' }),
    across('豆腐花', 'Tofu pudding'), across('藥材', 'Medicinal herbs', { icon: 'cross' }), across('竹葉茶行', 'Bamboo Leaf Tea Merchant', { sub: 'BAMBOO LEAF TEA' }), across('宇宙理髮', 'Cosmic Barber', { sub: 'COSMIC BARBER' }),
    across('文房四寶', 'Brushes, ink, paper and inkstones', { sub: 'CALLIGRAPHY' }), across('模型飛機', 'Model aeroplanes', { sub: 'MODEL PLANES' }), across('PIANOS', '', { sub: '鋼琴', subMeans: 'Pianos' }),
    across('拼圖', 'Jigsaws', { sub: 'JIGSAWS' }), across('天文館', 'Planetarium', { sub: 'PLANETARIUM' }), across('保齡球', 'Bowling', { sub: 'BOWLING' }),
    across('溜冰場', 'Ice rink', { sub: 'ICE RINK' }), across('乒乓球', 'Table tennis', { sub: 'TABLE TENNIS' }), across('FLOWERS', '', { sub: '花店', subMeans: 'Florist' }),
    across('BAKERY', '', { sub: '麵包', subMeans: 'Bread' }), across('BICYCLES', '', { sub: '單車', subMeans: 'Bicycles' }), across('TOYS', '', { sub: '玩具', subMeans: 'Toys' }),
    across('瓷器', 'Porcelain', { sub: 'PORCELAIN' }), across('圖書館', 'Library', { sub: 'LIBRARY' }), across('烏冬', 'Udon noodles', { icon: 'bowl' }),
    across('咖喱', 'Curry', { icon: 'bowl' }), across('米線', 'Rice vermicelli', { icon: 'bowl' }), across('豆漿', 'Soy milk', { icon: 'cup' }),
    across('檸檬茶', 'Lemon tea', { icon: 'cup' }), across('流星', 'Shooting star', { icon: 'star' }), across('魚湯', 'Fish soup', { icon: 'fish' }),
    across('晚安書店', 'Good Night Bookshop', { sub: 'GOOD NIGHT BOOKS' }), across('GALLERY', '', { sub: '畫廊', subMeans: 'Gallery' }), across('UDON', '', { sub: '烏冬', subMeans: 'Udon noodles' }),
    across('地球儀', 'Globes', { sub: 'GLOBES' }), across('音樂盒', 'Music boxes', { sub: 'MUSIC BOXES' }), across('咖啡豆', 'Coffee beans', { sub: 'COFFEE BEANS' }), across('早餐', 'Breakfast', { sub: 'BREAKFAST' }),
    across('天台花園', 'Rooftop Garden', { sub: 'ROOFTOP GARDEN' }), across('玻璃工房', 'Glass Studio', { sub: 'GLASS STUDIO' }), across('小提琴', 'Violins', { sub: 'VIOLINS' }), across('積木', 'Building blocks', { icon: 'star' }),
  ],

  shops: [
    shop('cafe', '月兔冰室', 'MOON RABBIT CAFE', 'Moon Rabbit Ice Room (a cafe)'), shop('cafe', '半日茶餐廳', 'HALF DAY CAFE', 'Half Day Tea Restaurant'),
    shop('roast', '阿福燒味', 'ROAST MEATS', 'Lucky Roast Meats'), shop('noodles', '小舟粥麵', 'CONGEE & NOODLES', 'Little Boat Congee and Noodles'),
    shop('noodles', '三碗麵家', 'THREE BOWLS', 'Three Bowls Noodles'), shop('pharmacy', '青竹藥房', 'DISPENSARY', 'Green Bamboo Pharmacy'),
    shop('pharmacy', '苦茶中藥', 'HERBAL MEDICINE', 'Bitter Tea Chinese Medicine'), shop('grocer', '海味雜貨', 'DRIED SEAFOOD', 'Dried seafood and groceries'),
    shop('fruit', '新鮮水果', 'FRESH FRUIT', 'Fresh fruit'), shop('fruit', '石榴果欄', 'FRUIT STALL', 'Pomegranate Fruit Stall'),
    shop('store', '夜貓便利店', 'NIGHT CAT STORE', 'Night Cat Convenience Store'), shop('store', '拐角士多', 'CORNER STORE', 'Corner Store'),
    shop('electrics', '山貓電器', 'ELECTRICS', 'Wildcat Electrics'), shop('electrics', '光影攝影器材', 'CAMERAS', 'Light and Shadow Camera Equipment'),
    shop('jewel', '滿天星珠寶', 'JEWELLERY', 'Sky Full of Stars Jewellery'), shop('jewel', '正點鐘錶', 'WATCHES', 'On Time Clocks and Watches'),
    shop('clothes', '布衣時裝', 'FASHION', 'Plain Clothes Fashion'), shop('clothes', '針線裁縫', 'TAILOR', 'Needle and Thread Tailor'),
    shop('books', '木船書店', 'BOOKS', 'Wooden Boat Bookshop'), shop('books', '唱片與海報', 'RECORDS', 'Records and posters'),
    shop('laundry', '白雲洗衣', 'LAUNDRY', 'White Cloud Laundry'), shop('hardware', '五金電料', 'HARDWARE', 'Hardware and electrical supplies'),
    shop('bakery', '滿月餅家', 'BAKERY', 'Full Moon Bakery'), shop('barber', '街角理髮', 'BARBER', 'Street Corner Barber'),
    shop('cafe', '燈塔咖啡', 'LIGHTHOUSE COFFEE', 'Lighthouse Coffee'), shop('cafe', '雨天奶茶', 'RAINY DAY MILK TEA', 'Rainy Day Milk Tea'), shop('roast', '脆皮燒鵝', 'ROAST GOOSE', 'Crispy roast goose'),
    shop('noodles', '半夜雲吞', 'MIDNIGHT WONTON', 'Midnight Wonton'), shop('noodles', '手拉麵', 'HAND PULLED NOODLES', 'Hand-pulled noodles'), shop('pharmacy', '紅豆藥房', 'PHARMACY', 'Red Bean Pharmacy'),
    shop('grocer', '米糧油鹽', 'RICE & OIL', 'Rice, grain, oil and salt'), shop('grocer', '茶葉罐', 'TEA LEAVES', 'The Tea Caddy'), shop('fruit', '夏日果汁', 'JUICE', 'Summer Juice'),
    shop('store', '樓下士多', 'DOWNSTAIRS STORE', 'Downstairs Store'), shop('electrics', '修理電視', 'TV REPAIRS', 'Televisions repaired'), shop('electrics', '燈泡電筒', 'BULBS & TORCHES', 'Light bulbs and torches'),
    shop('jewel', '銀月首飾', 'SILVER', 'Silver Moon Trinkets'), shop('clothes', '襪子手套', 'SOCKS & GLOVES', 'Socks and gloves'), shop('clothes', '圍巾專門店', 'SCARVES', 'The Scarf Shop'),
    shop('books', '舊漫畫', 'OLD COMICS', 'Old comics'), shop('laundry', '藍襪洗衣', 'BLUE SOCK LAUNDRY', 'Blue Sock Laundry'), shop('hardware', '油漆梯子', 'PAINT & LADDERS', 'Paint and ladders'),
    shop('bakery', '熱麵包', 'HOT BREAD', 'Hot bread'), shop('barber', '三分鐘剪髮', '3 MINUTE CUTS', 'Three Minute Haircuts'),
    shop('cafe', '窗邊咖啡', 'WINDOW SEAT COFFEE', 'Window Seat Coffee'), shop('cafe', '晨光冰室', 'MORNING CAFE', 'Morning Light Ice Room (a cafe)'), shop('noodles', '長壽麵', 'LONG NOODLES', 'Long noodles, eaten on birthdays'),
    shop('noodles', '番茄湯麵', 'TOMATO NOODLES', 'Tomato soup noodles'), shop('noodles', '花生粥店', 'PEANUT CONGEE', 'Peanut Congee'), shop('pharmacy', '薄荷藥房', 'MINT PHARMACY', 'Mint Pharmacy'),
    shop('grocer', '豆子雜糧', 'BEANS & GRAINS', 'Beans and grains'), shop('grocer', '醬油舖', 'SOY SAUCE', 'The soy sauce shop'), shop('fruit', '檸檬樹', 'LEMON TREE', 'Lemon Tree (fruit)'),
    shop('fruit', '一籃橙', 'A BASKET OF ORANGES', 'A basket of oranges'), shop('store', '星期日士多', 'SUNDAY STORE', 'Sunday Store'), shop('store', '九點士多', 'NINE O\'CLOCK STORE', 'Nine o\'clock Store'),
    shop('electrics', '舊收音機', 'OLD RADIOS', 'Old radios'), shop('electrics', '電池耳機', 'BATTERIES & HEADPHONES', 'Batteries and headphones'), shop('jewel', '沙漏鐘錶', 'HOURGLASS CLOCKS', 'Hourglass Clocks'),
    shop('clothes', '毛衣店', 'KNITWEAR', 'The jumper shop'), shop('clothes', '鈕扣布料', 'BUTTONS & CLOTH', 'Buttons and cloth'), shop('books', '毛毯書店', 'BLANKET BOOKS', 'Blanket Bookshop'),
    shop('books', '明信片', 'POSTCARDS', 'Postcards'), shop('laundry', '晴天洗衣', 'SUNNY LAUNDRY', 'Sunny Laundry'), shop('hardware', '螺絲釘', 'NUTS & BOLTS', 'Nuts and bolts'),
    shop('hardware', '水管工具', 'PIPES & TOOLS', 'Pipes and tools'), shop('bakery', '葡萄乾包', 'RAISIN BREAD', 'Raisin bread'), shop('barber', '剪刀理髮', 'SCISSORS BARBER', 'Scissors Barber'),
    shop('roast', '炭火燒味', 'CHARCOAL ROAST', 'Charcoal Roast Meats'),
    shop('cafe', '海風咖啡', 'SEA BREEZE COFFEE', 'Sea Breeze Coffee'), shop('bakery', '牛油曲奇', 'BUTTER COOKIES', 'Butter cookies'), shop('grocer', '蜜糖果醬', 'HONEY & JAM', 'Honey and jam'),
    shop('store', '橋頭士多', 'BRIDGE STORE', 'The store by the bridge'), shop('noodles', '清湯牛腩', 'BEEF BRISKET SOUP', 'Beef brisket in clear soup'), shop('books', '地圖書店', 'MAPS & BOOKS', 'Maps and books'),
    shop('hardware', '門鎖把手', 'LOCKS & HANDLES', 'Locks and door handles'), shop('clothes', '睡衣店', 'PYJAMAS', 'The pyjama shop'), shop('electrics', '電風扇', 'FANS', 'Electric fans'),
    shop('laundry', '乾濕洗衣', 'WASH & DRY', 'Washing and drying'), shop('pharmacy', '甘草藥房', 'LIQUORICE PHARMACY', 'Liquorice Root Pharmacy'), shop('fruit', '士多啤梨', 'STRAWBERRIES', 'Strawberries'),
  ],

  // Signs without words, where all the words nearby are taken. From ICONS in signAtlas.js
  drawings: ['bowl', 'cup', 'fish', 'star', 'arrow', 'tile', 'pawn', 'moon', 'cross', 'rabbit', 'rays', 'waves', 'bars', 'rings'],

  // On poles by the road
  streets: [
    ['水車街', 'WATERWHEEL STREET', 'Waterwheel Street'], ['雲巷', 'CLOUD LANE', 'Cloud Lane'], ['木橋里', 'WOODEN BRIDGE LANE', 'Wooden Bridge Lane'], ['月台街', 'PLATFORM STREET', 'Platform Street'],
    ['風車道', 'WINDMILL ROAD', 'Windmill Road'], ['石榴徑', 'POMEGRANATE PATH', 'Pomegranate Path'], ['鐘聲道', 'BELL ROAD', 'Bell Road'], ['夜鷺街', 'HERON STREET', 'Night Heron Street'],
  ],
  directions: [
    ['海旁', 'WATERFRONT', 'Waterfront'], ['舊碼頭', 'OLD PIER', 'Old Pier'], ['螢火花園', 'FIREFLY GARDEN', 'Firefly Garden'], ['北隧道', 'NORTH TUNNEL', 'North Tunnel'],
  ],
  station: ['月台', 'PLATFORM', 'Platform'],
};
