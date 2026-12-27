import { TABLES, toMinutes } from "../content/floor.ts";
import { GROUPS, MENU } from "../content/menu.ts";
import type { Item } from "../content/menu.ts";
import { makeLine } from "./pricing.ts";
import type { Line, Opts } from "./pricing.ts";
import { atWib, hoursFor, wib } from "./time.ts";

/**
 * Riwayat penjualan contoh. Kafenya fiktif, jadi dashboard perlu angka yang masuk akal:
 * tiap tanggal menghasilkan daftar pesanan yang selalu sama (acak berbiji tanggal), dengan
 * pola ramai pagi, makan siang, dan sore, akhir pekan lebih padat, dan menu yang lakunya
 * mengikuti jam. Pesanan hari ini "datang" satu per satu seiring jam berjalan.
 */
export type SeedOrder = {
  id: string;
  at: number;
  channel: "web" | "kasir";
  mode: "dinein" | "pickup" | "takeaway";
  pay: "qris" | "tunai" | "debit";
  lines: Line[];
  total: number;
  member: boolean;
};

export function hashText(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** mulberry32: kecil, cepat, dan cukup acak untuk data contoh. */
export function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rata-rata pesanan per jam pada hari kerja. */
const CURVE: Record<number, number> = { 7: 13, 8: 21, 9: 18, 10: 12, 11: 13, 12: 22, 13: 19, 14: 11, 15: 14, 16: 17, 17: 15, 18: 13, 19: 16, 20: 13, 21: 8, 22: 4 };
const WEEKDAY_FACTOR = [1.22, 0.9, 0.96, 1, 1.02, 1.12, 1.3];

export function daypart(hour: number): 0 | 1 | 2 | 3 {
  return hour < 11 ? 0 : hour < 15 ? 1 : hour < 18 ? 2 : 3;
}

function pickWeighted<T>(next: () => number, list: T[], weight: (entry: T) => number): T {
  let total = 0;
  for (const entry of list) total += weight(entry);
  let roll = next() * total;
  for (const entry of list) {
    roll -= weight(entry);
    if (roll <= 0) return entry;
  }
  return list[list.length - 1]!;
}

const DRINKS = MENU.filter((item) => item.station === "bar");

function randomOpts(next: () => number, item: Item): Opts {
  const opts: Opts = {};
  for (const id of item.groups) {
    const group = GROUPS[id]!;
    if (group.kind === "many") {
      opts[id] = next() < 0.07 ? [group.choices[0]!.id] : [];
    } else if (id === "ukuran") {
      opts[id] = [next() < 0.26 ? "besar" : "reguler"];
    } else if (id === "susu") {
      opts[id] = [next() < 0.11 ? "oat" : "segar"];
    } else if (id === "biji") {
      opts[id] = [group.choices[Math.floor(next() * group.choices.length)]!.id];
    } else if (id === "gula") {
      opts[id] = [next() < 0.2 ? "sedikit" : "normal"];
    } else {
      opts[id] = [group.choices[0]!.id];
    }
  }
  return opts;
}

export function randomLines(next: () => number, part: 0 | 1 | 2 | 3): Line[] {
  const roll = next();
  const count = roll < 0.44 ? 1 : roll < 0.8 ? 2 : roll < 0.94 ? 3 : 4;
  const picked = new Map<string, Line>();
  for (let i = 0; i < count; i++) {
    const pool = i === 0 && next() < 0.82 ? DRINKS : MENU;
    const item = pickWeighted(next, pool, (entry) => entry.pop[part]);
    const line = makeLine(item.id, next() < 0.12 ? 2 : 1, randomOpts(next, item))!;
    const same = picked.get(line.key);
    if (same) same.qty += line.qty;
    else picked.set(line.key, line);
  }
  return [...picked.values()];
}

const cache = new Map<string, SeedOrder[]>();

/** Semua pesanan contoh pada satu tanggal ("2026-12-27"), urut waktu. */
export function dayOrders(key: string): SeedOrder[] {
  const cached = cache.get(key);
  if (cached) return cached;
  const next = random(hashText(`adfa-cafe:${key}`));
  const weekday = wib(atWib(key, 12)).weekday;
  const hours = hoursFor(weekday);
  // Kafe yang baru buka pelan-pelan makin ramai: naik tipis dari minggu ke minggu.
  const weeksAgo = Math.max(0, (atWib("2027-01-10", 12) - atWib(key, 12)) / (7 * 86_400_000));
  const trend = Math.max(0.78, 1 - weeksAgo * 0.012);
  const mood = 0.92 + next() * 0.16;
  const orders: SeedOrder[] = [];
  for (let hour = Math.floor(hours.open / 60); hour < Math.ceil(hours.close / 60); hour++) {
    const expected = (CURVE[hour] ?? 6) * WEEKDAY_FACTOR[weekday]! * trend * mood;
    const count = Math.max(0, Math.round(expected + (next() - 0.5) * Math.sqrt(expected) * 1.6));
    const part = daypart(hour);
    for (let i = 0; i < count; i++) {
      const minute = Math.floor(next() * 60);
      const second = Math.floor(next() * 60);
      const lines = randomLines(next, part);
      const channelRoll = next();
      const channel = channelRoll < 0.36 ? "web" : "kasir";
      const modeRoll = next();
      const mode = channel === "web" ? (modeRoll < 0.55 ? "dinein" : "pickup") : modeRoll < 0.62 ? "dinein" : "takeaway";
      const payRoll = next();
      const pay = channel === "web" ? "qris" : payRoll < 0.46 ? "qris" : payRoll < 0.74 ? "debit" : "tunai";
      orders.push({
        id: `${key}-${hour}-${i}`,
        at: atWib(key, hour, minute, second),
        channel,
        mode,
        pay,
        lines,
        total: lines.reduce((sum, line) => sum + line.unit * line.qty, 0),
        member: next() < 0.34,
      });
    }
  }
  orders.sort((a, b) => a.at - b.at);
  cache.set(key, orders);
  return orders;
}

/** Pesanan contoh hari itu yang sudah "terjadi" sampai sebuah waktu. */
export function dayOrdersUntil(key: string, until: number): SeedOrder[] {
  const all = dayOrders(key);
  let low = 0;
  let high = all.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (all[middle]!.at <= until) low = middle + 1;
    else high = middle;
  }
  return all.slice(0, low);
}

const GUESTS = ["Dimas A.", "Sekar P.", "Raka W.", "Nadia H.", "Bima S.", "Laras K.", "Yoga T.", "Citra M.", "Arya D.", "Tiara N.", "Fajar R.", "Maya L.", "Gilang P.", "Anjani S.", "Rizal F.", "Dewi K.", "Bagas H.", "Kirana A.", "Satria J.", "Ayu W."];

export type SeedReservation = { id: string; date: string; time: string; pax: number; tableId: string; name: string };

/** Reservasi contoh pada satu tanggal, supaya denah tidak kosong melompong. */
export function seedReservations(date: string): SeedReservation[] {
  const next = random(hashText(`reservasi:${date}`));
  const weekday = wib(atWib(date, 12)).weekday;
  const count = (weekday === 0 || weekday === 6 ? 9 : 6) + Math.floor(next() * 4);
  const out: SeedReservation[] = [];
  for (let i = 0; i < count; i++) {
    const roll = next();
    // Paling banyak di jam makan siang dan selepas kantor.
    const start = roll < 0.34 ? 11 * 60 + Math.floor(next() * 5) * 30 : roll < 0.52 ? 9 * 60 + Math.floor(next() * 4) * 30 : 17 * 60 + Math.floor(next() * 7) * 30;
    const time = `${String(Math.floor(start / 60)).padStart(2, "0")}:${String(start % 60).padStart(2, "0")}`;
    const pax = [2, 2, 2, 3, 4, 4, 5, 6, 8][Math.floor(next() * 9)]!;
    const fits = TABLES.filter((table) => table.seats >= pax && table.seats <= pax + 3).filter((table) => !out.some((other) => other.tableId === table.id && Math.abs(toMinutes(other.time) - start) < 90));
    if (!fits.length) continue;
    const table = fits[Math.floor(next() * fits.length)]!;
    out.push({ id: `${date}-r${i}`, date, time, pax, tableId: table.id, name: GUESTS[Math.floor(next() * GUESTS.length)]! });
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}
