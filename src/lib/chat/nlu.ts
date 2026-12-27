import { MENU } from "../../content/menu.ts";
import type { Lang } from "../i18n.ts";

/** Ejaan sehari-hari diseragamkan dulu supaya aturan di bawahnya cukup satu bentuk. */
const SLANG: [RegExp, string][] = [
  [/\b(brp|brapa|berapaan)\b/g, "berapa"],
  [/\b(ga|gak|ngga|nggak|engga|enggak|gk|tdk|tak|ndak)\b/g, "tidak"],
  [/\byg\b/g, "yang"],
  [/\b(dgn|dg)\b/g, "dengan"],
  [/\b(utk|buat)\b/g, "untuk"],
  [/\b(pesen|mesen|pesenin|pesankan|orderin)\b/g, "pesan"],
  [/\bkopsus\b/g, "kopi susu"],
  [/\bnasgor\b/g, "nasi goreng"],
  [/\b(gw|gue|gua|aku|sy|ane)\b/g, "saya"],
  [/\b(udah|udh|sdh|dah)\b/g, "sudah"],
  [/\b(blm|belom)\b/g, "belum"],
  [/\b(dmn|di mana|dimana)\b/g, "dimana"],
  [/\b(gmn|gimana)\b/g, "bagaimana"],
  [/\b(wi fi|wi-fi)\b/g, "wifi"],
  [/\b(makasih|mksh|thx|thanks|thank you|terima kasih|tengkyu|trims)\b/g, "terimakasih"],
  [/\b(seger)\b/g, "segar"],
  [/\b(laper)\b/g, "lapar"],
  [/\b(coklat)\b/g, "cokelat"],
];

export function normalize(text: string): string {
  let out = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s.:,+&]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  for (const [pattern, to] of SLANG) out = out.replace(pattern, to);
  return out;
}

/** Bahasa jawaban mengikuti bahasa pesan, bukan hanya bahasa halaman. */
export function detectLang(text: string, fallback: Lang): Lang {
  const clean = ` ${normalize(text)} `;
  const english = (clean.match(/(?<= )(what|where|when|how|which|who|why|is|are|do|does|can|could|the|this|that|there|it|a|an|i|me|we|please|open|hours|price|much|have|any|want|would|like|book|table|my|your|you|for|with|without|and|something|recommend|real|near|need|show|tell|about|get)(?= )/g) || []).length;
  const indonesian = (clean.match(/(?<= )(apa|dimana|kapan|bagaimana|berapa|yang|ada|bisa|mau|saya|kamu|untuk|dengan|tidak|dan|jam|buka|tutup|pesan|harga|meja|orang|minta|tolong|dong|nih|sih|ya|sama|lagi|sudah|belum|boleh|ini|itu|di|ke|dari|sampai)(?= )/g) || []).length;
  if (english >= 2 && english > indonesian) return "en";
  if (indonesian >= 1 && indonesian >= english) return "id";
  return fallback;
}

/** Nama lain tiap menu. Yang lebih panjang dicocokkan lebih dulu, jadi "es latte" tidak terbaca sebagai "latte". */
const ALIASES: Record<string, string[]> = {
  espresso: ["espresso", "ekspreso", "espreso"],
  americano: ["americano", "amerikano", "kopi hitam", "black coffee", "long black"],
  "es-americano": ["es americano", "iced americano", "ice americano", "americano dingin", "americano es", "es kopi hitam"],
  cappuccino: ["cappuccino", "capuccino", "cappucino", "capucino", "kapucino"],
  latte: ["caffe latte", "cafe latte", "latte panas", "hot latte", "latte"],
  "es-latte": ["es latte", "iced latte", "ice latte", "latte dingin", "latte es"],
  "flat-white": ["flat white", "flatwhite"],
  piccolo: ["piccolo", "picolo"],
  "kopi-susu-aren": ["es kopi susu aren", "es kopi susu gula aren", "kopi susu gula aren", "kopi susu aren", "iced palm sugar latte", "palm sugar latte", "es kopi susu", "kopi susu", "kopi aren", "gula aren"],
  mocha: ["mochaccino", "mocha", "mocca", "moka"],
  affogato: ["affogato", "afogato"],
  v60: ["v60 seduh manual", "v60 pour over", "seduh manual", "manual brew", "pour over", "kopi filter", "filter coffee", "v60", "v 60"],
  "cold-brew": ["cold brew", "coldbrew"],
  "matcha-latte": ["es matcha latte", "iced matcha latte", "matcha latte", "green tea latte", "matcha"],
  cokelat: ["cokelat panas", "hot chocolate", "hot choco"],
  "es-cokelat": ["es cokelat", "iced chocolate", "ice chocolate", "cokelat dingin", "cokelat", "chocolate"],
  "lychee-tea": ["es teh leci", "iced lychee tea", "teh leci", "lychee tea", "lychee", "leci"],
  "jasmine-tea": ["teh melati", "jasmine tea", "teh panas", "teh tawar", "jasmine", "melati", "teh"],
  lemonade: ["lemonade", "limun", "lemon"],
  "nasi-goreng": ["nasi goreng kampung", "village style fried rice", "nasi goreng", "fried rice"],
  "katsu-bowl": ["chicken katsu rice bowl", "chicken katsu", "ayam katsu", "rice bowl", "katsu"],
  "aglio-olio": ["spaghetti aglio e olio", "spaghetti aglio olio", "aglio e olio", "aglio olio", "spaghetti", "spageti", "pasta"],
  "grilled-cheese": ["grilled cheese sandwich", "grilled cheese", "roti keju"],
  "club-sandwich": ["club sandwich", "sandwich"],
  "avocado-toast": ["avocado toast", "avo toast", "roti alpukat", "alpukat", "avocado"],
  "truffle-fries": ["truffle fries", "kentang goreng", "french fries", "kentang", "fries"],
  "roti-bakar": ["roti bakar mentega", "butter toast", "roti bakar"],
  croissant: ["butter croissant", "croissant", "croisant", "kroisan"],
  "pain-au-chocolat": ["pain au chocolat", "croissant cokelat", "chocolate croissant"],
  "almond-croissant": ["almond croissant", "croissant almond"],
  "cinnamon-roll": ["cinnamon roll", "cinnamon", "kayu manis"],
  "banana-bread": ["banana bread", "roti pisang", "bolu pisang"],
  "basque-cheesecake": ["basque burnt cheesecake", "burnt cheesecake", "cheese cake", "cheesecake"],
  tiramisu: ["tiramisu"],
  cookie: ["choco chip cookie", "choc chip cookie", "cookies", "cookie", "kukis"],
};

const ALIAS_LIST: { id: string; length: number; pattern: RegExp }[] = Object.entries(ALIASES)
  .flatMap(([id, names]) => names.map((alias) => ({ id, length: alias.length, pattern: new RegExp(`(?<![a-z0-9])${alias}(?:es|s)?(?![a-z0-9])`) })))
  .sort((a, b) => b.length - a.length);

const NUMBER_WORDS: Record<string, number> = {
  satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10,
  one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};
const COUNT = "\\d{1,2}|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|one|two|three|four|five|six|seven|eight|nine|ten";
const NUMBER = `(${COUNT})`;
const UNIT = "(?:x|buah|gelas|cangkir|cup|cups|porsi|pcs|biji|potong)";
const LEAD = new RegExp(`(?<![a-z0-9])(${COUNT}|an|a)\\s*${UNIT}?\\s*$`);
const TAIL = new RegExp(`^\\s*(?:x\\s*)?${NUMBER}(?:\\s*${UNIT})?(?![a-z0-9:.])`);

function toNumber(word: string): number {
  return /^\d+$/.test(word) ? Number(word) : NUMBER_WORDS[word] || 1;
}

export type Mention = { id: string; qty: number; hasQty: boolean; at: number };

/** Menu yang disebut dalam pesan, berikut jumlahnya kalau disebut ("2 es latte", "latte dua", "croissant x3"). */
export function findItems(normalized: string): Mention[] {
  let work = ` ${normalized} `;
  const found: Mention[] = [];
  for (const { id, pattern } of ALIAS_LIST) {
    for (;;) {
      const match = pattern.exec(work);
      if (!match) break;
      const at = match.index;
      // Bentuk jamak bahasa Inggris ("lattes") ikut terbaca, jadi panjangnya diambil dari yang cocok.
      const length = match[0].length;
      const lead = work.slice(0, at).match(LEAD);
      const tail = work.slice(at + length).match(TAIL);
      const qty = lead ? toNumber(lead[1]!) : tail ? toNumber(tail[1]!) : 1;
      // "a" atau "an" di depan nama menu hanya kata sandang, bukan jumlah yang disebut.
      const explicit = Boolean((lead && !/^(a|an)$/.test(lead[1]!)) || tail);
      if (!found.some((entry) => entry.id === id)) found.push({ id, qty: Math.min(9, Math.max(1, qty)), hasQty: explicit, at });
      // Bagian yang sudah terbaca dikosongkan, supaya nama yang lebih pendek tidak cocok di dalamnya.
      work = work.slice(0, at) + " ".repeat(length) + work.slice(at + length);
    }
  }
  return found.filter((entry) => MENU.some((item) => item.id === entry.id)).sort((a, b) => a.at - b.at);
}

/** "4 orang", "berempat", "for 4". */
export function findPax(normalized: string): number | null {
  const number = normalized.match(new RegExp(`${NUMBER}\\s*(?:orang|org|pax|people|persons|person|guests|tamu)`)) || normalized.match(new RegExp(`(?:untuk|for|table for|meja untuk)\\s*${NUMBER}(?![\\d.:])`));
  if (number) return Math.min(20, toNumber(number[1]!));
  const together: Record<string, number> = { berdua: 2, bertiga: 3, berempat: 4, berlima: 5, berenam: 6 };
  for (const [word, count] of Object.entries(together)) if (normalized.includes(word)) return count;
  return null;
}

/** "jam 7 malam", "19.30", "7pm" menjadi "19:00". */
export function findTime(normalized: string): string | null {
  const match =
    normalized.match(/(?:jam|pukul|at)\s*(\d{1,2})(?:[.:](\d{2}))?\s*(pagi|siang|sore|malam|am|pm)?/) ||
    normalized.match(/\b(\d{1,2})[.:](\d{2})\s*(pagi|siang|sore|malam|am|pm)?/) ||
    normalized.match(/\b(\d{1,2})()\s*(am|pm)\b/);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2] || 0);
  const part = match[3] || "";
  if (/sore|malam|pm/.test(part) && hour < 12) hour += 12;
  if (part === "siang" && hour < 11) hour += 12;
  // Tanpa keterangan, "jam 7" untuk reservasi hampir selalu berarti malam.
  if (!part && hour >= 1 && hour <= 6) hour += 12;
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, "0")}:${minute < 30 ? "00" : "30"}`;
}

/** 0 hari ini, 1 besok, 2 lusa. */
export function findDay(normalized: string): number | null {
  if (/\b(lusa|day after tomorrow)\b/.test(normalized)) return 2;
  if (/\b(besok|tomorrow)\b/.test(normalized)) return 1;
  if (/\b(hari ini|today|tonight|malam ini|nanti malam|sore ini|siang ini)\b/.test(normalized)) return 0;
  return null;
}

/** "di bawah 40 ribu", "under 40k", "maksimal 35000". */
export function findBudget(normalized: string): number | null {
  const match = normalized.match(/(?:di ?bawah|under|below|max|maks|maksimal|budget|kurang dari|less than|cuma punya|only have)\s*(?:rp\.?\s*)?(\d{2,3})(?:[.,]?(000)|\s*(k|rb|ribu))?/);
  if (!match) return null;
  const value = Number(match[1]) * 1000;
  return value >= 10000 && value <= 500000 ? value : null;
}
