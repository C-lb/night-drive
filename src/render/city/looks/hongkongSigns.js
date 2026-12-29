// What the signs of Hong Kong say. All shops, streets and places are invented.
// `means` is there so that the wording can be checked by somebody who doesn't read it.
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
    up('鐘錶', 'Clocks and watches'), up('眼鏡', 'Glasses'), up('紙船書店', 'Paper Boat Bookshop'), up('參茸海味', 'Ginseng, antler and dried seafood'),
    up('綠豆糖水', 'Mung Bean Sweet Soups'), up('風箏琴行', 'Kite Piano Shop'), up('理髮', 'Haircuts'), up('通宵營業', 'Open all night'), up('石榴酒店', 'Pomegranate Hotel'),
    up('押', 'Pawn', { icon: 'pawn' }), up('藥', 'Medicine', { icon: 'cross' }), up('雲梯點心', 'Cloud Ladder Dim Sum'), up('時裝', 'Fashion'), up('泊車', 'Parking', { sub: 'P' }),
    up('桌球', 'Snooker'), up('唱片', 'Records'),

    across('銀魚海鮮酒家', 'Silver Fish Seafood Restaurant', { sub: 'SILVERFISH SEAFOOD' }), across('紅燈籠', 'Red Lantern', { sub: 'RED LANTERN' }),
    across('月兔', 'Moon Rabbit', { icon: 'rabbit' }), across('麵', 'Noodles', { icon: 'bowl' }), across('九重天', 'Ninth Heaven', { sub: 'KARAOKE' }),
    across('藍鯨夜宵', 'Blue Whale Late Supper', { sub: 'LATE SUPPER' }), across('雨傘大王', 'Umbrella King'), across('山貓電器', 'Wildcat Electrics', { sub: 'ELECTRICS' }),
    across('海螺', 'Conch', { icon: 'fish' }), across('冰室', 'Ice room (a cafe)', { icon: 'cup' }), across('滿天星珠寶', 'Sky Full of Stars Jewellery', { icon: 'star' }),
    across('甜品', 'Desserts', { sub: 'DESSERTS' }), across('夜市', 'Night market', { icon: 'arrow' }), across('雀館', 'Mahjong parlour', { icon: 'tile' }),
    across('HOTEL', '', { sub: '石榴酒店', subMeans: 'Pomegranate Hotel' }), across('NOODLES', '', { sub: '粉麵', subMeans: 'Rice and wheat noodles' }),
    across('TAILOR', '', { sub: '裁縫', subMeans: 'Tailor' }), across('CINEMA', '', { sub: '星塵影院', subMeans: 'Stardust Cinema' }), across('OPEN', '', { icon: 'arrow' }),
    across('粥', 'Congee', { icon: 'bowl' }), across('大押', 'Pawnshop', { icon: 'pawn' }), across('月色', 'Moonlight', { icon: 'moon' }),
  ],

  shops: [
    shop('cafe', '月兔冰室', 'MOON RABBIT CAFE', 'Moon Rabbit Ice Room (a cafe)'), shop('cafe', '半日茶餐廳', 'HALF DAY CAFE', 'Half Day Tea Restaurant'),
    shop('roast', '阿福燒味', 'ROAST MEATS', 'Lucky Roast Meats'), shop('noodles', '小舟粥麵', 'CONGEE & NOODLES', 'Little Boat Congee and Noodles'),
    shop('noodles', '三碗麵家', 'THREE BOWLS', 'Three Bowls Noodles'), shop('pharmacy', '青竹藥房', 'DISPENSARY', 'Green Bamboo Pharmacy'),
    shop('pharmacy', '回春中藥', 'HERBAL MEDICINE', 'Return of Spring Chinese Medicine'), shop('grocer', '海味雜貨', 'DRIED SEAFOOD', 'Dried seafood and groceries'),
    shop('fruit', '新鮮水果', 'FRESH FRUIT', 'Fresh fruit'), shop('fruit', '石榴果欄', 'FRUIT STALL', 'Pomegranate Fruit Stall'),
    shop('store', '夜貓便利店', 'NIGHT OWL STORE', 'Night Cat Convenience Store'), shop('store', '拐角士多', 'CORNER STORE', 'Corner Store'),
    shop('electrics', '山貓電器', 'ELECTRICS', 'Wildcat Electrics'), shop('electrics', '光影攝影器材', 'CAMERAS', 'Light and Shadow Camera Equipment'),
    shop('jewel', '滿天星珠寶', 'JEWELLERY', 'Sky Full of Stars Jewellery'), shop('jewel', '正點鐘錶', 'WATCHES', 'On Time Clocks and Watches'),
    shop('clothes', '布衣時裝', 'FASHION', 'Plain Clothes Fashion'), shop('clothes', '針線裁縫', 'TAILOR', 'Needle and Thread Tailor'),
    shop('books', '紙船書店', 'BOOKS', 'Paper Boat Bookshop'), shop('books', '唱片與海報', 'RECORDS', 'Records and posters'),
    shop('laundry', '白雲洗衣', 'LAUNDRY', 'White Cloud Laundry'), shop('hardware', '五金電料', 'HARDWARE', 'Hardware and electrical supplies'),
    shop('bakery', '滿月餅家', 'BAKERY', 'Full Moon Bakery'), shop('barber', '街角理髮', 'BARBER', 'Street Corner Barber'),
  ],

  // On poles by the road
  streets: [
    ['燈籠街', 'LANTERN STREET', 'Lantern Street'], ['雨巷', 'RAIN LANE', 'Rain Lane'], ['紙傘里', 'PAPER UMBRELLA LANE', 'Paper Umbrella Lane'], ['月台街', 'PLATFORM STREET', 'Platform Street'],
    ['風車道', 'WINDMILL ROAD', 'Windmill Road'], ['石榴徑', 'POMEGRANATE PATH', 'Pomegranate Path'], ['鐘聲道', 'BELL ROAD', 'Bell Road'], ['夜鷺街', 'HERON STREET', 'Night Heron Street'],
  ],
  directions: [
    ['海旁', 'WATERFRONT', 'Waterfront'], ['舊碼頭', 'OLD PIER', 'Old Pier'], ['螢火花園', 'FIREFLY GARDEN', 'Firefly Garden'], ['北隧道', 'NORTH TUNNEL', 'North Tunnel'],
  ],
  station: ['月台', 'PLATFORM', 'Platform'],
};
