import type { Text } from "../lib/i18n.ts";

export type CategoryId = "kopi" | "non-kopi" | "makanan" | "pastry";
export type Station = "bar" | "dapur" | "pastry";
export type Tag = "signature" | "favorit" | "baru" | "vegetarian" | "pedas" | "tanpa-kafein";
export type Allergen = "susu" | "gluten" | "telur" | "kacang" | "kedelai";
export type Profile = "kuat" | "creamy" | "segar" | "manis";

export type Choice = { id: string; name: Text; price?: number };
export type Group = { id: string; name: Text; kind: "one" | "many"; choices: Choice[] };

export type Item = {
  id: string;
  cat: CategoryId;
  name: Text;
  desc: Text;
  price: number;
  groups: string[];
  tags: Tag[];
  station: Station;
  /** Perkiraan menit pembuatan saat dapur tidak antre. */
  prep: number;
  allergens: Allergen[];
  coffee: boolean;
  temp: "panas" | "dingin" | "suhu-ruang";
  profile: Profile;
  /** Bahan yang terpakai tiap porsi, untuk hitungan stok. */
  recipe: Record<string, number>;
  /** Seberapa laku pada pagi, siang, sore, malam. Dipakai untuk data contoh dashboard. */
  pop: [number, number, number, number];
  /** Titik fokus foto besar, dalam persen. */
  focus: [number, number];
};

export const CATEGORIES: { id: CategoryId; name: Text; blurb: Text }[] = [
  { id: "kopi", name: { id: "Kopi", en: "Coffee" }, blurb: { id: "Espresso dari biji Gayo dan Flores, digiling per pesanan.", en: "Espresso from Gayo and Flores beans, ground to order." } },
  { id: "non-kopi", name: { id: "Non-kopi", en: "Non-coffee" }, blurb: { id: "Teh, cokelat, dan matcha untuk yang sedang tidak ingin kafein.", en: "Tea, chocolate and matcha for a caffeine-free moment." } },
  { id: "makanan", name: { id: "Makanan", en: "Food" }, blurb: { id: "Dimasak setelah dipesan, dari pagi sampai dapur tutup.", en: "Cooked to order from morning until the kitchen closes." } },
  { id: "pastry", name: { id: "Pastry & manis", en: "Pastry & sweets" }, blurb: { id: "Dipanggang dua kali sehari, pukul 07.00 dan 15.00.", en: "Baked twice a day, at 07:00 and 15:00." } },
];

const one = (id: string, idName: string, enName: string, choices: [string, string, string, number?][]): Group => ({
  id,
  name: { id: idName, en: enName },
  kind: "one",
  choices: choices.map(([choice, a, b, price]) => ({ id: choice, name: { id: a, en: b }, ...(price ? { price } : {}) })),
});
const many = (id: string, idName: string, enName: string, choices: [string, string, string, number?][]): Group => ({ ...one(id, idName, enName, choices), kind: "many" });

/** Pilihan pertama di tiap kelompok "one" adalah bawaan. */
export const GROUPS: Record<string, Group> = Object.fromEntries(
  [
    one("ukuran", "Ukuran", "Size", [
      ["reguler", "Reguler", "Regular"],
      ["besar", "Besar", "Large", 6000],
    ]),
    one("susu", "Susu", "Milk", [
      ["segar", "Susu segar", "Fresh milk"],
      ["oat", "Oat milk", "Oat milk", 8000],
      ["rendah-lemak", "Rendah lemak", "Low-fat"],
    ]),
    one("gula", "Gula", "Sweetness", [
      ["normal", "Normal", "Regular"],
      ["sedikit", "Sedikit", "Less"],
      ["tanpa", "Tanpa gula", "No sugar"],
    ]),
    one("es", "Es", "Ice", [
      ["normal", "Normal", "Regular"],
      ["sedikit", "Sedikit", "Less ice"],
    ]),
    one("biji", "Biji", "Beans", [
      ["gayo", "Gayo, Aceh", "Gayo, Aceh"],
      ["kintamani", "Kintamani, Bali", "Kintamani, Bali"],
      ["toraja", "Toraja, Sulawesi", "Toraja, Sulawesi"],
      ["bajawa", "Bajawa, Flores", "Bajawa, Flores"],
    ]),
    one("pedas", "Tingkat pedas", "Heat", [
      ["sedang", "Sedang", "Medium"],
      ["tidak", "Tidak pedas", "Mild"],
      ["pedas", "Pedas", "Hot"],
    ]),
    one("hangat", "Penyajian", "Serving", [
      ["hangat", "Dihangatkan", "Warmed"],
      ["biasa", "Suhu ruang", "Room temperature"],
    ]),
    many("tambahan-kopi", "Tambahan", "Extras", [
      ["shot", "Extra shot", "Extra shot", 8000],
      ["vanila", "Sirup vanila", "Vanilla syrup", 6000],
      ["karamel", "Sirup karamel", "Caramel syrup", 6000],
    ]),
    many("tambahan-makan", "Tambahan", "Extras", [
      ["telur", "Telur mata sapi", "Fried egg", 6000],
      ["keju", "Keju ekstra", "Extra cheese", 8000],
    ]),
  ].map((group) => [group.id, group]),
);

type Row = Omit<Item, "name" | "desc"> & { name: [string, string]; desc: [string, string] };

const rows: Row[] = [
  // Kopi
  {
    id: "espresso", cat: "kopi", name: ["Espresso", "Espresso"], price: 25000, groups: [], tags: [], station: "bar", prep: 3,
    desc: ["Dosis ganda 18 gram, keluar 36 gram dalam 27 detik. Cokelat hitam, karamel, sedikit jeruk.", "A double shot: 18 g in, 36 g out in 27 seconds. Dark chocolate, caramel, a hint of citrus."],
    allergens: [], coffee: true, temp: "panas", profile: "kuat", recipe: { "biji-espresso": 18 }, pop: [5, 3, 3, 2], focus: [50, 50],
  },
  {
    id: "americano", cat: "kopi", name: ["Americano", "Americano"], price: 30000, groups: ["tambahan-kopi"], tags: [], station: "bar", prep: 3,
    desc: ["Espresso ganda dengan air panas. Ringan di mulut, tetap terasa kopinya.", "A double espresso lengthened with hot water. Light on the palate, still clearly coffee."],
    allergens: [], coffee: true, temp: "panas", profile: "kuat", recipe: { "biji-espresso": 18 }, pop: [9, 5, 4, 3], focus: [53, 50],
  },
  {
    id: "es-americano", cat: "kopi", name: ["Es Americano", "Iced Americano"], price: 32000, groups: ["ukuran", "es", "tambahan-kopi"], tags: [], station: "bar", prep: 3,
    desc: ["Espresso ganda di atas es batu. Bersih, segar, tanpa gula.", "A double espresso over ice. Clean, crisp and unsweetened."],
    allergens: [], coffee: true, temp: "dingin", profile: "kuat", recipe: { "biji-espresso": 18 }, pop: [6, 9, 6, 3], focus: [50, 50],
  },
  {
    id: "cappuccino", cat: "kopi", name: ["Cappuccino", "Cappuccino"], price: 38000, groups: ["susu", "tambahan-kopi"], tags: ["favorit"], station: "bar", prep: 4,
    desc: ["Espresso, susu, dan busa tebal dalam takaran seimbang. Disajikan di cangkir 180 ml.", "Espresso, milk and a thick cap of foam in equal measure, served in a 180 ml cup."],
    allergens: ["susu"], coffee: true, temp: "panas", profile: "creamy", recipe: { "biji-espresso": 18, susu: 130 }, pop: [10, 5, 5, 4], focus: [47, 50],
  },
  {
    id: "latte", cat: "kopi", name: ["Caffe Latte", "Caffe Latte"], price: 38000, groups: ["susu", "tambahan-kopi"], tags: [], station: "bar", prep: 4,
    desc: ["Espresso ganda dengan susu hangat bertekstur halus. Lembut dan sedikit manis dari susunya.", "A double espresso with silky steamed milk. Soft, with a little sweetness from the milk itself."],
    allergens: ["susu"], coffee: true, temp: "panas", profile: "creamy", recipe: { "biji-espresso": 18, susu: 200 }, pop: [9, 6, 6, 5], focus: [50, 52],
  },
  {
    id: "es-latte", cat: "kopi", name: ["Es Latte", "Iced Latte"], price: 40000, groups: ["ukuran", "susu", "es", "tambahan-kopi"], tags: [], station: "bar", prep: 4,
    desc: ["Susu dingin, es, lalu espresso ganda dituang terakhir. Diaduk sendiri sesuai selera.", "Cold milk, ice, then a double espresso poured last. Stir it as much as you like."],
    allergens: ["susu"], coffee: true, temp: "dingin", profile: "creamy", recipe: { "biji-espresso": 18, susu: 180 }, pop: [5, 9, 8, 4], focus: [55, 62],
  },
  {
    id: "flat-white", cat: "kopi", name: ["Flat White", "Flat White"], price: 38000, groups: ["susu"], tags: [], station: "bar", prep: 4,
    desc: ["Ristretto ganda dengan lapisan susu tipis. Rasa kopinya lebih menonjol daripada latte.", "A double ristretto under a thin layer of milk. More coffee-forward than a latte."],
    allergens: ["susu"], coffee: true, temp: "panas", profile: "kuat", recipe: { "biji-espresso": 20, susu: 120 }, pop: [7, 4, 4, 3], focus: [45, 50],
  },
  {
    id: "piccolo", cat: "kopi", name: ["Piccolo", "Piccolo"], price: 35000, groups: ["susu"], tags: [], station: "bar", prep: 4,
    desc: ["Satu ristretto dan susu dalam gelas kecil 100 ml. Pekat, pendek, cocok selepas makan.", "One ristretto and milk in a small 100 ml glass. Short and intense, good after a meal."],
    allergens: ["susu"], coffee: true, temp: "panas", profile: "kuat", recipe: { "biji-espresso": 18, susu: 70 }, pop: [4, 3, 3, 3], focus: [50, 68],
  },
  {
    id: "kopi-susu-aren", cat: "kopi", name: ["Es Kopi Susu Aren", "Iced Palm Sugar Latte"], price: 32000, groups: ["ukuran", "gula", "es", "tambahan-kopi"], tags: ["signature", "favorit"], station: "bar", prep: 3,
    desc: ["Espresso, susu segar, dan gula aren cair buatan sendiri. Minuman yang paling sering dipesan di sini.", "Espresso, fresh milk and house-made liquid palm sugar. The most ordered drink in the house."],
    allergens: ["susu"], coffee: true, temp: "dingin", profile: "manis", recipe: { "biji-espresso": 18, susu: 150, aren: 25 }, pop: [8, 14, 12, 7], focus: [36, 50],
  },
  {
    id: "mocha", cat: "kopi", name: ["Mocha", "Mocha"], price: 42000, groups: ["susu", "tambahan-kopi"], tags: [], station: "bar", prep: 5,
    desc: ["Espresso, cokelat hitam 58 persen yang dilelehkan, dan susu hangat.", "Espresso, melted 58 percent dark chocolate and steamed milk."],
    allergens: ["susu", "kedelai"], coffee: true, temp: "panas", profile: "manis", recipe: { "biji-espresso": 18, susu: 170, cokelat: 25 }, pop: [3, 3, 4, 5], focus: [47, 62],
  },
  {
    id: "affogato", cat: "kopi", name: ["Affogato", "Affogato"], price: 40000, groups: [], tags: ["baru"], station: "bar", prep: 3,
    desc: ["Satu scoop es krim vanila, disiram espresso panas di meja Anda.", "A scoop of vanilla ice cream with a hot espresso poured over it at your table."],
    allergens: ["susu"], coffee: true, temp: "dingin", profile: "manis", recipe: { "biji-espresso": 18, "es-krim": 1 }, pop: [1, 4, 5, 5], focus: [50, 66],
  },
  {
    id: "v60", cat: "kopi", name: ["V60 Seduh Manual", "V60 Pour Over"], price: 45000, groups: ["biji"], tags: ["signature"], station: "bar", prep: 6,
    desc: ["15 gram kopi, 240 ml air 93 derajat, diseduh tiga menit. Pilih asal bijinya.", "15 g of coffee, 240 ml of water at 93 degrees, brewed for three minutes. Choose the origin."],
    allergens: [], coffee: true, temp: "panas", profile: "segar", recipe: { "biji-filter": 15 }, pop: [5, 3, 4, 3], focus: [48, 50],
  },
  {
    id: "cold-brew", cat: "kopi", name: ["Cold Brew", "Cold Brew"], price: 35000, groups: ["ukuran", "es"], tags: [], station: "bar", prep: 2,
    desc: ["Direndam air dingin 16 jam. Asamnya rendah, rasanya bulat, kafeinnya tinggi.", "Steeped in cold water for 16 hours. Low acidity, round flavour, plenty of caffeine."],
    allergens: [], coffee: true, temp: "dingin", profile: "segar", recipe: { "biji-filter": 22 }, pop: [3, 7, 5, 2], focus: [50, 50],
  },
  // Non-kopi
  {
    id: "matcha-latte", cat: "non-kopi", name: ["Es Matcha Latte", "Iced Matcha Latte"], price: 42000, groups: ["ukuran", "susu", "gula", "es"], tags: ["favorit"], station: "bar", prep: 4,
    desc: ["Matcha Uji dikocok dengan sedikit air hangat, lalu dituang ke susu dingin.", "Uji matcha whisked with a little warm water, then poured over cold milk."],
    allergens: ["susu"], coffee: false, temp: "dingin", profile: "creamy", recipe: { matcha: 4, susu: 180 }, pop: [3, 7, 7, 4], focus: [50, 68],
  },
  {
    id: "cokelat", cat: "non-kopi", name: ["Cokelat Panas", "Hot Chocolate"], price: 38000, groups: ["susu"], tags: ["tanpa-kafein"], station: "bar", prep: 4,
    desc: ["Cokelat hitam 58 persen yang dilelehkan ke susu hangat. Tidak terlalu manis.", "58 percent dark chocolate melted into steamed milk. Not too sweet."],
    allergens: ["susu", "kedelai"], coffee: false, temp: "panas", profile: "manis", recipe: { cokelat: 35, susu: 200 }, pop: [3, 2, 3, 6], focus: [50, 62],
  },
  {
    id: "es-cokelat", cat: "non-kopi", name: ["Es Cokelat", "Iced Chocolate"], price: 40000, groups: ["ukuran", "susu", "es"], tags: ["tanpa-kafein"], station: "bar", prep: 4,
    desc: ["Cokelat hitam, susu dingin, dan es. Favorit anak-anak dan orang dewasa yang jujur.", "Dark chocolate, cold milk and ice. A favourite with children and honest grown-ups."],
    allergens: ["susu", "kedelai"], coffee: false, temp: "dingin", profile: "manis", recipe: { cokelat: 35, susu: 180 }, pop: [1, 5, 5, 4], focus: [50, 66],
  },
  {
    id: "lychee-tea", cat: "non-kopi", name: ["Es Teh Leci", "Iced Lychee Tea"], price: 35000, groups: ["ukuran", "gula", "es"], tags: [], station: "bar", prep: 3,
    desc: ["Teh hitam diseduh dingin, sirup leci, tiga buah leci utuh, dan daun mint.", "Cold-brewed black tea, lychee syrup, three whole lychees and fresh mint."],
    allergens: [], coffee: false, temp: "dingin", profile: "segar", recipe: { teh: 6, leci: 3 }, pop: [1, 7, 6, 3], focus: [50, 50],
  },
  {
    id: "jasmine-tea", cat: "non-kopi", name: ["Teh Melati", "Jasmine Tea"], price: 28000, groups: ["gula"], tags: [], station: "bar", prep: 3,
    desc: ["Teh hijau melati dari Jawa Tengah. Bisa panas di teko kecil atau dingin dengan es.", "Jasmine green tea from Central Java. Hot in a small pot, or cold over ice."],
    allergens: [], coffee: false, temp: "dingin", profile: "segar", recipe: { teh: 5 }, pop: [3, 4, 4, 4], focus: [55, 60],
  },
  {
    id: "lemonade", cat: "non-kopi", name: ["Lemonade", "Lemonade"], price: 30000, groups: ["ukuran", "gula", "es"], tags: ["tanpa-kafein"], station: "bar", prep: 3,
    desc: ["Perasan lemon segar, air soda, dan sedikit sirup gula. Diperas saat dipesan.", "Freshly squeezed lemon, soda water and a little sugar syrup. Squeezed to order."],
    allergens: [], coffee: false, temp: "dingin", profile: "segar", recipe: { lemon: 1 }, pop: [1, 6, 5, 2], focus: [55, 45],
  },
  // Makanan
  {
    id: "nasi-goreng", cat: "makanan", name: ["Nasi Goreng Kampung", "Village-style Fried Rice"], price: 55000, groups: ["pedas", "tambahan-makan"], tags: ["favorit", "pedas"], station: "dapur", prep: 12,
    desc: ["Nasi goreng bumbu terasi dengan telur mata sapi, acar, kerupuk, dan sambal.", "Fried rice with shrimp paste, a fried egg, pickles, crackers and sambal."],
    allergens: ["telur", "kedelai"], coffee: false, temp: "panas", profile: "kuat", recipe: { nasi: 1, telur: 1 }, pop: [3, 10, 4, 9], focus: [50, 50],
  },
  {
    id: "katsu-bowl", cat: "makanan", name: ["Chicken Katsu Rice Bowl", "Chicken Katsu Rice Bowl"], price: 62000, groups: ["tambahan-makan"], tags: [], station: "dapur", prep: 14,
    desc: ["Paha ayam berbalut tepung panko di atas nasi hangat, saus katsu, dan nori.", "Panko-crusted chicken thigh over warm rice with katsu sauce and nori."],
    allergens: ["gluten", "telur", "kedelai"], coffee: false, temp: "panas", profile: "kuat", recipe: { nasi: 1, ayam: 1 }, pop: [1, 9, 4, 8], focus: [50, 50],
  },
  {
    id: "aglio-olio", cat: "makanan", name: ["Spaghetti Aglio Olio", "Spaghetti Aglio e Olio"], price: 58000, groups: ["pedas", "tambahan-makan"], tags: ["pedas"], station: "dapur", prep: 12,
    desc: ["Spaghetti, bawang putih, cabai kering, minyak zaitun, dan smoked beef renyah.", "Spaghetti with garlic, dried chilli, olive oil and crisp smoked beef."],
    allergens: ["gluten"], coffee: false, temp: "panas", profile: "kuat", recipe: { pasta: 1 }, pop: [1, 7, 4, 7], focus: [50, 50],
  },
  {
    id: "grilled-cheese", cat: "makanan", name: ["Grilled Cheese Sandwich", "Grilled Cheese Sandwich"], price: 48000, groups: ["tambahan-makan"], tags: ["vegetarian"], station: "dapur", prep: 8,
    desc: ["Roti sourdough, keju cheddar dan mozzarella, dipanggang sampai lumer.", "Sourdough with cheddar and mozzarella, grilled until it melts."],
    allergens: ["gluten", "susu"], coffee: false, temp: "panas", profile: "creamy", recipe: { roti: 2 }, pop: [5, 5, 4, 3], focus: [40, 50],
  },
  {
    id: "club-sandwich", cat: "makanan", name: ["Club Sandwich", "Club Sandwich"], price: 58000, groups: [], tags: [], station: "dapur", prep: 10,
    desc: ["Tiga lapis roti panggang, ayam, smoked beef, telur, dan sayur. Dengan kentang goreng.", "Three layers of toast with chicken, smoked beef, egg and greens. Served with fries."],
    allergens: ["gluten", "telur"], coffee: false, temp: "panas", profile: "kuat", recipe: { roti: 3, telur: 1, kentang: 0.5 }, pop: [2, 7, 4, 4], focus: [50, 50],
  },
  {
    id: "avocado-toast", cat: "makanan", name: ["Avocado Toast", "Avocado Toast"], price: 55000, groups: ["tambahan-makan"], tags: ["vegetarian"], station: "dapur", prep: 8,
    desc: ["Roti gandum, alpukat mentega, telur rebus setengah matang, dan perasan lemon.", "Wholegrain toast, butter avocado, a soft-boiled egg and a squeeze of lemon."],
    allergens: ["gluten", "telur"], coffee: false, temp: "suhu-ruang", profile: "segar", recipe: { roti: 2, alpukat: 1, telur: 1 }, pop: [7, 4, 2, 1], focus: [58, 50],
  },
  {
    id: "truffle-fries", cat: "makanan", name: ["Truffle Fries", "Truffle Fries"], price: 42000, groups: [], tags: ["vegetarian"], station: "dapur", prep: 8,
    desc: ["Kentang goreng dengan minyak truffle, parmesan, dan peterseli. Enak untuk berbagi.", "Fries with truffle oil, parmesan and parsley. Good for sharing."],
    allergens: ["susu"], coffee: false, temp: "panas", profile: "kuat", recipe: { kentang: 1 }, pop: [1, 5, 8, 8], focus: [50, 50],
  },
  {
    id: "roti-bakar", cat: "makanan", name: ["Roti Bakar Mentega", "Butter Toast"], price: 32000, groups: [], tags: ["vegetarian"], station: "dapur", prep: 6,
    desc: ["Roti tebal dipanggang dengan mentega dan gula palem. Teman kopi pagi.", "Thick-cut toast grilled with butter and palm sugar. Made for a morning coffee."],
    allergens: ["gluten", "susu"], coffee: false, temp: "panas", profile: "manis", recipe: { roti: 2 }, pop: [8, 3, 5, 3], focus: [45, 50],
  },
  // Pastry
  {
    id: "croissant", cat: "pastry", name: ["Butter Croissant", "Butter Croissant"], price: 28000, groups: ["hangat"], tags: ["favorit"], station: "pastry", prep: 2,
    desc: ["27 lapis adonan dengan mentega Prancis. Renyah di luar, berongga di dalam.", "27 layers of dough with French butter. Crisp outside, open and airy inside."],
    allergens: ["gluten", "susu", "telur"], coffee: false, temp: "suhu-ruang", profile: "creamy", recipe: { croissant: 1 }, pop: [12, 4, 5, 2], focus: [47, 56],
  },
  {
    id: "pain-au-chocolat", cat: "pastry", name: ["Pain au Chocolat", "Pain au Chocolat"], price: 32000, groups: ["hangat"], tags: [], station: "pastry", prep: 2,
    desc: ["Adonan croissant dengan dua batang cokelat hitam di dalamnya.", "Croissant dough wrapped around two sticks of dark chocolate."],
    allergens: ["gluten", "susu", "telur", "kedelai"], coffee: false, temp: "suhu-ruang", profile: "manis", recipe: { "pain-au-chocolat": 1 }, pop: [9, 3, 5, 2], focus: [47, 60],
  },
  {
    id: "almond-croissant", cat: "pastry", name: ["Almond Croissant", "Almond Croissant"], price: 36000, groups: ["hangat"], tags: [], station: "pastry", prep: 2,
    desc: ["Croissant isi krim almond, dipanggang ulang dengan taburan almond iris.", "A croissant filled with almond cream and baked again under sliced almonds."],
    allergens: ["gluten", "susu", "telur", "kacang"], coffee: false, temp: "suhu-ruang", profile: "manis", recipe: { "almond-croissant": 1 }, pop: [7, 3, 5, 2], focus: [50, 50],
  },
  {
    id: "cinnamon-roll", cat: "pastry", name: ["Cinnamon Roll", "Cinnamon Roll"], price: 34000, groups: ["hangat"], tags: [], station: "pastry", prep: 2,
    desc: ["Gulungan kayu manis yang lembut dengan olesan krim keju.", "A soft cinnamon swirl finished with cream cheese frosting."],
    allergens: ["gluten", "susu", "telur"], coffee: false, temp: "suhu-ruang", profile: "manis", recipe: { "cinnamon-roll": 1 }, pop: [6, 3, 6, 3], focus: [50, 60],
  },
  {
    id: "banana-bread", cat: "pastry", name: ["Banana Bread", "Banana Bread"], price: 26000, groups: ["hangat"], tags: [], station: "pastry", prep: 2,
    desc: ["Pisang ambon matang, gula palem, dan sedikit kayu manis. Per iris tebal.", "Ripe ambon bananas, palm sugar and a little cinnamon. Served by the thick slice."],
    allergens: ["gluten", "susu", "telur"], coffee: false, temp: "suhu-ruang", profile: "manis", recipe: { "banana-bread": 1 }, pop: [5, 3, 5, 2], focus: [50, 50],
  },
  {
    id: "basque-cheesecake", cat: "pastry", name: ["Basque Burnt Cheesecake", "Basque Burnt Cheesecake"], price: 42000, groups: [], tags: ["signature"], station: "pastry", prep: 2,
    desc: ["Dipanggang dengan suhu tinggi sampai atasnya gosong karamel, tengahnya tetap lembut.", "Baked hot until the top turns to dark caramel while the centre stays soft."],
    allergens: ["susu", "telur", "gluten"], coffee: false, temp: "dingin", profile: "creamy", recipe: { cheesecake: 1 }, pop: [1, 5, 7, 6], focus: [50, 50],
  },
  {
    id: "tiramisu", cat: "pastry", name: ["Tiramisu", "Tiramisu"], price: 45000, groups: [], tags: [], station: "pastry", prep: 2,
    desc: ["Savoiardi dicelup espresso kami, krim mascarpone, dan bubuk kakao.", "Savoiardi dipped in our own espresso, mascarpone cream and cocoa powder."],
    allergens: ["susu", "telur", "gluten"], coffee: true, temp: "dingin", profile: "manis", recipe: { tiramisu: 1 }, pop: [1, 4, 5, 6], focus: [50, 55],
  },
  {
    id: "cookie", cat: "pastry", name: ["Choco Chip Cookie", "Choc Chip Cookie"], price: 22000, groups: [], tags: [], station: "pastry", prep: 1,
    desc: ["Kukis besar dengan cokelat hitam cincang dan garam laut.", "A large cookie with chopped dark chocolate and sea salt."],
    allergens: ["gluten", "susu", "telur", "kedelai"], coffee: false, temp: "suhu-ruang", profile: "manis", recipe: { cookie: 1 }, pop: [4, 5, 7, 4], focus: [58, 50],
  },
];

export const MENU: Item[] = rows.map((row) => ({ ...row, name: { id: row.name[0], en: row.name[1] }, desc: { id: row.desc[0], en: row.desc[1] } }));

const byId = new Map(MENU.map((item) => [item.id, item]));

export function itemById(id: string): Item | undefined {
  return byId.get(id);
}

/** Minuman: semua yang dibuat di bar. Dipakai untuk stempel member. */
export function isDrink(item: Item): boolean {
  return item.station === "bar";
}

export type Ingredient = { id: string; name: Text; unit: string; opening: number; par: number };

/** Stok pembukaan tiap hari dan batas minimum sebelum perlu belanja atau panggang lagi. */
export const INGREDIENTS: Ingredient[] = [
  { id: "biji-espresso", name: { id: "Biji espresso", en: "Espresso beans" }, unit: "g", opening: 7000, par: 1500 },
  { id: "biji-filter", name: { id: "Biji filter", en: "Filter beans" }, unit: "g", opening: 1600, par: 400 },
  { id: "susu", name: { id: "Susu segar", en: "Fresh milk" }, unit: "ml", opening: 48000, par: 9000 },
  { id: "aren", name: { id: "Gula aren cair", en: "Palm sugar syrup" }, unit: "ml", opening: 3200, par: 700 },
  { id: "cokelat", name: { id: "Cokelat hitam", en: "Dark chocolate" }, unit: "g", opening: 1600, par: 400 },
  { id: "matcha", name: { id: "Matcha", en: "Matcha" }, unit: "g", opening: 220, par: 50 },
  { id: "es-krim", name: { id: "Es krim vanila", en: "Vanilla ice cream" }, unit: "scoop", opening: 36, par: 8 },
  { id: "teh", name: { id: "Daun teh", en: "Tea leaves" }, unit: "g", opening: 420, par: 100 },
  { id: "leci", name: { id: "Leci", en: "Lychees" }, unit: "buah", opening: 120, par: 30 },
  { id: "lemon", name: { id: "Lemon", en: "Lemons" }, unit: "buah", opening: 40, par: 10 },
  { id: "nasi", name: { id: "Nasi", en: "Rice" }, unit: "porsi", opening: 60, par: 12 },
  { id: "ayam", name: { id: "Ayam katsu", en: "Chicken katsu" }, unit: "porsi", opening: 32, par: 8 },
  { id: "pasta", name: { id: "Spaghetti", en: "Spaghetti" }, unit: "porsi", opening: 30, par: 8 },
  { id: "roti", name: { id: "Roti", en: "Bread" }, unit: "lembar", opening: 130, par: 30 },
  { id: "telur", name: { id: "Telur", en: "Eggs" }, unit: "butir", opening: 90, par: 20 },
  { id: "kentang", name: { id: "Kentang goreng", en: "Fries" }, unit: "porsi", opening: 40, par: 10 },
  { id: "alpukat", name: { id: "Alpukat", en: "Avocados" }, unit: "buah", opening: 18, par: 5 },
  { id: "croissant", name: { id: "Butter croissant", en: "Butter croissant" }, unit: "pcs", opening: 44, par: 8 },
  { id: "pain-au-chocolat", name: { id: "Pain au chocolat", en: "Pain au chocolat" }, unit: "pcs", opening: 34, par: 6 },
  { id: "almond-croissant", name: { id: "Almond croissant", en: "Almond croissant" }, unit: "pcs", opening: 28, par: 6 },
  { id: "cinnamon-roll", name: { id: "Cinnamon roll", en: "Cinnamon roll" }, unit: "pcs", opening: 30, par: 6 },
  { id: "banana-bread", name: { id: "Banana bread", en: "Banana bread" }, unit: "iris", opening: 26, par: 6 },
  { id: "cheesecake", name: { id: "Cheesecake", en: "Cheesecake" }, unit: "iris", opening: 30, par: 6 },
  { id: "tiramisu", name: { id: "Tiramisu", en: "Tiramisu" }, unit: "porsi", opening: 26, par: 6 },
  { id: "cookie", name: { id: "Cookie", en: "Cookies" }, unit: "pcs", opening: 34, par: 8 },
];

export type Bean = {
  id: string;
  name: string;
  region: Text;
  altitude: string;
  process: Text;
  notes: Text;
  roast: Text;
  price: number;
  /** Nilai 1 sampai 5 untuk grafik rasa. */
  taste: { asam: number; manis: number; body: number };
};

/** Biji yang dijual per kantong 200 gram, dan yang bisa dipilih untuk V60. */
export const BEANS: Bean[] = [
  {
    id: "gayo", name: "Gayo", region: { id: "Aceh Tengah, Sumatra", en: "Central Aceh, Sumatra" }, altitude: "1.400–1.600 mdpl",
    process: { id: "Giling basah", en: "Wet-hulled" }, notes: { id: "Cokelat hitam, rempah, gula aren", en: "Dark chocolate, spice, palm sugar" },
    roast: { id: "Medium", en: "Medium" }, price: 135000, taste: { asam: 2, manis: 4, body: 5 },
  },
  {
    id: "kintamani", name: "Kintamani", region: { id: "Bangli, Bali", en: "Bangli, Bali" }, altitude: "1.200–1.500 mdpl",
    process: { id: "Cuci penuh", en: "Fully washed" }, notes: { id: "Jeruk, gula merah, teh hitam", en: "Citrus, brown sugar, black tea" },
    roast: { id: "Light-medium", en: "Light-medium" }, price: 128000, taste: { asam: 4, manis: 3, body: 2 },
  },
  {
    id: "toraja", name: "Toraja", region: { id: "Tana Toraja, Sulawesi", en: "Tana Toraja, Sulawesi" }, altitude: "1.400–1.800 mdpl",
    process: { id: "Giling basah", en: "Wet-hulled" }, notes: { id: "Karamel, kacang, buah matang", en: "Caramel, nuts, ripe fruit" },
    roast: { id: "Medium", en: "Medium" }, price: 145000, taste: { asam: 3, manis: 4, body: 4 },
  },
  {
    id: "bajawa", name: "Flores Bajawa", region: { id: "Ngada, Flores", en: "Ngada, Flores" }, altitude: "1.300–1.700 mdpl",
    process: { id: "Semi-cuci", en: "Semi-washed" }, notes: { id: "Vanila, kakao, bunga", en: "Vanilla, cocoa, floral" },
    roast: { id: "Medium", en: "Medium" }, price: 138000, taste: { asam: 3, manis: 5, body: 3 },
  },
];
