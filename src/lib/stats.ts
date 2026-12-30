import { INGREDIENTS, MENU, itemById } from "../content/menu.ts";
import type { CategoryId } from "../content/menu.ts";
import type { Line } from "./pricing.ts";
import { dayOrders, dayOrdersUntil, hashText, random } from "./seed.ts";
import { awaiting, pastUntil } from "./room.ts";
import type { Order, Rating, Room } from "./room.ts";
import { addDays, wib } from "./time.ts";

/** Satu transaksi untuk laporan, dari riwayat contoh maupun pesanan yang dibuat di sesi demo ini. */
export type Sale = { id: string; at: number; channel: "web" | "kasir"; mode: "dinein" | "pickup" | "takeaway"; pay: "qris" | "tunai" | "debit" | "nanti"; total: number; lines: Line[]; member: boolean; live: boolean };

/** Penjualan satu tanggal sampai `now`: riwayat contoh ditambah pesanan di sesi ini. QR yang belum dibayar tidak dihitung. */
export function salesOn(state: { orders: Order[]; shift?: Room["shift"] }, key: string, now: number): Sale[] {
  const today = wib(now).key;
  if (key > today) return [];
  const seeded = (key === today ? dayOrdersUntil(key, pastUntil(state.shift, now)) : dayOrders(key)).map((order) => ({ ...order, live: false }));
  const live = state.orders
    .filter((order) => order.day === key && order.status !== "void" && !awaiting(order))
    .map((order) => ({ id: order.id, at: order.at, channel: order.channel, mode: order.mode, pay: order.pay, total: order.total, lines: order.lines, member: order.member, live: true }));
  return [...seeded, ...live].sort((a, b) => a.at - b.at);
}

export type Summary = {
  revenue: number;
  orders: number;
  avg: number;
  itemsSold: number;
  byHour: number[];
  ordersByHour: number[];
  byItem: Map<string, { qty: number; revenue: number }>;
  byCategory: Record<CategoryId, number>;
  byChannel: { web: number; kasir: number };
  byMode: { dinein: number; pickup: number; takeaway: number };
  byPay: { qris: number; tunai: number; debit: number; nanti: number };
  memberOrders: number;
};

export function summarize(sales: Sale[]): Summary {
  const summary: Summary = {
    revenue: 0,
    orders: sales.length,
    avg: 0,
    itemsSold: 0,
    byHour: new Array<number>(24).fill(0),
    ordersByHour: new Array<number>(24).fill(0),
    byItem: new Map(),
    byCategory: { kopi: 0, "non-kopi": 0, makanan: 0, pastry: 0 },
    byChannel: { web: 0, kasir: 0 },
    byMode: { dinein: 0, pickup: 0, takeaway: 0 },
    byPay: { qris: 0, tunai: 0, debit: 0, nanti: 0 },
    memberOrders: 0,
  };
  for (const sale of sales) {
    const hour = wib(sale.at).hour;
    summary.revenue += sale.total;
    summary.byHour[hour]! += sale.total;
    summary.ordersByHour[hour]! += 1;
    summary.byChannel[sale.channel] += sale.total;
    summary.byMode[sale.mode] += 1;
    summary.byPay[sale.pay] += sale.total;
    if (sale.member) summary.memberOrders += 1;
    for (const line of sale.lines) {
      const item = itemById(line.itemId);
      if (!item) continue;
      summary.itemsSold += line.qty;
      const entry = summary.byItem.get(line.itemId) || { qty: 0, revenue: 0 };
      entry.qty += line.qty;
      entry.revenue += line.unit * line.qty;
      summary.byItem.set(line.itemId, entry);
      summary.byCategory[item.cat] += line.unit * line.qty;
    }
  }
  summary.avg = summary.orders ? Math.round(summary.revenue / summary.orders) : 0;
  return summary;
}

/** Tanggal-tanggal dalam rentang yang berakhir di `end`, dari yang paling lama. */
export function lastDays(end: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addDays(end, i - count + 1));
}

export function topItems(summary: Summary, count = 8): { id: string; qty: number; revenue: number }[] {
  return [...summary.byItem.entries()]
    .map(([id, entry]) => ({ id, ...entry }))
    .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
    .slice(0, count);
}

export type StockRow = { id: string; used: number; left: number; ratio: number; level: "aman" | "menipis" | "habis"; runsOutAt: number | null };

/** Sisa stok hari ini: stok pembukaan dikurangi bahan yang terpakai oleh penjualan sampai sekarang. */
export function stockToday(sales: Sale[], now: number, closeMinutes: number): StockRow[] {
  const used = new Map<string, number>();
  for (const sale of sales) {
    for (const line of sale.lines) {
      const item = itemById(line.itemId);
      if (!item) continue;
      for (const [ingredient, amount] of Object.entries(item.recipe)) used.set(ingredient, (used.get(ingredient) || 0) + amount * line.qty);
    }
  }
  const clock = wib(now);
  const first = sales[0] ? wib(sales[0].at).minutes : clock.minutes;
  const openFor = Math.max(30, clock.minutes - first);
  return INGREDIENTS.map((ingredient) => {
    const spent = Math.round(used.get(ingredient.id) || 0);
    const left = Math.max(0, ingredient.opening - spent);
    const rate = spent / openFor;
    const minutesLeft = rate > 0 ? left / rate : Infinity;
    const runsOut = clock.minutes + minutesLeft;
    return {
      id: ingredient.id,
      used: spent,
      left,
      ratio: left / ingredient.opening,
      level: left <= 0 ? "habis" : left <= ingredient.par ? "menipis" : "aman",
      runsOutAt: left > 0 && runsOut < closeMinutes ? Math.round(runsOut) : null,
    };
  });
}

/** Menu yang dijual dalam rentang tanggal, untuk mencari yang kurang laku. */
export function slowItems(summary: Summary, count = 3): string[] {
  return MENU.map((item) => ({ id: item.id, qty: summary.byItem.get(item.id)?.qty || 0 }))
    .sort((a, b) => a.qty - b.qty)
    .slice(0, count)
    .map((entry) => entry.id);
}

/** Mengubah daftar penjualan menjadi CSV untuk diunduh dari dashboard. */
export function toCsv(sales: Sale[]): string {
  const rows = [["waktu_wib", "kanal", "jenis", "pembayaran", "total", "member", "isi"]];
  for (const sale of sales) {
    const time = wib(sale.at);
    const stamp = `${time.key} ${String(time.hour).padStart(2, "0")}:${String(time.minute).padStart(2, "0")}`;
    const content = sale.lines.map((line) => `${line.qty}x ${itemById(line.itemId)?.name.id || line.itemId}`).join("; ");
    rows.push([stamp, sale.channel, sale.mode, sale.pay, String(sale.total), sale.member ? "ya" : "tidak", content]);
  }
  return rows.map((row) => row.map((cell) => (/[",;\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)).join(",")).join("\n");
}

/** Tarif MDR QRIS untuk usaha kecil sampai besar sejak 1 Oktober 2026: 0% sampai Rp 100.000, di atas itu 0,7%. */
export const MDR = { free: 100_000, rate: 0.007 };

export type QrisReport = { count: number; amount: number; fee: number; net: number };

/** Perkiraan potongan QRIS dan uang bersih yang masuk ke rekening kafe. */
export function qrisReport(sales: Sale[]): QrisReport {
  let count = 0;
  let amount = 0;
  let fee = 0;
  for (const sale of sales) {
    if (sale.pay !== "qris") continue;
    count += 1;
    amount += sale.total;
    if (sale.total > MDR.free) fee += Math.round(sale.total * MDR.rate);
  }
  return { count, amount, fee, net: amount - fee };
}

export type RatingReport = { count: number; average: number; stars: [number, number, number, number, number]; words: [string, number][] };

/** Penilaian contoh untuk riwayat pesanan web: tetap sama setiap dibuka, dan sesekali ada yang kurang puas. */
function sampleRating(sale: Sale): Rating | undefined {
  if (sale.channel !== "web") return undefined;
  const next = random(hashText(`nilai:${sale.id}`));
  if (next() > 0.55) return undefined;
  const roll = next();
  const stars = roll < 0.7 ? 5 : roll < 0.9 ? 4 : roll < 0.97 ? 3 : 2;
  const words = stars > 3 ? ["enak", "cepat", "ramah", "bersih"] : ["lama", "kurang-pas"];
  return { stars, words: [words[Math.floor(next() * words.length)]!], at: sale.at };
}

/** Penilaian pada rentang yang sama dengan `sales`. */
export function ratingReport(orders: Order[], sales: Sale[]): RatingReport {
  const own = new Map(orders.map((order) => [order.id, order.rating]));
  const stars: RatingReport["stars"] = [0, 0, 0, 0, 0];
  const words = new Map<string, number>();
  let sum = 0;
  let count = 0;
  for (const sale of sales) {
    const rating = sale.live ? own.get(sale.id) : sampleRating(sale);
    if (!rating) continue;
    count += 1;
    sum += rating.stars;
    stars[rating.stars - 1]! += 1;
    for (const word of rating.words) words.set(word, (words.get(word) || 0) + 1);
  }
  return { count, average: count ? sum / count : 0, stars, words: [...words.entries()].sort((a, b) => b[1] - a[1]) };
}
