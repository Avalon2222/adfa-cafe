import { ZONES } from "../../content/floor.ts";
import { BEANS, CATEGORIES, GROUPS, MENU, isDrink, itemById } from "../../content/menu.ts";
import type { Item } from "../../content/menu.ts";
import { site } from "../../content/site.ts";
import { rupiah } from "../i18n.ts";
import type { Lang } from "../i18n.ts";
import { PROMOS, REWARD_CAP, STAMPS_PER_REWARD, defaultOpts, unitPrice } from "../pricing.ts";
import { daypart } from "../seed.ts";
import { hm, hoursFor, openState, wib } from "../time.ts";
import { detectLang, findBudget, findDay, findItems, findPax, findTime, normalize } from "./nlu.ts";
import type { ChatAction, ChatContext, ChatReply } from "./types.ts";

/**
 * Mode cepat Bara: aturan yang berjalan di browser, tanpa server. Semua angka dan nama
 * diambil dari data situs, jadi jawabannya tidak pernah menyebut menu atau harga yang
 * tidak ada. Pertanyaan di luar aturan ini mengembalikan null dan diteruskan ke mode AI.
 */

type Say = (id: string, en: string) => string;

const LAST_ORDER_MINUTES = 30;

function list(names: string[], lang: Lang): string {
  if (names.length <= 1) return names.join("");
  const joiner = lang === "en" ? "and" : "dan";
  return `${names.slice(0, -1).join(", ")} ${joiner} ${names[names.length - 1]}`;
}

function firstSentence(text: string): string {
  const cut = text.indexOf(". ");
  return cut > 0 ? text.slice(0, cut + 1) : text;
}

const ALLERGEN: Record<string, [string, string]> = { susu: ["susu", "milk"], gluten: ["gluten", "gluten"], telur: ["telur", "egg"], kacang: ["kacang", "nuts"], kedelai: ["kedelai", "soy"] };

export function chips(lang: Lang, now: number): string[] {
  const part = daypart(wib(now).hour);
  const when = lang === "en" ? ["this morning", "for lunch", "this afternoon", "tonight"][part]! : ["pagi ini", "siang ini", "sore ini", "malam ini"][part]!;
  return lang === "en"
    ? [`What's good ${when}?`, "Open until what time?", "Order 2 iced palm sugar lattes", "Book a table for 4 at 7 pm", "Where is my order?"]
    : [`Rekomendasi ${when}`, "Buka sampai jam berapa?", "Pesan 2 es kopi susu aren", "Reservasi meja untuk 4 orang jam 7 malam", "Pesanan saya sampai mana?"];
}

export function greeting(ctx: ChatContext): ChatReply {
  const say: Say = (id, en) => (ctx.lang === "en" ? en : id);
  const part = daypart(wib(ctx.now).hour);
  const hello = say(["Selamat pagi", "Selamat siang", "Selamat sore", "Selamat malam"][part]!, ["Good morning", "Good afternoon", "Good afternoon", "Good evening"][part]!);
  const active = ctx.orders[0];
  const extra = active ? say(` Pesanan #${active.no} kamu ${statusWords(active.status, "id")}.`, ` Your order #${active.no} is ${statusWords(active.status, "en")}.`) : "";
  return {
    text: say(
      `${hello}! Saya Bara, asisten ADFA Cafe.${extra} Tanya menu, jam buka, atau minta saya memasukkan pesanan ke keranjang.`,
      `${hello}! I'm Bara, the ADFA Cafe assistant.${extra} Ask about the menu or opening hours, or have me put an order in your cart.`,
    ),
    chips: chips(ctx.lang, ctx.now),
  };
}

function statusWords(status: ChatContext["orders"][number]["status"], lang: Lang): string {
  if (status === "unpaid") return lang === "en" ? "waiting for its payment" : "tinggal menunggu pembayaran";
  if (lang === "en") return status === "new" ? "received and waiting for the bar" : status === "making" ? "being made" : "ready";
  return status === "new" ? "sudah diterima dan menunggu giliran" : status === "making" ? "sedang dibuat" : "sudah siap";
}

/** Tiga menu yang paling cocok dengan kata-kata pengunjung. */
export function recommend(text: string, ctx: ChatContext): { items: Item[]; why: [string, string] } {
  const part = daypart(wib(ctx.now).hour);
  const budget = findBudget(text);
  const noCoffee = /(tanpa|non|tidak|no|bukan|without|bebas)\s*(pakai |pake |minum |suka |ber|ada )?(kopi|coffee|kafein|caffeine|ngopi)|decaf|caffeine free|untuk anak|for kids/.test(text);
  const cold = /(cuaca|lagi|hari|udara)\s*(nya\s*)?panas|gerah|haus|thirsty|dingin|\bes\b|iced|cold|segar|refreshing|fresh/.test(text);
  const hot = !cold && /\b(panas|hangat|hot|warm)\b|hujan|rain|kedinginan/.test(text);
  const food = /\b(lapar|makan|hungry|food|lunch|dinner|sarapan|breakfast|kenyang|makanan|meal|brunch)\b/.test(text);
  const pastry = /\b(ngemil|snack|cemilan|camilan|pastry|kue|cake|dessert|teman kopi|pencuci mulut|manis manis|something sweet)\b/.test(text);
  const sweet = /\b(manis|sweet|legit)\b/.test(text);
  const strong = /\b(strong|kuat|pahit|bitter|pekat|bold|nendang|melek|ngantuk|begadang|kantuk|sleepy|wake)\b/.test(text);
  const creamy = /\b(creamy|milky|lembut|smooth|ringan|light|susu)\b/.test(text);
  const fresh = /\b(segar|fresh|asam|fruity|buah|refreshing)\b/.test(text);
  const vegetarian = /\b(vegetarian|vegan|tanpa daging|no meat|meatless)\b/.test(text);
  const cheap = /\b(murah|hemat|cheap|affordable|terjangkau|paling murah|cheapest)\b/.test(text);
  const star = /\b(signature|andalan|terlaris|best seller|bestseller|favorit|favorite|favourite|populer|popular|paling laku)\b/.test(text);

  let pool = MENU.filter((item) => !ctx.soldOut.includes(item.id));
  const reasons: [string, string][] = [];
  const keep = (test: (item: Item) => boolean, id: string, en: string) => {
    const next = pool.filter(test);
    if (next.length) {
      pool = next;
      reasons.push([id, en]);
    }
  };

  if (food) keep((item) => item.cat === "makanan", "mengenyangkan", "filling");
  else if (pastry) keep((item) => item.cat === "pastry", "manis dan ringan", "sweet and light");
  else if (noCoffee || cold || hot || strong || creamy || fresh || sweet) keep(isDrink, "", "");
  if (noCoffee) keep((item) => !item.coffee, "tanpa kopi", "coffee-free");
  if (cold) keep((item) => item.temp === "dingin", "dingin", "cold");
  if (hot) keep((item) => item.temp === "panas", "hangat", "warm");
  if (strong) keep((item) => item.profile === "kuat", "kopinya terasa", "coffee-forward");
  if (creamy && !strong) keep((item) => item.profile === "creamy", "lembut", "smooth");
  if (fresh) keep((item) => item.profile === "segar", "segar", "refreshing");
  if (sweet && !food && !pastry) keep((item) => item.profile === "manis" || item.cat === "pastry", "manis", "sweet");
  if (vegetarian) keep((item) => item.tags.includes("vegetarian") || isDrink(item) || item.cat === "pastry", "tanpa daging", "meat-free");
  if (budget) keep((item) => unitPrice(item, defaultOpts(item)) <= budget, `di bawah ${rupiah(budget)}`, `under ${rupiah(budget)}`);
  if (star) keep((item) => item.tags.includes("signature") || item.tags.includes("favorit"), "paling sering dipesan", "most ordered");

  const score = (item: Item) => item.pop[part] + (item.tags.includes("signature") ? 4 : 0) + (item.tags.includes("favorit") ? 3 : 0) + (item.tags.includes("baru") ? 1 : 0);
  const ranked = [...pool].sort((a, b) => (cheap ? a.price - b.price : score(b) - score(a)));
  if (cheap) reasons.push(["paling ramah di kantong", "easiest on the wallet"]);

  let items = ranked.slice(0, 3);
  // Tanpa petunjuk apa pun, beri satu kopi, satu bukan kopi, dan satu teman minum.
  if (!reasons.length) {
    const best = (test: (item: Item) => boolean) => ranked.find(test);
    items = [best((item) => item.coffee && isDrink(item)), best((item) => !item.coffee && isDrink(item)), best((item) => item.cat === "pastry")].filter((item): item is Item => Boolean(item));
  }
  const named = reasons.filter(([id]) => id);
  return { items, why: [list(named.map(([id]) => id), "id"), list(named.map(([, en]) => en), "en")] };
}

function describe(item: Item, ctx: ChatContext, say: Say): string {
  const lang = ctx.lang;
  const parts = [`${item.name[lang]}, ${rupiah(unitPrice(item, defaultOpts(item)))}. ${item.desc[lang]}`];
  if (item.allergens.length) parts.push(say(`Mengandung ${list(item.allergens.map((entry) => ALLERGEN[entry]![0]), "id")}.`, `Contains ${list(item.allergens.map((entry) => ALLERGEN[entry]![1]), "en")}.`));
  if (item.groups.includes("susu")) parts.push(say("Susunya bisa diganti oat atau rendah lemak.", "The milk can be swapped for oat or low-fat."));
  if (ctx.soldOut.includes(item.id)) parts.push(say("Hari ini sedang habis.", "It is sold out today."));
  return parts.join(" ");
}

function promoLines(lang: Lang): string {
  return PROMOS.map((promo) => {
    const label = promo.label[lang];
    const min = label.includes(rupiah(promo.min)) ? "" : lang === "en" ? ` (minimum spend ${rupiah(promo.min)})` : ` (minimal belanja ${rupiah(promo.min)})`;
    return `${promo.code}: ${label}${min}.`;
  }).join(" ");
}

function hoursLine(say: Say, lang: Lang): string {
  const week = hoursFor(1);
  const end = hoursFor(6);
  return say(`Senin sampai Jumat ${hm(week.open, lang)}–${hm(week.close, lang)}, Sabtu dan Minggu ${hm(end.open, lang)}–${hm(end.close, lang)}.`, `Monday to Friday ${hm(week.open, lang)}–${hm(week.close, lang)}, Saturday and Sunday ${hm(end.open, lang)}–${hm(end.close, lang)}.`);
}

/** Jawaban mode cepat, atau null kalau pertanyaannya di luar yang bisa dijawab aturan. */
export function answer(raw: string, context: ChatContext): ChatReply | null {
  const text = normalize(raw);
  if (!text) return null;
  const lang = detectLang(raw, context.lang);
  const ctx: ChatContext = { ...context, lang };
  const say: Say = (id, en) => (lang === "en" ? en : id);
  const mentions = findItems(text);
  const has = (pattern: RegExp) => pattern.test(text);

  // Terima kasih
  if (has(/\bterimakasih\b/) && text.split(" ").length <= 5) {
    return { text: say("Sama-sama. Kalau butuh apa-apa lagi, panggil saja saya.", "You're welcome. Call me if you need anything else.") };
  }

  // Status pesanan
  if (has(/\b(pesanan|orderan)\b.*\b(saya|mana|status|sampai|jadi|siap|belum|sudah|lama)\b|\bstatus\b|\blacak\b|\btrack\b|\bmy order\b|\border status\b|\bwhere.*\border\b|\bis my (order|coffee|food|drink) ready\b|sudah (jadi|siap)|berapa lama lagi|how long/)) {
    if (!ctx.orders.length) {
      return {
        text: say("Belum ada pesanan yang sedang berjalan dari perangkat ini. Mau saya bantu pilih menu?", "There is no order in progress from this device. Shall I help you choose something?"),
        buttons: [{ label: say("Buka menu", "Open the menu"), action: { type: "go", to: "menu" } }],
      };
    }
    const lines = ctx.orders.slice(0, 2).map((order) => {
      const wait = order.status === "making" && order.secondsLeft > 0 ? say(`, kira-kira ${order.secondsLeft} detik lagi`, `, about ${order.secondsLeft} seconds to go`) : "";
      return say(`Pesanan #${order.no} (${order.where}) ${statusWords(order.status, "id")}${wait}.`, `Order #${order.no} (${order.where}) is ${statusWords(order.status, "en")}${wait}.`);
    });
    return { text: lines.join(" "), buttons: [{ label: say("Lacak pesanan", "Track the order"), action: { type: "go", to: "pesanan" } }] };
  }

  // Reservasi
  if (has(/\b(reservasi|reserve|reservation|booking|book|pesan meja|pesan tempat|meja untuk|table for|tempat untuk|ruang rapat|meeting room)\b/)) {
    const pax = findPax(text);
    const time = findTime(text);
    const day = findDay(text);
    const meeting = has(/ruang rapat|meeting room|rapat|meeting/);
    if (pax && pax > 8) {
      return {
        text: say(`Reservasi lewat situs sampai 8 orang per meja. Untuk ${pax} orang, hubungi kami lewat WhatsApp supaya mejanya bisa digabung.`, `Online bookings take up to 8 people per table. For ${pax}, message us on WhatsApp so we can join tables for you.`),
        buttons: [{ label: say("Lihat kontak", "See contact details"), action: { type: "go", to: "kunjungi" } }],
      };
    }
    const query = [pax ? `orang=${pax}` : "", time ? `jam=${time}` : "", day !== null ? `hari=${day}` : ""].filter(Boolean).join("&");
    const whenId = [day === 0 ? "hari ini" : day === 1 ? "besok" : day === 2 ? "lusa" : "", time ? `pukul ${time.replace(":", ".")}` : ""].filter(Boolean).join(" ");
    const whenEn = [day === 0 ? "today" : day === 1 ? "tomorrow" : day === 2 ? "the day after tomorrow" : "", time ? `at ${time}` : ""].filter(Boolean).join(" ");
    const detail = pax || time || day !== null;
    return {
      text: detail
        ? say(
            `Bisa. Formulirnya saya isi dulu${pax ? ` untuk ${pax} orang` : ""}${whenId ? ` ${whenId}` : ""}. Tinggal pilih ${meeting ? "meja M1 (ruang rapat)" : "meja"} di denah, isi nama, lalu konfirmasi. Gratis, dan meja ditahan 15 menit.`,
            `Sure. I've filled in the form${pax ? ` for ${pax}` : ""}${whenEn ? ` ${whenEn}` : ""}. Pick ${meeting ? "table M1 (the meeting room)" : "a table"} on the floor plan, add your name and confirm. It's free, and we hold the table for 15 minutes.`,
          )
        : meeting
          ? say(`Ruang rapat kami tertutup, ada layar 55 inci, dan muat sampai 8 orang. Pesan lewat halaman reservasi dengan memilih meja M1.`, `Our meeting room is private, has a 55-inch screen and seats up to 8. Book it on the reservation page by choosing table M1.`)
          : say("Reservasi gratis untuk 1 sampai 8 orang, sampai 14 hari ke depan. Pilih tanggal, jam, lalu mejanya langsung di denah.", "Booking is free for 1 to 8 people, up to 14 days ahead. Choose the date and time, then pick your table on the floor plan."),
      buttons: [{ label: say("Buka reservasi", "Open bookings"), action: { type: "go", to: "reservasi", query } }],
    };
  }

  // Panduan seduh di rumah
  if (has(/\b(seduh|brew|takaran|rasio|ratio|resep|recipe)\b/) && has(/\b(rumah|home|cara|how to|how do|sendiri|french press|aeropress|tubruk)\b/) && !has(/\b(pesan|order|harga|berapa|price|how much|cost)\b/)) {
    return {
      text: say("Ada kalkulator seduh di halaman depan: pilih V60, French press, tubruk, atau cold brew, geser jumlah cangkir, dan takaran kopi, air, suhu, serta waktunya langsung muncul.", "There is a brew calculator on the home page: choose V60, French press, tubruk or cold brew, set the number of cups, and the dose, water, temperature and time appear straight away."),
      buttons: [{ label: say("Buka kalkulator seduh", "Open the brew calculator"), action: { type: "go", to: "biji" } }],
    };
  }

  const wantsOrder = has(/\b(pesan|order|mau|minta|tambah|tambahin|tambahkan|add|beli|want|i ll have|i d like|id like|get me|can i get|give me|masukin|masukkan|bungkus)\b/);
  const asksPrice = has(/\b(harga|berapa|price|how much|cost)\b/);

  // Memasukkan menu ke keranjang
  const explicit = mentions.some((entry) => entry.hasQty);
  const asking = has(/\b(tanya|ask|apa|apakah|ada|pakai|pake|isinya|rasanya|what|which|does|is it|kenapa|why|bagaimana|beda|bedanya|difference|versus|vs|atau|or|enak mana)\b/);
  if (mentions.length && !asksPrice && (explicit || (wantsOrder && !asking))) {
    const added = mentions.filter((entry) => !ctx.soldOut.includes(entry.id));
    const gone = mentions.filter((entry) => ctx.soldOut.includes(entry.id));
    if (!added.length) {
      const names = gone.map((entry) => itemById(entry.id)!.name[lang]);
      const first = itemById(gone[0]!.id)!;
      const part = daypart(wib(ctx.now).hour);
      const other = MENU.filter((item) => item.cat === first.cat && !ctx.soldOut.includes(item.id)).sort((a, b) => b.pop[part] - a.pop[part]).slice(0, 3);
      return { text: say(`Maaf, ${list(names, "id")} sedang habis hari ini. Ini yang sejenis dan masih ada:`, `Sorry, ${list(names, "en")} ${names.length > 1 ? "are" : "is"} sold out today. These are the closest still available:`), items: other.map((item) => item.id) };
    }
    const total = added.reduce((sum, entry) => sum + unitPrice(itemById(entry.id)!, defaultOpts(itemById(entry.id)!)) * entry.qty, 0);
    const names = added.map((entry) => `${entry.qty}× ${itemById(entry.id)!.name[lang]}`);
    const custom = added.find((entry) => itemById(entry.id)!.groups.length > 0);
    const run: ChatAction[] = added.map((entry) => ({ type: "add", item: entry.id, qty: entry.qty }));
    return {
      text:
        say(`Sudah masuk keranjang: ${list(names, "id")}, ${rupiah(total)}.`, `Added to your cart: ${list(names, "en")}, ${rupiah(total)}.`) +
        (custom ? say(" Saya pakai pilihan standar. Kalau mau ukuran, susu, atau gula yang lain, atur dari halaman menunya.", " I used the standard options. For another size, milk or sweetness, set it from the item's page.") : "") +
        (gone.length ? say(` ${list(gone.map((entry) => itemById(entry.id)!.name.id), "id")} sedang habis, jadi tidak ikut.`, ` ${list(gone.map((entry) => itemById(entry.id)!.name.en), "en")} ${gone.length > 1 ? "are" : "is"} sold out, so I left ${gone.length > 1 ? "them" : "it"} out.`) : ""),
      run,
      buttons: [
        { label: say("Lihat keranjang", "View cart"), action: { type: "cart" } },
        ...(custom ? [{ label: say(`Atur ${itemById(custom.id)!.name.id}`, `Customise ${itemById(custom.id)!.name.en}`), action: { type: "open", item: custom.id } as ChatAction }] : []),
      ],
    };
  }

  // Harga satu menu, atau penjelasan menu yang disebut
  if (mentions.length) {
    const items = mentions.slice(0, 3).map((entry) => itemById(entry.id)!);
    if (items.length === 1) {
      const item = items[0]!;
      const sold = ctx.soldOut.includes(item.id);
      return {
        text: describe(item, ctx, say),
        items: [item.id],
        buttons: sold ? [] : [{ label: say("Masukkan ke keranjang", "Add to cart"), action: { type: "add", item: item.id, qty: 1 } }],
      };
    }
    return { text: say(`${list(items.map((item) => `${item.name.id} ${rupiah(item.price)}`), "id")}. Ketuk kartunya untuk melihat isi dan pilihannya.`, `${list(items.map((item) => `${item.name.en} ${rupiah(item.price)}`), "en")}. Tap a card to see what's in it and the options.`), items: items.map((item) => item.id) };
  }

  // Rekomendasi
  if (
    has(/\b(rekomendasi|rekomen|recommend|recommendation|saran|sarankan|suggest|enak|best|favorit|favorite|favourite|terlaris|best seller|bestseller|signature|andalan|bingung|populer|popular|what s good|whats good|what should|pilihkan|pilihin)\b/) ||
    has(/\b(segar|dingin|iced|cold|manis|sweet|strong|kuat|pahit|bitter|pekat|creamy|milky|hangat|warm|lapar|hungry|ngemil|snack|cemilan|camilan|dessert|murah|cheap|hemat|vegetarian|vegan|ngantuk|sleepy|haus|thirsty|gerah|sarapan|breakfast|lunch|brunch)\b/) ||
    has(/(tanpa|non|tidak|no|without)\s*(pakai |pake |minum |suka )?(kopi|coffee|kafein|caffeine)|decaf/) ||
    findBudget(text) !== null
  ) {
    const { items, why } = recommend(text, ctx);
    if (items.length) {
      const reason = lang === "en" ? why[1] : why[0];
      return {
        text: reason ? say(`Untuk yang ${reason}, ini yang paling sering dipesan jam segini:`, `For something ${reason}, these are the most ordered at this hour:`) : say("Ini tiga yang paling sering dipesan jam segini: satu kopi, satu tanpa kopi, dan satu teman minumnya.", "Here are three favourites at this hour: one coffee, one without coffee, and something to go with them."),
        items: items.map((item) => item.id),
        chips: say("Yang tanpa kopi|Yang dingin dan segar|Di bawah 35 ribu", "Something without coffee|Something cold and fresh|Under 35k").split("|"),
      };
    }
  }

  // Jam buka
  if (has(/\b(buka|tutup|open|opening|close|closing|closed|hours|operasional|jam berapa|sampai jam|last order|pesanan terakhir)\b/) && !has(/\b(buka (menu|keranjang|reservasi))\b/)) {
    const state = openState(ctx.now);
    const now = state.open
      ? say(`Sekarang buka sampai ${hm(state.closesAt, lang)}, pesanan terakhir ${hm(state.closesAt - LAST_ORDER_MINUTES, lang)}.`, `We're open now until ${hm(state.closesAt, lang)}, with last orders at ${hm(state.closesAt - LAST_ORDER_MINUTES, lang)}.`)
      : say(`Sekarang tutup. Buka lagi ${state.opensToday ? "hari ini" : "besok"} pukul ${hm(state.opensAt, lang)}.`, `We're closed right now and open again ${state.opensToday ? "today" : "tomorrow"} at ${hm(state.opensAt, lang)}.`);
    return { text: `${now} ${hoursLine(say, lang)}`, buttons: [{ label: say("Jam buka dan alamat", "Hours and address"), action: { type: "go", to: "kunjungi" } }] };
  }

  // Lokasi
  if (has(/\b(alamat|lokasi|dimana|where|address|location|arah|maps|peta|mrt|parkir|parking|ke sana|directions|how to get)\b/)) {
    const transit = site.transit[lang];
    return {
      text: say(`Kami di ${site.address.street}, ${site.address.area}, ${site.address.city}. ${transit[0]}. ${transit[1]}.`, `We're at ${site.address.street}, ${site.address.area}, South Jakarta. ${transit[0]}. ${transit[1]}.`),
      buttons: [{ label: say("Lihat alamat dan jam buka", "See address and hours"), action: { type: "go", to: "kunjungi" } }],
    };
  }

  // Wi-Fi dan tempat kerja
  if (has(/\b(wifi|internet|stopkontak|colokan|outlet|socket|charging|cas|laptop|kerja|wfc|work|working|nugas|tenang|quiet|belajar|study)\b/)) {
    return {
      text: say(`${site.wifi.id}. Untuk bekerja, bangku jendela paling nyaman: ${ZONES.jendela.note.id.toLowerCase()}. Butuh ruang tertutup? Ruang rapat muat sampai 8 orang.`, `${site.wifi.en}. For working, the window seats are best: ${ZONES.jendela.note.en.toLowerCase()}. Need a private space? The meeting room seats up to 8.`),
      buttons: [{ label: say("Lihat ruangnya", "See the space"), action: { type: "go", to: "ruang" } }, { label: say("Reservasi meja", "Book a table"), action: { type: "go", to: "reservasi" } }],
    };
  }

  // Panggilan dari meja
  if (has(/\b(panggil|panggilkan|call)\b.*\b(pelayan|waiter|waitress|staf|staff|mas|mbak|orang)\b|\b(pelayan|waiter)\b|\b(minta|ask for|bring)\b.*\b(air putih|water|sendok|garpu|cutlery|tisu|bon|bill)\b/)) {
    return {
      text: say("Pasang nomor meja kamu di halaman menu, lalu ketuk Panggil pelayan, Minta air putih, Alat makan, atau Minta bon. Kasir langsung mendengar bunyinya dan melihat nomor mejamu.", "Set your table on the menu page, then tap Call a waiter, Ask for water, Cutlery or Ask for the bill. The cashier hears it at once and sees your table number."),
      buttons: [{ label: say("Buka menu", "Open the menu"), action: { type: "go", to: "menu" } }],
    };
  }

  // Cara bayar
  if (has(/\b(bayar|pembayaran|payment|pay|qris|cash|tunai|debit|kredit|credit|gopay|ovo|dana|transfer|pajak|tax|service charge|pb1)\b/)) {
    return {
      text: say("Di kasir kami menerima tunai, QRIS, dan kartu debit. Pesanan lewat web bisa langsung dibayar pakai QR dari meja, bisa patungan sampai 8 orang, atau dibayar di kasir. Semua harga sudah termasuk PB1 10 persen, tanpa biaya layanan. Karena ini situs konsep, pembayaran QR-nya simulasi dan tidak ada uang yang berpindah.", "At the counter we take cash, QRIS and debit cards. Web orders can be paid right at the table with a QR code, split between up to 8 people, or at the counter. All prices include the 10 percent tax, with no service charge. As this is a concept site, the QR payment is simulated and no money moves."),
    };
  }

  // Member
  if (has(/\b(member|membership|stempel|stamp|stamps|poin|point|points|loyalty|reward|kartu member)\b/)) {
    const mine = ctx.member
      ? say(` Kamu sekarang punya ${ctx.member.stamps} dari ${STAMPS_PER_REWARD} stempel${ctx.member.rewards ? ` dan ${ctx.member.rewards} minuman gratis yang belum dipakai` : ""}.`, ` You currently have ${ctx.member.stamps} of ${STAMPS_PER_REWARD} stamps${ctx.member.rewards ? ` and ${ctx.member.rewards} free ${ctx.member.rewards === 1 ? "drink" : "drinks"} waiting` : ""}.`)
      : "";
    return {
      text: say(`Member gratis. Tiap minuman memberi 1 stempel, dan ${STAMPS_PER_REWARD} stempel ditukar satu minuman gratis sampai ${rupiah(REWARD_CAP)}. Di bulan lahir ada satu pastry gratis.${mine}`, `Membership is free. Every drink earns 1 stamp, and ${STAMPS_PER_REWARD} stamps buy a free drink worth up to ${rupiah(REWARD_CAP)}. You also get a free pastry in your birthday month.${mine}`),
      buttons: [{ label: ctx.member ? say("Buka kartu member", "Open my card") : say("Daftar member", "Join now"), action: { type: "go", to: "member" } }],
    };
  }

  // Promo
  if (has(/\b(promo|diskon|discount|voucher|kode|code|potongan|coupon|kupon)\b/)) {
    return {
      text: say(`Ada dua kode yang berlaku. ${promoLines("id")} Masukkan kodenya di keranjang.`, `Two codes are running. ${promoLines("en")} Enter the code in your cart.`),
      buttons: [{ label: say("Buka menu", "Open the menu"), action: { type: "go", to: "menu" } }],
    };
  }

  // Pantangan dan alergi
  if (has(/\b(vegetarian|vegan|halal|alergi|allergy|allergic|allergen|alergen|gluten|laktosa|lactose|oat|dairy|kacang|nut|nuts|telur|egg|babi|pork|alkohol|alcohol)\b/)) {
    const veg = MENU.filter((item) => item.tags.includes("vegetarian")).map((item) => item.name[lang]);
    const oat = GROUPS.susu?.choices.find((choice) => choice.id === "oat");
    return {
      text: say(
        `Dapur kami tidak memakai babi atau alkohol, tetapi belum bersertifikat halal. Minuman bersusu bisa diganti oat milk${oat?.price ? ` (+${rupiah(oat.price)})` : ""}. Menu tanpa daging: ${list(veg, "id")}. Alergen tiap menu tertulis di halaman menunya.`,
        `Our kitchen uses no pork or alcohol, but is not halal-certified yet. Milk drinks can be made with oat milk${oat?.price ? ` (+${rupiah(oat.price)})` : ""}. Meat-free dishes: ${list(veg, "en")}. Allergens are listed on each item's page.`,
      ),
      buttons: [{ label: say("Buka menu", "Open the menu"), action: { type: "go", to: "menu" } }],
    };
  }

  // Biji kopi
  if (has(/\b(biji|beans|bean|roast|sangrai|gayo|kintamani|toraja|bajawa|flores|origin|single origin|beli kopi|kopi bubuk|200 gram)\b/)) {
    return {
      text: say(`Kami menjual empat biji Nusantara per kantong 200 gram: ${BEANS.map((bean) => `${bean.name} ${rupiah(bean.price)}`).join(", ")}. Semua bisa digiling sesuai alat seduhmu, dan bisa dicoba dulu lewat V60.`, `We sell four Indonesian beans in 200 g bags: ${BEANS.map((bean) => `${bean.name} ${rupiah(bean.price)}`).join(", ")}. All can be ground for your brewer, and you can try them first as a V60.`),
      buttons: [{ label: say("Lihat biji dan rasanya", "See the beans"), action: { type: "go", to: "biji" } }],
    };
  }

  // Antar
  if (has(/\b(delivery|deliver|antar|kirim|gofood|grabfood|shopeefood|ojol|diantar)\b/)) {
    return {
      text: say("Kami belum melayani pesan antar. Pesan dulu dari web lalu ambil sendiri di bar: biasanya siap sekitar 15 menit, dan waktunya bisa kamu pilih di keranjang.", "We don't deliver yet. Order ahead on the web and collect at the bar: it is usually ready in about 15 minutes, and you choose the time in your cart."),
      buttons: [{ label: say("Buka menu", "Open the menu"), action: { type: "go", to: "menu" } }],
    };
  }

  // Fasilitas
  if (has(/\b(pet|pets|anjing|kucing|dog|cat|hewan|smoking|merokok|rokok|vape|smoke)\b/)) {
    return {
      text: say("Hewan peliharaan dan merokok boleh di teras, di bawah pohon ketapang. Ruang dalam ber-AC dan bebas rokok.", "Pets and smoking are welcome on the terrace, under the ketapang tree. Indoors is air-conditioned and smoke-free."),
      buttons: [{ label: say("Lihat ruangnya", "See the space"), action: { type: "go", to: "ruang" } }],
    };
  }
  if (has(/\b(anak|kids|kid|children|baby|bayi|stroller|kursi bayi|high chair)\b/)) {
    return { text: say("Anak-anak boleh ikut. Ada kursi bayi, dan sudut sofa paling lega untuk stroller. Untuk minumannya ada cokelat, teh, dan lemonade tanpa kafein.", "Children are welcome. We have baby chairs, and the sofa corner has the most room for a stroller. For drinks there's chocolate, tea and lemonade without caffeine.") };
  }
  if (has(/\b(musala|mushola|musholla|prayer|sholat|salat|toilet|kursi roda|wheelchair|akses|accessible)\b/)) {
    return { text: say("Ada musala kecil dan toilet di lantai yang sama, dan jalur landai untuk kursi roda di pintu samping.", "There is a small prayer room and a toilet on the same floor, and a wheelchair ramp at the side door.") };
  }
  if (has(/\b(outdoor|teras|terrace|sofa|ac|kursi|seat|seats|kapasitas|capacity|tempat duduk|area)\b/)) {
    return {
      text: say(`Ada ${site.seats} kursi di lima area: jendela, ruang tengah, sudut sofa, teras, dan ruang rapat. Ruang dalam ber-AC dan bebas rokok, teras di luar ruangan.`, `There are ${site.seats} seats across five areas: window, main room, sofa corner, terrace and meeting room. Indoors is air-conditioned and smoke-free, and the terrace is outside.`),
      buttons: [{ label: say("Lihat ruangnya", "See the space"), action: { type: "go", to: "ruang" } }],
    };
  }

  // Acara dan rombongan
  if (has(/\b(acara|event|ulang tahun|birthday|private|sewa|rombongan|group|kantor|arisan|gathering|rapat|meeting)\b/)) {
    return {
      text: say("Untuk rapat atau kumpul kecil, ruang rapat kami tertutup, ada layar 55 inci, dan muat sampai 8 orang: pesan dari halaman reservasi dengan memilih meja M1. Untuk rombongan lebih besar, hubungi kami lewat WhatsApp.", "For a meeting or a small get-together, our meeting room is private, has a 55-inch screen and seats up to 8: book it on the reservation page by choosing table M1. For larger groups, message us on WhatsApp."),
      buttons: [{ label: say("Buka reservasi", "Open bookings"), action: { type: "go", to: "reservasi" } }],
    };
  }

  // Kontak
  if (has(/\b(kontak|contact|telepon|telp|phone|nomor|whatsapp|wa|email|instagram|ig|hubungi|reach)\b/)) {
    return {
      text: say(`Telepon ${site.phone} atau email ${site.email}. Nomor itu hanya contoh, karena ADFA Cafe adalah situs konsep.`, `Call ${site.phone} or email ${site.email}. The number is a placeholder, as ADFA Cafe is a concept site.`),
      buttons: [{ label: say("Lihat kontak", "See contact details"), action: { type: "go", to: "kunjungi" } }],
    };
  }

  // Keranjang
  if (has(/\b(keranjang|cart|checkout|basket)\b/)) {
    return {
      text: ctx.cartCount ? say(`Ada ${ctx.cartCount} item di keranjang kamu.`, `You have ${ctx.cartCount} ${ctx.cartCount === 1 ? "item" : "items"} in your cart.`) : say("Keranjang kamu masih kosong. Sebut saja menunya, misalnya \"pesan 2 es latte\", nanti saya masukkan.", "Your cart is empty. Just name what you'd like, for example \"order 2 iced lattes\", and I'll add it."),
      buttons: ctx.cartCount ? [{ label: say("Lihat keranjang", "View cart"), action: { type: "cart" } }] : [{ label: say("Buka menu", "Open the menu"), action: { type: "go", to: "menu" } }],
    };
  }

  // Tentang situs ini
  if (has(/\b(demo|asli|beneran|real|fiktif|fake|adfa stones|adfastones|website ini|situs ini|this site|this website)\b|siapa (yang )?(buat|bikin|membuat|untuk)|who (made|built)/)) {
    return {
      text: say(`ADFA Cafe adalah proyek konsep buatan ${site.maker.name}. Kafenya fiktif, tetapi sistemnya bekerja sungguhan: pesanan dari HP, pembayaran QR, kasir, layar dapur, dan dashboard saling terhubung langsung di semua perangkat.`, `ADFA Cafe is a concept project by ${site.maker.name}. The cafe is fictional, but the system is real: phone orders, QR payments, the POS, the kitchen screen and the dashboard are connected live across devices.`),
      buttons: [{ label: say("Buka panggung demo", "Open the demo stage"), action: { type: "go", to: "demo" } }],
    };
  }

  // Tentang Bara
  if (has(/\b(siapa kamu|kamu siapa|who are you|bot|robot|manusia|human|bara|namamu|your name|bisa apa|what can you do|help|bantuan|tolong)\b/)) {
    return {
      text: say("Saya Bara, asisten ADFA Cafe. Saya bisa menjawab soal menu, harga, jam buka, dan reservasi, memberi rekomendasi, memasukkan pesanan ke keranjang, dan mengecek pesanan yang sedang dibuat.", "I'm Bara, the ADFA Cafe assistant. I can answer questions about the menu, prices, hours and bookings, suggest something, put an order in your cart and check on an order in progress."),
      chips: chips(lang, ctx.now),
    };
  }

  // Harga secara umum
  if (asksPrice || has(/\b(harga|mahal|range|kisaran)\b/)) {
    const range = CATEGORIES.map((category) => {
      const prices = MENU.filter((item) => item.cat === category.id).map((item) => item.price);
      return `${category.name[lang]} ${rupiah(Math.min(...prices))}–${rupiah(Math.max(...prices)).replace("Rp ", "")}`;
    });
    return { text: say(`Kisaran harganya: ${range.join(", ")}. Semua sudah termasuk pajak.`, `Prices range: ${range.join(", ")}. Tax is included.`), buttons: [{ label: say("Buka menu", "Open the menu"), action: { type: "go", to: "menu" } }] };
  }

  // Menu secara umum, atau mau pesan tetapi belum menyebut apa
  if (wantsOrder || has(/\b(menu|minuman|makanan|drinks|drink|food|kopi|coffee|teh|tea|pastry)\b/)) {
    const { items } = recommend(text, ctx);
    return {
      text: say(`Ada ${MENU.length} menu: kopi, minuman tanpa kopi, makanan, dan pastry. Sebut saja yang kamu mau, misalnya "pesan 2 es latte", atau mulai dari tiga ini:`, `There are ${MENU.length} items: coffee, coffee-free drinks, food and pastry. Just name what you'd like, for example "order 2 iced lattes", or start with these three:`),
      items: items.map((item) => item.id),
      buttons: [{ label: say("Buka menu lengkap", "Open the full menu"), action: { type: "go", to: "menu" } }],
    };
  }

  // Sapaan
  if (has(/^(hai|halo|hallo|helo|hello|hi|hey|pagi|siang|sore|malam|selamat|assalamualaikum|permisi|p|tes|test)\b/) && text.split(" ").length <= 4) return greeting(ctx);

  return null;
}

/** Dipakai kalau mode AI tidak tersedia dan aturan di atas tidak menemukan jawabannya. */
export function fallback(ctx: ChatContext): ChatReply {
  const say: Say = (id, en) => (ctx.lang === "en" ? en : id);
  return {
    text: say("Yang itu belum bisa saya jawab dengan pasti, jadi lebih baik tanyakan ke barista di bar. Yang bisa saya bantu sekarang:", "I can't answer that one for certain, so it's best to ask the barista at the bar. Here is what I can help with right now:"),
    chips: chips(ctx.lang, ctx.now),
  };
}
