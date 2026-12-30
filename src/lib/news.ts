import { itemById } from "../content/menu.ts";
import { rupiah } from "./i18n.ts";
import type { Lang } from "./i18n.ts";
import type { CallKind, Feed } from "./room.ts";
import type { Tune } from "./alerts.ts";

/** Kalimat untuk tiap kabar di sesi demo: dipakai daftar aktivitas, kartu pemberitahuan, dan suara pengumuman. */
export type News = { icon: string; tone: "good" | "info" | "warn" | "plain"; title: string; text: string };

const CALL_WORDS: Record<CallKind, [string, string]> = {
  pelayan: ["memanggil pelayan", "is calling a waiter"],
  air: ["minta air putih", "would like water"],
  alat: ["minta alat makan", "needs cutlery"],
  bon: ["minta bon", "is asking for the bill"],
};

export function placeOf(entry: Pick<Feed, "table" | "mode">, lang: Lang): string {
  if (entry.table) return lang === "en" ? `table ${entry.table}` : `meja ${entry.table}`;
  if (entry.mode === "pickup") return lang === "en" ? "pick-up" : "ambil sendiri";
  return lang === "en" ? "takeaway" : "bawa pulang";
}

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function describeFeed(entry: Feed, lang: Lang): News {
  const L = (id: string, en: string) => (lang === "en" ? en : id);
  const no = `#${entry.no ?? "?"}`;
  const place = upper(placeOf(entry, lang));
  const who = entry.name ? ` · ${entry.name}` : "";
  const money = rupiah(entry.amount || 0);
  switch (entry.kind) {
    case "seat":
      return { icon: "qr", tone: "info", title: L(`Meja ${entry.table} terisi`, `Table ${entry.table} is taken`), text: L("Tamu membuka menu lewat QR meja", "A guest opened the menu from the table QR") };
    case "order":
      if (entry.pay === "nanti") return { icon: "bag", tone: "good", title: L(`Pesanan ${no} masuk`, `Order ${no} is in`), text: L(`${place}${who} · ${money}, bayar di kasir`, `${place}${who} · ${money}, paying at the counter`) };
      if (entry.pay === "qris" && !entry.sim) return { icon: "clock", tone: "info", title: L(`Pesanan ${no} menunggu bayar`, `Order ${no} awaiting payment`), text: `${place}${who} · ${money}` };
      return { icon: "bag", tone: "plain", title: L(`Pesanan ${no} masuk`, `Order ${no} is in`), text: `${place}${who} · ${money}` };
    case "scan":
      return { icon: "phone", tone: "info", title: L(`QR ${no} dipindai`, `QR for ${no} scanned`), text: L("Halaman bayar terbuka di HP", "The payment page is open on a phone") };
    case "part":
      return { icon: "people", tone: "info", title: L(`${money} masuk untuk ${no}`, `${money} received for ${no}`), text: L(`${entry.name || "Patungan"}, tinggal ${entry.count} bagian`, `${entry.name || "Split bill"}, ${entry.count} ${entry.count === 1 ? "share" : "shares"} to go`) };
    case "paid":
      return { icon: "check", tone: "good", title: L(`${money} diterima`, `${money} received`), text: L(`Pesanan ${no} · ${place}${who} · ${entry.pay === "tunai" ? "tunai" : entry.pay === "debit" ? "debit" : "QRIS"}`, `Order ${no} · ${place}${who} · ${entry.pay === "tunai" ? "cash" : entry.pay === "debit" ? "debit" : "QRIS"}`) };
    case "making":
      return { icon: "flame", tone: "plain", title: L(`${no} mulai dibuat`, `${no} is being made`), text: `${place}${who}` };
    case "ready":
      return { icon: "bell", tone: "good", title: L(`${no} siap`, `${no} is ready`), text: L(`${entry.table ? "Antar ke" : "Panggil di konter,"} ${placeOf(entry, lang)}${who}`, `${entry.table ? "Take it to" : "Call it at the counter,"} ${placeOf(entry, lang)}${who}`) };
    case "done":
      return { icon: "check", tone: "plain", title: L(`${no} selesai`, `${no} is done`), text: `${place}${who}` };
    case "void":
      return { icon: "close", tone: "warn", title: L(`${no} dibatalkan`, `${no} was cancelled`), text: entry.amount ? L(`${money} dikembalikan`, `${money} refunded`) : place };
    case "call":
      return { icon: "hand", tone: "warn", title: L(`Meja ${entry.table} ${CALL_WORDS[entry.call || "pelayan"][0]}`, `Table ${entry.table} ${CALL_WORDS[entry.call || "pelayan"][1]}`), text: L("Datangi mejanya, lalu tekan Selesai", "Head over, then press Done") };
    case "rating":
      return { icon: "star", tone: entry.stars! >= 4 ? "good" : "warn", title: L(`${"★".repeat(entry.stars || 0)} untuk ${no}`, `${"★".repeat(entry.stars || 0)} for ${no}`), text: `${place}${who}` };
    case "soldout":
      return { icon: "close", tone: "warn", title: L(`${itemById(entry.item || "")?.name.id} habis`, `${itemById(entry.item || "")?.name.en} sold out`), text: L("Tidak bisa dipesan di semua layar", "Can't be ordered on any screen") };
    default:
      return { icon: "refresh", tone: "plain", title: L(`${itemById(entry.item || "")?.name.id} tersedia lagi`, `${itemById(entry.item || "")?.name.en} is back`), text: L("Bisa dipesan lagi", "Can be ordered again") };
  }
}

const SATUAN = ["", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas"];

/** 76500 menjadi "tujuh puluh enam ribu lima ratus", supaya pembaca teks tidak salah membaca titik ribuan. */
export function terbilang(value: number): string {
  const n = Math.floor(Math.abs(value));
  const join = (...parts: string[]) => parts.filter(Boolean).join(" ");
  if (n < 12) return SATUAN[n]!;
  if (n < 20) return `${SATUAN[n - 10]} belas`;
  if (n < 100) return join(`${SATUAN[Math.floor(n / 10)]} puluh`, terbilang(n % 10));
  if (n < 200) return join("seratus", terbilang(n - 100));
  if (n < 1000) return join(`${SATUAN[Math.floor(n / 100)]} ratus`, terbilang(n % 100));
  if (n < 2000) return join("seribu", terbilang(n - 1000));
  if (n < 1_000_000) return join(`${terbilang(Math.floor(n / 1000))} ribu`, terbilang(n % 1000));
  return join(`${terbilang(Math.floor(n / 1_000_000))} juta`, terbilang(n % 1_000_000));
}

/** "T3" dibaca "T tiga", bukan "tetiga". */
function spell(table: string, lang: Lang): string {
  return `${table.charAt(0)} ${lang === "en" ? table.slice(1) : terbilang(Number(table.slice(1)))}`;
}

export type Role = "kasir" | "dapur" | "dashboard" | "demo" | "layar";
export type Alert = { card: boolean; tune?: Tune; say?: string };

/** Kabar mana yang berbunyi dan muncul sebagai kartu di tiap layar. Pesanan contoh tidak pernah mengganggu. */
export function alertFor(entry: Feed, role: Role, lang: Lang): Alert | null {
  if (entry.sim) return null;
  const L = (id: string, en: string) => (lang === "en" ? en : id);
  const where = entry.table ? L(`meja ${spell(entry.table, "id")}`, `table ${spell(entry.table, "en")}`) : L(`nomor ${terbilang(entry.no || 0)}`, `number ${entry.no}`);
  const amount = L(`${terbilang(entry.amount || 0)} rupiah`, `${(entry.amount || 0).toLocaleString("en-US")} rupiah`);
  const till = entry.channel === "kasir";
  const front = role === "kasir" || role === "demo";
  if (role === "layar") {
    // Di layar pelanggan hanya panggilan untuk yang mengambil sendiri.
    if (entry.kind !== "ready" || entry.table) return null;
    return { card: false, tune: "ready", say: L(`Pesanan nomor ${terbilang(entry.no || 0)}${entry.name ? `, atas nama ${entry.name}` : ""}, siap diambil.`, `Order number ${entry.no}${entry.name ? `, for ${entry.name}` : ""}, is ready to collect.`) };
  }
  switch (entry.kind) {
    case "paid":
      if (role === "dapur") return { card: false, tune: "order", say: L(`Pesanan baru, ${where}.`, `New order, ${where}.`) };
      if (till && entry.pay !== "qris") return role === "dashboard" ? { card: true, tune: "paid" } : null;
      return { card: !till || role !== "kasir", tune: "paid", ...(front ? { say: L(`Pembayaran diterima, ${amount}, ${where}.`, `Payment received, ${amount}, ${where}.`) } : {}) };
    case "order":
      if (entry.pay !== "nanti") return role === "demo" ? { card: true } : null;
      if (role === "dapur") return { card: false, tune: "order", say: L(`Pesanan baru, ${where}.`, `New order, ${where}.`) };
      if (till) return null;
      return { card: true, tune: "order", ...(front ? { say: L(`Pesanan baru, ${where}, bayar di kasir.`, `New order, ${where}, paying at the counter.`) } : {}) };
    case "part":
      return role === "dapur" ? null : { card: true, tune: "tap" };
    case "call":
      return front ? { card: true, tune: "call", say: L(`${upper(where)} ${CALL_WORDS[entry.call || "pelayan"][0]}.`, `${upper(where)} ${CALL_WORDS[entry.call || "pelayan"][1]}.`) } : null;
    case "ready":
      return front ? { card: true, tune: "ready", say: L(`Pesanan ${where} siap.`, `The order for ${where} is ready.`) } : null;
    case "void":
      return role === "dapur" || role === "demo" ? { card: true, tune: "call" } : null;
    case "rating":
      return role === "dapur" ? null : { card: true, tune: "tap" };
    case "seat":
      return front ? { card: true, tune: "tap" } : null;
    case "scan":
      return role === "demo" ? { card: true, tune: "tap" } : null;
    default:
      return null;
  }
}
