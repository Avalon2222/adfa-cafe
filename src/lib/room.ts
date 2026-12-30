import { TABLES, tableById } from "../content/floor.ts";
import { itemById } from "../content/menu.ts";
import { clampQty, findPromo, makeLine, totals } from "./pricing.ts";
import type { Line, Opts } from "./pricing.ts";
import { dayOrdersUntil, daypart, hashText, random, randomLines } from "./seed.ts";
import { atWib, hoursFor, wib } from "./time.ts";

/**
 * Isi satu sesi demo yang dibagi ke semua perangkat: pesanan, pembayaran, panggilan pelayan,
 * menu habis, dan kabar terbaru. Semua fungsi di sini murni (keadaan lama masuk, keadaan baru
 * keluar) dan dipakai di dua tempat: server langsung di folder live/, dan peramban saat server
 * itu tidak bisa dihubungi. Karena aturannya satu, keduanya selalu memberi hasil yang sama.
 */
export type Status = "new" | "making" | "ready" | "done" | "void";
export type Channel = "web" | "kasir";
export type Mode = "dinein" | "pickup" | "takeaway";
/** "nanti" berarti bayar di kasir. "qris" yang belum lunas berarti kode QR-nya masih ditunggu. */
export type Pay = "qris" | "tunai" | "debit" | "nanti";

export type Rating = { stars: number; words: string[]; at: number };

export type Order = {
  id: string;
  no: number;
  day: string;
  channel: Channel;
  mode: Mode;
  table: string;
  pickupAt: string;
  /** Diambil besok: dipesan setelah jam ambil terakhir hari ini. */
  pickupNext?: boolean;
  name: string;
  note: string;
  lines: Line[];
  subtotal: number;
  discount: number;
  total: number;
  promo: string;
  redeemed: boolean;
  pay: Pay;
  paid: boolean;
  paidAt: number;
  /** Uang yang sudah masuk lewat QR. Pada patungan jumlahnya bertambah sedikit demi sedikit. */
  got: number;
  cash: number;
  status: Status;
  at: number;
  /** Kapan pesanan masuk ke dapur. Nol selama pembayaran QR-nya belum lunas. */
  sentAt: number;
  makingAt: number;
  readyAt: number;
  doneAt: number;
  member: boolean;
  stamps: number;
  /** Pesanan simulasi, bukan dibuat pengunjung. */
  sim: boolean;
  /** Perangkat yang memesan, supaya tiap HP hanya melihat pesanannya sendiri. */
  by: string;
  /** Baris yang sudah dicentang dapur. */
  checked: string[];
  rating?: Rating;
};

export type PaidPart = { amount: number; name: string; at: number; by: string };
export type Payment = {
  id: string;
  orderId: string;
  amount: number;
  parts: number[];
  paid: PaidPart[];
  status: "open" | "paid" | "expired" | "cancelled";
  at: number;
  expiresAt: number;
  /** Terakhir kali halaman bayarnya dibuka di sebuah HP. */
  seenAt: number;
};

export type CallKind = "pelayan" | "bon" | "air" | "alat";
export type Call = { id: string; table: string; kind: CallKind; at: number; doneAt: number; by: string };

export type FeedKind = "seat" | "order" | "scan" | "part" | "paid" | "making" | "ready" | "done" | "void" | "call" | "rating" | "soldout" | "back";
export type Feed = { id: number; at: number; kind: FeedKind; ref: string; no?: number; table?: string; name?: string; amount?: number; count?: number; item?: string; stars?: number; pay?: Pay; channel?: Channel; mode?: Mode; call?: CallKind; sim?: boolean };

/** Isi layar pelanggan di depan kasir. */
export type Display = { lines: Line[]; percent: number; mode: Mode; table: string; name: string; orderId: string; paymentId: string; at: number };

export type Room = {
  v: 1;
  bornAt: number;
  orders: Order[];
  payments: Payment[];
  calls: Call[];
  feed: Feed[];
  seq: number;
  soldOut: string[];
  /** `pastAt`: riwayat contoh hari ini berhenti di sini. Sesudahnya, omzet hanya bertambah dari pesanan yang kelihatan di layar. */
  shift: { openedAt: number; float: number; pastAt?: number };
  autoKitchen: boolean;
  simulate: boolean;
  lastSim: number;
  display: Display | null;
  /** Tanda pengenal aksi yang sudah dijalankan, supaya kiriman ulang tidak berlaku dua kali. */
  seen: string[];
};

const MAX_ORDERS = 160;
const MAX_FEED = 60;
const MAX_SEEN = 240;
const MAX_LINES = 40;

/** Kode QR berlaku sepuluh menit, sama seperti kebanyakan QR dinamis. */
export const PAY_MS = 10 * 60_000;
/** Pesanan yang tidak kunjung dibayar dibatalkan setelah setengah jam. */
const UNPAID_MS = 30 * 60_000;
const CALL_MS = 20 * 60_000;
export const MAX_PARTS = 8;

export function emptyRoom(now = 0): Room {
  return { v: 1, bornAt: now, orders: [], payments: [], calls: [], feed: [], seq: 0, soldOut: [], shift: { openedAt: 0, float: 500_000 }, autoKitchen: false, simulate: true, lastSim: 0, display: null, seen: [] };
}

/** Membaca data tersimpan dengan hati-hati: bentuk yang tidak dikenal diganti sesi baru. */
export function reviveRoom(data: unknown): Room | null {
  const room = data as Partial<Room> | null;
  if (!room || room.v !== 1 || !Array.isArray(room.orders) || !Array.isArray(room.payments) || !Array.isArray(room.feed)) return null;
  return { ...emptyRoom(), ...room, orders: room.orders.filter((order) => order && Array.isArray(order.lines)) } as Room;
}

/** Huruf dan angka yang tidak mudah tertukar (tanpa 0/O dan 1/I/L), untuk kode sesi dan kode bayar. */
export const CODE_CHARS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export function randomCode(length: number, roll: () => number = Math.random): string {
  let out = "";
  for (let i = 0; i < length; i++) out += CODE_CHARS[Math.floor(roll() * CODE_CHARS.length)];
  return out;
}

export function cleanCode(value: string | null | undefined): string {
  const code = (value || "").trim().toUpperCase();
  return /^[23456789A-HJKMNP-Z]{4,10}$/.test(code) ? code : "";
}

/** Merapikan teks dari luar: tanpa karakter kendali, spasi tunggal, dan panjangnya dibatasi. */
export function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

const ID = /^[A-Za-z0-9_-]{4,40}$/;

// ---------- Membaca ----------

/** QR-nya sudah tampil, uangnya belum masuk, jadi dapur belum mengerjakannya. */
export function awaiting(order: Pick<Order, "sentAt" | "status">): boolean {
  return order.sentAt === 0 && order.status !== "void";
}

export function inKitchen(order: Order): boolean {
  return order.sentAt > 0 && (order.status === "new" || order.status === "making" || order.status === "ready");
}

/** Sejak kapan pesanan ada di tahapnya sekarang. */
export function since(order: Order): number {
  return order.status === "done" ? order.doneAt : order.status === "ready" ? order.readyAt : order.status === "making" ? order.makingAt : order.sentAt || order.at;
}

export function openCount(orders: Order[]): number {
  return orders.reduce((sum, order) => sum + (order.sentAt > 0 && (order.status === "new" || order.status === "making") ? 1 : 0), 0);
}

export function openPayment(room: Pick<Room, "payments">, orderId: string): Payment | undefined {
  return room.payments.find((payment) => payment.orderId === orderId && payment.status === "open");
}

/** Sisa yang belum dibayar. */
export function due(order: Pick<Order, "total" | "got" | "paid">): number {
  return order.paid ? 0 : Math.max(0, order.total - order.got);
}

/** Membagi rata sampai rupiah terakhir: sisa pembagian dibebankan satu rupiah ke bagian-bagian awal. */
export function splitParts(amount: number, people: number): number[] {
  const count = Math.min(MAX_PARTS, Math.max(1, Math.round(people) || 1), Math.max(1, amount));
  const base = Math.floor(amount / count);
  const rest = amount - base * count;
  return Array.from({ length: count }, (_, index) => base + (index < rest ? 1 : 0));
}

export type TableState = "free" | "browsing" | "waiting" | "unpaid" | "cooking" | "ready" | "eating" | "call";
const EATING_MS = 12 * 60_000;

/** Keadaan satu meja untuk denah langsung di kasir, dari yang paling butuh perhatian. */
export function tableState(room: Pick<Room, "orders" | "calls">, id: string, now: number, seated: string[] = []): { state: TableState; orders: Order[]; calls: Call[]; since: number } {
  const calls = room.calls.filter((call) => call.table === id && !call.doneAt);
  const orders = room.orders.filter((order) => order.mode === "dinein" && order.table === id && order.status !== "void" && (order.status !== "done" || !order.paid || now - order.doneAt < EATING_MS));
  const from = orders.length ? Math.min(...orders.map((order) => order.at)) : 0;
  const has = (test: (order: Order) => boolean) => orders.some(test);
  let state: TableState = "free";
  if (calls.length) state = "call";
  else if (has((order) => order.status === "ready")) state = "ready";
  else if (has((order) => awaiting(order))) state = "waiting";
  else if (has((order) => order.status === "new" || order.status === "making")) state = "cooking";
  else if (has((order) => !order.paid)) state = "unpaid";
  else if (orders.length) state = "eating";
  else if (seated.includes(id)) state = "browsing";
  return { state, orders, calls, since: from };
}

/** Kode untuk pesanan pertama hanya berlaku sekali. Pesanan yang dibatalkan tidak dihitung. */
export function promoSpent(orders: Order[], code: string): boolean {
  const promo = findPromo(code);
  return Boolean(promo?.once && orders.some((order) => !order.sim && order.channel === "web" && order.status !== "void" && order.promo === promo.code));
}

// ---------- Mengubah ----------

function patchOrder(room: Room, id: string, patch: (order: Order) => Order): Room {
  let changed = false;
  const orders = room.orders.map((order) => {
    if (order.id !== id) return order;
    const next = patch(order);
    if (next !== order) changed = true;
    return next;
  });
  return changed ? { ...room, orders } : room;
}

function patchPayments(room: Room, test: (payment: Payment) => boolean, patch: (payment: Payment) => Payment): Room {
  if (!room.payments.some(test)) return room;
  return { ...room, payments: room.payments.map((payment) => (test(payment) ? patch(payment) : payment)) };
}

function log(room: Room, entry: Omit<Feed, "id">): Room {
  const seq = room.seq + 1;
  return { ...room, seq, feed: [{ ...entry, id: seq }, ...room.feed].slice(0, MAX_FEED) };
}

function about(order: Order): Pick<Feed, "ref" | "no" | "table" | "name" | "channel" | "mode" | "sim"> {
  return { ref: order.id, no: order.no, table: order.table, name: order.name, channel: order.channel, mode: order.mode, ...(order.sim ? { sim: true } : {}) };
}

/** Sampai kapan riwayat contoh hari ini dihitung. */
export function pastUntil(shift: Room["shift"] | undefined, now: number): number {
  const at = shift?.pastAt ?? 0;
  return at && at < now && wib(at).key === wib(now).key ? at : now;
}

/** Nomor antrean melanjutkan pesanan contoh hari itu, jadi tidak selalu mulai dari 1. */
function nextNumber(room: Room, now: number): number {
  const day = wib(now).key;
  const today = room.orders.filter((order) => order.day === day);
  // Pesanan lama bisa sudah dibuang dari penyimpanan, jadi nomor terakhir ikut diperhitungkan.
  return Math.max(dayOrdersUntil(day, pastUntil(room.shift, now)).length + today.length, ...today.map((order) => order.no)) + 1;
}

/** Menjaga penyimpanan tetap ringan: yang dibuang lebih dulu pesanan simulasi yang paling lama. */
function trimOrders(orders: Order[]): Order[] {
  if (orders.length <= MAX_ORDERS) return orders;
  let extra = orders.length - MAX_ORDERS;
  const kept: Order[] = [];
  for (let i = orders.length - 1; i >= 0; i--) {
    if (extra > 0 && orders[i]!.sim) extra -= 1;
    else kept.unshift(orders[i]!);
  }
  return kept.slice(0, MAX_ORDERS);
}

export type RawLine = { itemId: string; qty: number; opts?: Opts; note?: string };

export type NewOrder = {
  id?: string;
  channel: Channel;
  lines: RawLine[];
  mode: Mode;
  table?: string;
  pickupAt?: string;
  pickupNext?: boolean;
  name?: string;
  note?: string;
  promo?: string;
  redeem?: boolean;
  percent?: number;
  pay: Pay;
  cash?: number;
  member?: boolean;
  sim?: boolean;
  by?: string;
  /** Kode pembayaran untuk QR, dan dibagi untuk berapa orang. */
  payment?: string;
  parts?: number;
};

function freshId(prefix: string, now: number): string {
  return `${prefix}${now.toString(36)}${randomCode(5).toLowerCase()}`;
}

/** Menyusun ulang tiap baris dari daftar menu, supaya harga selalu dihitung di sini, bukan dipercaya dari luar. */
export function cleanLines(raw: RawLine[]): Line[] {
  const lines: Line[] = [];
  for (const entry of raw.slice(0, MAX_LINES)) {
    if (!entry || typeof entry.itemId !== "string" || !(Number(entry.qty) > 0)) continue;
    const line = makeLine(entry.itemId, Number(entry.qty), entry.opts && typeof entry.opts === "object" ? entry.opts : undefined, cleanText(entry.note, 80));
    if (!line) continue;
    const same = lines.findIndex((other) => other.key === line.key);
    if (same >= 0) lines[same] = { ...lines[same]!, qty: clampQty(lines[same]!.qty + line.qty) };
    else lines.push(line);
  }
  return lines;
}

/** Pesanan baru. Yang dibayar dengan QR menunggu lunas dulu, sisanya langsung ke dapur. */
export function placeOrder(room: Room, input: NewOrder, now: number): { room: Room; order: Order | null } {
  const lines = cleanLines(input.lines);
  if (!lines.length) return { room, order: null };
  const sum = totals(lines, { promo: input.promo, redeem: input.redeem, manualPercent: input.percent });
  // Pesanan contoh dan pesanan yang jadinya gratis tidak perlu menunggu QR.
  const waits = input.pay === "qris" && !input.sim && sum.total > 0;
  const paid = input.pay !== "nanti" && !waits;
  const order: Order = {
    id: input.id || freshId("o", now),
    no: nextNumber(room, now),
    day: wib(now).key,
    channel: input.channel,
    mode: input.mode,
    table: input.mode === "dinein" ? (tableById(input.table || "")?.id ?? "") : "",
    pickupAt: input.mode === "pickup" && /^\d{2}:\d{2}$/.test(input.pickupAt || "") ? input.pickupAt! : "",
    ...(input.mode === "pickup" && input.pickupNext ? { pickupNext: true } : {}),
    name: cleanText(input.name, 40),
    note: cleanText(input.note, 120),
    lines,
    subtotal: sum.subtotal,
    discount: sum.discount,
    total: sum.total,
    promo: sum.promoDiscount > 0 ? (input.promo || "").trim().toUpperCase() : "",
    redeemed: sum.rewardDiscount > 0,
    pay: input.pay,
    paid,
    paidAt: paid ? now : 0,
    got: 0,
    cash: input.pay === "tunai" ? Math.min(99_999_999, Math.max(sum.total, Number(input.cash) || 0)) : 0,
    status: "new",
    at: now,
    sentAt: waits ? 0 : now,
    makingAt: 0,
    readyAt: 0,
    doneAt: 0,
    member: Boolean(input.member),
    stamps: input.member ? sum.stamps : 0,
    sim: Boolean(input.sim),
    by: input.by || "",
    checked: [],
  };
  let next: Room = { ...room, orders: trimOrders([order, ...room.orders]) };
  next = log(next, { ...about(order), at: now, kind: "order", amount: order.total, count: sum.count, pay: order.pay });
  if (waits) next = openQr(next, order, input.payment || randomCode(6), input.parts || 1, now);
  // Kabar "lunas" untuk pesanan contoh tidak dicatat terpisah, supaya daftar kabar tidak penuh olehnya.
  else if (paid && !order.sim) next = log(next, { ...about(order), at: now, kind: "paid", amount: order.total, pay: order.pay });
  return { room: next, order };
}

function openQr(room: Room, order: Order, id: string, people: number, now: number): Room {
  const amount = due(order);
  const payment: Payment = { id, orderId: order.id, amount, parts: splitParts(amount, people), paid: [], status: "open", at: now, expiresAt: now + PAY_MS, seenAt: 0 };
  const closed = patchPayments(room, (entry) => entry.orderId === order.id && entry.status === "open", (entry) => ({ ...entry, status: "cancelled" }));
  return { ...closed, payments: [payment, ...closed.payments].slice(0, MAX_ORDERS) };
}

/** Uang diterima penuh: pesanan lunas, dan kalau tadi menunggu, sekarang masuk ke dapur. */
function settle(room: Room, id: string, pay: Exclude<Pay, "nanti">, cash: number, now: number, name = ""): Room {
  let done: Order | null = null;
  let next = patchOrder(room, id, (order) => {
    if (order.paid || order.status === "void") return order;
    done = { ...order, pay, paid: true, paidAt: now, sentAt: order.sentAt || now, cash: pay === "tunai" ? Math.min(99_999_999, Math.max(due(order), cash)) : 0 };
    return done;
  });
  if (!done) return room;
  const order: Order = done;
  next = patchPayments(next, (entry) => entry.orderId === id && entry.status === "open", (entry) => ({ ...entry, status: pay === "qris" ? "paid" : "cancelled" }));
  return log(next, { ...about(order), at: now, kind: "paid", amount: order.total, pay, ...(name && !order.name ? { name } : {}) });
}

const FLOW: Status[] = ["new", "making", "ready", "done"];

export function nextStatus(status: Status): Status | null {
  const index = FLOW.indexOf(status);
  return index >= 0 && index < FLOW.length - 1 ? FLOW[index + 1]! : null;
}

export function moveOrder(room: Room, id: string, status: Status, now: number): Room {
  let moved: Order | null = null;
  let forward = false;
  const next = patchOrder(room, id, (order) => {
    if (order.status === status || order.status === "void" || status === "void" || !order.sentAt) return order;
    forward = FLOW.indexOf(status) > FLOW.indexOf(order.status);
    // Dimundurkan satu tahap: penghitung waktunya mulai lagi dari sekarang.
    const out: Order = { ...order, status };
    if (status === "new") Object.assign(out, { makingAt: 0, readyAt: 0, doneAt: 0, checked: [] });
    if (status === "making") Object.assign(out, { makingAt: forward ? order.makingAt || now : now, readyAt: 0, doneAt: 0 });
    if (status === "ready") Object.assign(out, { makingAt: order.makingAt || now, readyAt: now, doneAt: 0, checked: order.lines.map((line) => line.key) });
    if (status === "done") Object.assign(out, { makingAt: order.makingAt || now, readyAt: order.readyAt || now, doneAt: now, checked: order.lines.map((line) => line.key) });
    moved = out;
    return out;
  });
  if (!moved || !forward) return next;
  const order: Order = moved;
  if (order.sim && status !== "ready") return next;
  return log(next, { ...about(order), at: now, kind: status as FeedKind });
}

/** Membatalkan pesanan yang belum selesai. Uang yang terlanjur masuk dicatat dikembalikan. */
export function voidOrder(room: Room, id: string, now: number, quiet = false): Room {
  let gone: Order | null = null;
  let next = patchOrder(room, id, (order) => {
    if (order.status === "void" || order.status === "done") return order;
    gone = order;
    return { ...order, status: "void", doneAt: now };
  });
  if (!gone) return room;
  const order: Order = gone;
  next = patchPayments(next, (entry) => entry.orderId === id && entry.status === "open", (entry) => ({ ...entry, status: "cancelled" }));
  if (quiet) return next;
  return log(next, { ...about(order), at: now, kind: "void", amount: order.paid ? order.total : order.got, pay: order.pay });
}

// ---------- Waktu berjalan ----------

/** Detik yang dibutuhkan dapur otomatis. Waktunya dipercepat supaya demo tidak membosankan. */
export function makingSeconds(order: Pick<Order, "lines">): number {
  let longest = 2;
  for (const line of order.lines) longest = Math.max(longest, itemById(line.itemId)?.prep || 2);
  return Math.min(80, Math.max(28, 16 + longest * 5));
}

const AUTO_ACCEPT_MS = 9000;
const AUTO_SERVE_MS = 70_000;
const AUTO_PICKUP_MS = 140_000;
export const SIM_EVERY_MS = 45_000;
const SIM_MAX_OPEN = 6;
const STALE_MS = 6 * 60 * 60_000;
const STALE_NEXT_MS = 18 * 60 * 60_000;

/**
 * `hands`: ada layar kasir atau dapur yang sedang dipegang orang, jadi pesanan sungguhan menunggu
 * tombolnya. Kalau tidak ada, pesanan maju sendiri supaya pembeli yang mencoba sendirian tetap
 * melihat pesanannya selesai. `awake`: layar staf sedang dilihat, jadi pesanan contoh boleh masuk.
 */
export type Pace = { hands?: boolean; awake?: boolean };

function runsItself(room: Room, order: Order, pace: Pace): boolean {
  return order.sim || room.autoKitchen || !pace.hands;
}

/** Perpindahan berikutnya untuk satu pesanan dan kapan terjadinya, atau null kalau menunggu orang. */
function upcoming(room: Room, order: Order, pace: Pace): { at: number; to: Status } | null {
  if (order.status === "done" || order.status === "void") return null;
  // Pesanan yang tertinggal berjam-jam ditutup: yang lunas dianggap selesai, yang belum batal.
  const stale = { at: order.at + (order.pickupNext ? STALE_NEXT_MS : STALE_MS), to: (order.paid ? "done" : "void") as Status };
  if (!order.sentAt) {
    if (openPayment(room, order.id) || order.got > 0) return stale;
    return { at: order.at + UNPAID_MS, to: "void" };
  }
  if (!runsItself(room, order, pace)) return stale;
  if (order.status === "new") return { at: order.sentAt + AUTO_ACCEPT_MS, to: "making" };
  if (order.status === "making") return { at: order.makingAt + makingSeconds(order) * 1000, to: "ready" };
  // Pesanan yang belum dibayar menunggu di kasir, tidak ikut selesai sendiri.
  if (!order.paid) return stale;
  return { at: order.readyAt + (order.mode === "pickup" ? AUTO_PICKUP_MS : AUTO_SERVE_MS), to: "done" };
}

/** Kapan sesuatu berikutnya perlu terjadi, untuk alarm server. Null berarti tidak ada yang ditunggu. */
export function nextDue(room: Room, pace: Pace): number | null {
  let soonest = Infinity;
  for (const order of room.orders) {
    const step = upcoming(room, order, pace);
    if (step) soonest = Math.min(soonest, step.at);
  }
  for (const payment of room.payments) if (payment.status === "open") soonest = Math.min(soonest, payment.expiresAt);
  for (const call of room.calls) if (!call.doneAt) soonest = Math.min(soonest, call.at + CALL_MS);
  if (pace.awake && room.simulate) soonest = Math.min(soonest, room.lastSim + SIM_EVERY_MS);
  return soonest === Infinity ? null : soonest;
}

/** Memajukan sesi sampai `now`: dapur otomatis, QR kedaluwarsa, dan pesanan contoh. */
export function tick(room: Room, now: number, pace: Pace = {}): Room {
  let next = room;
  for (const payment of room.payments) {
    if (payment.status === "open" && payment.expiresAt <= now) next = patchPayments(next, (entry) => entry.id === payment.id, (entry) => ({ ...entry, status: "expired" }));
  }
  if (room.calls.some((call) => !call.doneAt && now - call.at >= CALL_MS)) next = { ...next, calls: next.calls.map((call) => (!call.doneAt && now - call.at >= CALL_MS ? { ...call, doneAt: now } : call)) };
  for (const { id } of room.orders) {
    // Server bisa baru bangun setelah lama tidur, jadi satu pesanan boleh maju beberapa tahap sekaligus.
    for (let guard = 0; guard < 4; guard++) {
      const order = next.orders.find((entry) => entry.id === id);
      const step = order && upcoming(next, order, pace);
      if (!order || !step || step.at > now) break;
      next = step.to === "void" ? voidOrder(next, id, now, !order.got) : moveOrder(next, id, step.to, step.at);
      if (step.to === "done" && order.sim) next = simRating(next, id, step.at);
      if (step.to === "void" || step.to === "done") break;
    }
  }
  if (pace.awake && next.simulate && now - next.lastSim >= SIM_EVERY_MS) next = openCount(next.orders) < SIM_MAX_OPEN ? simulateOrder(next, now) : { ...next, lastSim: now };
  return next;
}

// ---------- Pesanan contoh ----------

const SIM_NAMES = ["Dimas", "Sekar", "Raka", "Nadia", "Bima", "Laras", "Yoga", "Citra", "Arya", "Tiara", "Fajar", "Maya", "Gilang", "Anjani", "Rizal", "Kirana"];
/** Meja yang dipakai di halaman demo dibiarkan kosong dari pesanan contoh. */
export const DEMO_TABLE = "T3";

/** Meja yang boleh dipakai pesanan contoh: kosong dan tidak sedang dipakai tamu sungguhan. */
function freeTables(room: Room) {
  const busy = new Set([DEMO_TABLE, ...room.feed.filter((entry) => !entry.sim).map((entry) => entry.table)]);
  for (const order of room.orders) if (order.mode === "dinein" && (!order.sim || (order.status !== "void" && order.status !== "done"))) busy.add(order.table);
  return TABLES.filter((table) => !busy.has(table.id));
}

/** Tamu sungguhan duduk: pesanan contoh di meja itu pindah ke meja lain, jadi mejanya bersih. */
function clearTable(room: Room, table: string): Room {
  let next = room;
  for (const order of room.orders) {
    if (!order.sim || order.mode !== "dinein" || order.table !== table) continue;
    const to = freeTables(next)[0]?.id;
    next = patchOrder(next, order.id, (entry) => (to ? { ...entry, table: to } : { ...entry, mode: "takeaway", table: "" }));
  }
  return next;
}

/** Pesanan masuk buatan, supaya kasir dan dapur terasa hidup saat dicoba sendirian. */
export function simulateOrder(room: Room, now: number): Room {
  const next = random(hashText(`sim:${now}:${room.orders.length}:${room.orders[0]?.no ?? 0}`));
  const clock = wib(now);
  const lines = randomLines(next, daypart(clock.hour)).filter((line) => !room.soldOut.includes(line.itemId));
  if (!lines.length) return { ...room, lastSim: now };
  const web = next() < 0.6;
  const dinein = next() < 0.65;
  const free = freeTables(room);
  const table = free.length ? free[Math.floor(next() * free.length)]!.id : "";
  const pickup = clock.minutes + 15 + Math.floor(next() * 3) * 5;
  const mode: Mode = dinein && table ? "dinein" : web ? "pickup" : "takeaway";
  const result = placeOrder(
    room,
    {
      channel: web ? "web" : "kasir",
      lines,
      mode,
      table,
      pickupAt: `${String(Math.floor(pickup / 60) % 24).padStart(2, "0")}:${String(pickup % 60).padStart(2, "0")}`,
      name: SIM_NAMES[Math.floor(next() * SIM_NAMES.length)]!,
      pay: web ? "qris" : next() < 0.55 ? "qris" : next() < 0.5 ? "debit" : "tunai",
      sim: true,
    },
    now,
  );
  return { ...result.room, lastSim: now };
}

const PRAISE = ["ramah", "cepat", "enak", "bersih"];

function simRating(room: Room, id: string, now: number): Room {
  const next = random(hashText(`rating:${id}`));
  if (next() > 0.45) return room;
  const stars = next() < 0.8 ? 5 : next() < 0.92 ? 4 : 3;
  return rateOrder(room, id, stars, [PRAISE[Math.floor(next() * PRAISE.length)]!], now);
}

function rateOrder(room: Room, id: string, stars: number, words: string[], now: number): Room {
  let rated: Order | null = null;
  const next = patchOrder(room, id, (order) => {
    rated = { ...order, rating: { stars, words, at: now } };
    return rated;
  });
  if (!rated) return room;
  return log(next, { ...about(rated), at: now, kind: "rating", stars });
}

/** Mengisi pesanan contoh seolah-olah sudah masuk beberapa menit lalu. Yang tua sudah selesai, yang baru masih berjalan. */
function backfill(room: Room, now: number, minutesAgo: number[]): Room {
  const today = wib(now).key;
  let next = room;
  for (const minutes of minutesAgo) {
    const at = now - Math.round(minutes * 60_000);
    if (wib(at).key === today) next = simulateOrder(next, at);
  }
  // Tiap pesanan maju sampai sekarang sekaligus, jadi kabarnya diurutkan lagi menurut waktunya.
  const moved = tick(next, now, {});
  const ids = moved.feed.map((entry) => entry.id);
  const feed = [...moved.feed].sort((a, b) => b.at - a.at || b.id - a.id).map((entry, index) => ({ ...entry, id: ids[index]! }));
  return { ...moved, feed, lastSim: now - SIM_EVERY_MS + 15_000 };
}

/** Sesi baru tidak dimulai dari layar kosong: beberapa pesanan contoh sudah ada di tiap tahap. */
export function openRoom(now: number, simulate = true): Room {
  const clock = wib(now);
  const room: Room = { ...emptyRoom(now), simulate, shift: { openedAt: atWib(clock.key, 0, hoursFor(clock.weekday).open), float: 500_000, pastAt: now } };
  return simulate ? backfill(room, now, [27, 19, 13, 8, 5.5, 2.1, 1.6, 1, 0.55, 0.05]) : room;
}

/** Layar staf dibuka lagi setelah lama ditinggal: antreannya diisi sedikit supaya tidak kosong melompong. */
export function refill(before: Room, now: number): Room {
  const last = Math.max(before.shift.pastAt ?? 0, before.orders[0]?.at ?? 0);
  // Setelah lama ditinggal, riwayat contohnya menyusul sampai sekarang.
  const room = now - last > 20 * 60_000 ? { ...before, shift: { ...before.shift, pastAt: now } } : before;
  if (!room.simulate || openCount(room.orders) > 0 || now - (room.orders[0]?.at ?? 0) < 60_000) return room;
  return backfill(room, now, [1.6, 1, 0.5]);
}

// ---------- Aksi ----------

/** Siapa yang mengirim aksi: layar staf atau HP pembeli dengan tanda perangkatnya. */
export type Who = { staff: boolean; device: string };

export type Action =
  | { k: "seat"; table: string }
  | { k: "order"; id: string; lines: RawLine[]; mode: Mode; table?: string; pickupAt?: string; pickupNext?: boolean; name?: string; note?: string; promo?: string; redeem?: boolean; member?: boolean; pay: "qris" | "nanti"; payment?: string; parts?: number }
  | { k: "till"; id: string; lines: RawLine[]; mode: Mode; table?: string; name?: string; percent?: number; member?: boolean; pay: Pay; cash?: number; payment?: string }
  | { k: "qr"; order: string; payment: string; parts?: number }
  | { k: "look"; payment: string }
  | { k: "pay"; payment: string; name?: string }
  | { k: "cash"; order: string; pay: "tunai" | "debit"; cash?: number }
  | { k: "status"; order: string; to: Status }
  | { k: "line"; order: string; key: string; on: boolean }
  | { k: "void"; order: string }
  | { k: "call"; id: string; table: string; kind: CallKind }
  | { k: "answer"; call: string }
  | { k: "rate"; order: string; stars: number; words?: string[] }
  | { k: "soldout"; item: string; on: boolean }
  | { k: "auto"; on: boolean }
  | { k: "sim"; on: boolean }
  | { k: "sample" }
  | { k: "display"; display: Omit<Display, "at"> | null }
  | { k: "reset" };

export type Fail = "empty" | "soldout" | "gone" | "closed" | "forbidden" | "table" | "bad";
/** `whole` berarti seluruh isinya berganti, jadi tiap perangkat perlu potret lengkap yang baru. */
export type Outcome = { room: Room; ok: boolean; error?: Fail; order?: string; payment?: string; amount?: number; items?: string[]; whole?: boolean };

const STAFF_ONLY = new Set<Action["k"]>(["till", "cash", "status", "line", "answer", "soldout", "auto", "sim", "sample", "display", "reset"]);
const CALLS: CallKind[] = ["pelayan", "bon", "air", "alat"];
const STATUSES = new Set<Status>(["new", "making", "ready", "done"]);
export const RATING_WORDS = ["enak", "cepat", "ramah", "bersih", "lama", "kurang-pas"];

/** Menjalankan satu aksi. Aksi yang ditolak mengembalikan keadaan semula dan alasannya. */
export function act(room: Room, action: Action, who: Who, now: number): Outcome {
  const fail = (error: Fail, extra: Partial<Outcome> = {}): Outcome => ({ room, ok: false, error, ...extra });
  const fine = (next: Room, extra: Partial<Outcome> = {}): Outcome => ({ room: next, ok: true, ...extra });
  if (!action || typeof action !== "object") return fail("bad");
  if (STAFF_ONLY.has(action.k) && !who.staff) return fail("forbidden");
  const mine = (order: Order | undefined): order is Order => Boolean(order && (who.staff || (order.by && order.by === who.device)));

  switch (action.k) {
    case "seat": {
      const table = tableById(String(action.table));
      if (!table) return fail("table");
      const recent = room.feed.some((entry) => entry.kind === "seat" && entry.ref === who.device && entry.table === table.id && now - entry.at < 10 * 60_000);
      return fine(recent ? room : clearTable(log(room, { at: now, kind: "seat", ref: who.device, table: table.id }), table.id));
    }

    case "order":
    case "till": {
      if (!ID.test(String(action.id)) || !Array.isArray(action.lines)) return fail("bad");
      const known = room.orders.find((order) => order.id === action.id);
      if (known) return fine(room, { order: known.id, payment: openPayment(room, known.id)?.id });
      const mode: Mode = action.mode === "dinein" || action.mode === "pickup" ? action.mode : "takeaway";
      if (mode === "dinein" && !tableById(action.table || "")) return fail("table");
      const lines = cleanLines(action.lines);
      if (!lines.length) return fail("empty");
      const out = [...new Set(lines.filter((line) => room.soldOut.includes(line.itemId)).map((line) => line.itemId))];
      if (out.length) return fail("soldout", { items: out });
      const payment = cleanCode(action.payment) || randomCode(6);
      if (room.payments.some((entry) => entry.id === payment)) return fail("bad");
      const base = { id: action.id, lines, mode, table: action.table, name: action.name, member: action.member === true, by: who.device, payment };
      const web = action.k === "order";
      const pay: Pay = web ? (action.pay === "nanti" ? "nanti" : "qris") : (["tunai", "debit", "qris", "nanti"] as Pay[]).includes(action.pay) ? action.pay : "nanti";
      const promo = web && action.promo && !promoSpent(room.orders.filter((order) => order.by === who.device), action.promo) ? String(action.promo) : "";
      const placed = placeOrder(
        room,
        web
          ? { ...base, channel: "web", pay, pickupAt: action.pickupAt, pickupNext: action.pickupNext === true, note: action.note, promo, redeem: action.redeem === true && action.member === true, parts: action.parts }
          : { ...base, channel: "kasir", pay, percent: Number(action.percent) || 0, cash: Number(action.cash) || 0 },
        now,
      );
      if (!placed.order) return fail("empty");
      return fine(placed.room, { order: placed.order.id, ...(openPayment(placed.room, placed.order.id) ? { payment } : {}) });
    }

    case "qr": {
      const order = room.orders.find((entry) => entry.id === action.order);
      if (!mine(order)) return fail("gone");
      const payment = cleanCode(action.payment);
      if (!payment || order.paid || order.status === "void" || due(order) <= 0) return fail("closed");
      if (room.payments.some((entry) => entry.id === payment)) return fine(room, { order: order.id, payment });
      return fine(openQr(room, order, payment, Number(action.parts) || 1, now), { order: order.id, payment });
    }

    case "look": {
      const payment = room.payments.find((entry) => entry.id === action.payment);
      const order = payment && room.orders.find((entry) => entry.id === payment.orderId);
      if (!payment || !order) return fail("gone");
      if (payment.status !== "open" || now - payment.seenAt < 5000) return fine(room, { payment: payment.id });
      const first = payment.seenAt === 0;
      const next = patchPayments(room, (entry) => entry.id === payment.id, (entry) => ({ ...entry, seenAt: now }));
      return fine(first ? log(next, { ...about(order), at: now, kind: "scan", amount: payment.amount }) : next, { payment: payment.id });
    }

    case "pay": {
      const payment = room.payments.find((entry) => entry.id === action.payment);
      const order = payment && room.orders.find((entry) => entry.id === payment.orderId);
      if (!payment || !order) return fail("gone");
      if (payment.status !== "open" || payment.expiresAt <= now || order.paid || order.status === "void") return fail("closed");
      const amount = payment.parts[payment.paid.length] ?? 0;
      const name = cleanText(action.name, 24);
      const parts = [...payment.paid, { amount, name, at: now, by: who.device }];
      const full = parts.length >= payment.parts.length;
      let next = patchPayments(room, (entry) => entry.id === payment.id, (entry) => ({ ...entry, paid: parts, status: full ? "paid" : "open", expiresAt: full ? entry.expiresAt : Math.max(entry.expiresAt, now + PAY_MS) }));
      next = patchOrder(next, order.id, (entry) => ({ ...entry, got: entry.got + amount }));
      if (full) next = settle(next, order.id, "qris", 0, now, name);
      else next = log(next, { ...about(order), at: now, kind: "part", amount, count: payment.parts.length - parts.length, ...(name ? { name } : {}) });
      return fine(next, { payment: payment.id, order: order.id, amount });
    }

    case "cash": {
      const order = room.orders.find((entry) => entry.id === action.order);
      if (!order) return fail("gone");
      if (order.paid || order.status === "void") return fail("closed");
      return fine(settle(room, order.id, action.pay === "debit" ? "debit" : "tunai", Number(action.cash) || 0, now), { order: order.id });
    }

    case "status": {
      const order = room.orders.find((entry) => entry.id === action.order);
      if (!order) return fail("gone");
      if (!STATUSES.has(action.to) || order.status === "void" || !order.sentAt) return fail("closed");
      // Pesanan yang belum dibayar tidak bisa ditutup, uangnya harus diterima dulu.
      if (action.to === "done" && !order.paid) return fail("closed");
      return fine(moveOrder(room, order.id, action.to, now), { order: order.id });
    }

    case "line": {
      const order = room.orders.find((entry) => entry.id === action.order);
      if (!order) return fail("gone");
      if (!inKitchen(order) || !order.lines.some((line) => line.key === action.key)) return fail("closed");
      const checked = action.on ? [...new Set([...order.checked, action.key])] : order.checked.filter((key) => key !== action.key);
      return fine(patchOrder(room, order.id, (entry) => ({ ...entry, checked })), { order: order.id });
    }

    case "void": {
      const order = room.orders.find((entry) => entry.id === action.order);
      if (!mine(order)) return fail("gone");
      // Pembeli hanya bisa membatalkan selama belum dibayar dan belum masuk dapur.
      if (order.status === "void" || order.status === "done" || (!who.staff && (order.sentAt > 0 || order.got > 0))) return fail("closed");
      return fine(voidOrder(room, order.id, now), { order: order.id });
    }

    case "call": {
      const table = tableById(String(action.table));
      if (!table) return fail("table");
      if (!ID.test(String(action.id)) || !CALLS.includes(action.kind)) return fail("bad");
      if (room.calls.some((call) => call.id === action.id || (call.table === table.id && call.kind === action.kind && !call.doneAt))) return fine(room);
      const call: Call = { id: action.id, table: table.id, kind: action.kind, at: now, doneAt: 0, by: who.device };
      return fine(log({ ...room, calls: [call, ...room.calls].slice(0, 40) }, { at: now, kind: "call", ref: call.id, table: table.id, call: action.kind }));
    }

    case "answer": {
      if (!room.calls.some((call) => call.id === action.call && !call.doneAt)) return fail("gone");
      return fine({ ...room, calls: room.calls.map((call) => (call.id === action.call ? { ...call, doneAt: now } : call)) });
    }

    case "rate": {
      const order = room.orders.find((entry) => entry.id === action.order);
      if (!mine(order)) return fail("gone");
      const stars = Math.round(Number(action.stars));
      if (order.status !== "done" || !(stars >= 1 && stars <= 5)) return fail("closed");
      const words = (Array.isArray(action.words) ? action.words : []).filter((word) => RATING_WORDS.includes(word)).slice(0, 4);
      return fine(rateOrder(room, order.id, stars, words, now), { order: order.id });
    }

    case "soldout": {
      if (!itemById(String(action.item))) return fail("bad");
      const has = room.soldOut.includes(action.item);
      if (has === Boolean(action.on)) return fine(room);
      const soldOut = action.on ? [...room.soldOut, action.item] : room.soldOut.filter((id) => id !== action.item);
      return fine(log({ ...room, soldOut }, { at: now, kind: action.on ? "soldout" : "back", ref: action.item, item: action.item }));
    }

    case "auto":
      return fine(room.autoKitchen === Boolean(action.on) ? room : { ...room, autoKitchen: Boolean(action.on) });
    case "sim":
      return fine(room.simulate === Boolean(action.on) ? room : { ...room, simulate: Boolean(action.on) });
    case "sample":
      return fine(simulateOrder(room, now));

    case "display": {
      const raw = action.display;
      if (!raw) return fine(room.display ? { ...room, display: null } : room);
      const display: Display = { lines: Array.isArray(raw.lines) ? cleanLines(raw.lines) : [], percent: Math.min(100, Math.max(0, Number(raw.percent) || 0)), mode: raw.mode === "dinein" ? "dinein" : "takeaway", table: tableById(raw.table || "")?.id ?? "", name: cleanText(raw.name, 40), orderId: ID.test(raw.orderId || "") ? raw.orderId : "", paymentId: cleanCode(raw.paymentId), at: now };
      return fine({ ...room, display });
    }

    case "reset": {
      // Nomor kabar terus naik melewati reset, supaya kabar baru tetap dikenali sebagai baru.
      const fresh = openRoom(now, room.simulate);
      return fine({ ...fresh, autoKitchen: room.autoKitchen, seen: room.seen, seq: room.seq + fresh.seq, feed: fresh.feed.map((entry) => ({ ...entry, id: entry.id + room.seq })) }, { whole: true });
    }

    default:
      return fail("bad");
  }
}

/** Seperti act(), tetapi aksi dengan tanda pengenal yang sama hanya berlaku sekali. */
export function actOnce(room: Room, key: string, action: Action, who: Who, now: number): Outcome {
  if (room.seen.includes(key)) return { room, ok: true };
  const out = act(room, action, who, now);
  if (!out.ok || out.room === room) return out;
  return { ...out, room: { ...out.room, seen: [key, ...out.room.seen].slice(0, MAX_SEEN) } };
}

// ---------- Kiriman ke tiap perangkat ----------

/** Yang boleh dilihat satu sambungan. Pembeli hanya melihat miliknya, staf melihat semuanya. */
export type Viewer = Who & { watch: string };

export type Patch = {
  orders?: Order[];
  payments?: Payment[];
  calls?: Call[];
  feed?: Feed[];
  /** Pesanan yang sudah tidak ada lagi di sesi ini. */
  drop?: string[];
  soldOut?: string[];
  shift?: Room["shift"];
  autoKitchen?: boolean;
  simulate?: boolean;
  display?: Display | null;
  /** Banyaknya pesanan yang sedang dikerjakan, untuk perkiraan waktu tunggu di HP pembeli. */
  open?: number;
};

function seesOrder(viewer: Viewer, order: Order, payments: Payment[]): boolean {
  if (viewer.staff) return true;
  if (order.by && order.by === viewer.device) return true;
  return Boolean(viewer.watch) && payments.some((payment) => payment.id === viewer.watch && payment.orderId === order.id);
}

/** Tanda perangkat orang lain tidak ikut dikirim. */
function mask<T extends { by: string }>(viewer: Viewer, entry: T): T {
  return entry.by && entry.by !== viewer.device ? { ...entry, by: "" } : entry;
}

function maskPayment(viewer: Viewer, payment: Payment): Payment {
  return payment.paid.some((part) => part.by && part.by !== viewer.device) ? { ...payment, paid: payment.paid.map((part) => mask(viewer, part)) } : payment;
}

function maskFeed(viewer: Viewer, entry: Feed): Feed {
  return entry.kind === "seat" && entry.ref !== viewer.device ? { ...entry, ref: "" } : entry;
}

/** Potret lengkap untuk sambungan baru. */
export function snapshot(room: Room, viewer: Viewer): Patch {
  const orders = room.orders.filter((order) => seesOrder(viewer, order, room.payments));
  const shown = new Set(orders.map((order) => order.id));
  return {
    orders: orders.map((order) => mask(viewer, order)),
    payments: room.payments.filter((payment) => shown.has(payment.orderId)).map((payment) => maskPayment(viewer, payment)),
    calls: room.calls.filter((call) => viewer.staff || call.by === viewer.device).map((call) => mask(viewer, call)),
    feed: viewer.staff ? room.feed.map((entry) => maskFeed(viewer, entry)) : [],
    soldOut: room.soldOut,
    shift: room.shift,
    autoKitchen: room.autoKitchen,
    simulate: room.simulate,
    display: viewer.staff ? room.display : null,
    open: openCount(room.orders),
  };
}

/** Hanya yang berubah antara dua keadaan, dari sudut pandang satu sambungan. Null berarti tidak ada. */
export function diff(before: Room, after: Room, viewer: Viewer): Patch | null {
  if (before === after) return null;
  const patch: Patch = {};
  if (before.orders !== after.orders) {
    const old = new Map(before.orders.map((order) => [order.id, order]));
    const fresh = after.orders.filter((order) => old.get(order.id) !== order && seesOrder(viewer, order, after.payments));
    if (fresh.length) patch.orders = fresh.map((order) => mask(viewer, order));
    const kept = new Set(after.orders.map((order) => order.id));
    const drop = before.orders.filter((order) => !kept.has(order.id) && seesOrder(viewer, order, before.payments)).map((order) => order.id);
    if (drop.length) patch.drop = drop;
    const open = openCount(after.orders);
    if (open !== openCount(before.orders)) patch.open = open;
  }
  if (before.payments !== after.payments) {
    const old = new Map(before.payments.map((payment) => [payment.id, payment]));
    const seen = new Map(after.orders.map((order) => [order.id, order]));
    const fresh = after.payments.filter((payment) => {
      if (old.get(payment.id) === payment) return false;
      const order = seen.get(payment.orderId);
      return Boolean(order && seesOrder(viewer, order, after.payments));
    });
    if (fresh.length) patch.payments = fresh.map((payment) => maskPayment(viewer, payment));
  }
  if (before.calls !== after.calls) {
    const old = new Map(before.calls.map((call) => [call.id, call]));
    const fresh = after.calls.filter((call) => old.get(call.id) !== call && (viewer.staff || call.by === viewer.device));
    if (fresh.length) patch.calls = fresh.map((call) => mask(viewer, call));
  }
  if (viewer.staff && before.feed !== after.feed) {
    const fresh = after.feed.filter((entry) => entry.id > before.seq);
    if (fresh.length) patch.feed = fresh.map((entry) => maskFeed(viewer, entry));
  }
  if (before.soldOut !== after.soldOut) patch.soldOut = after.soldOut;
  if (before.shift !== after.shift) patch.shift = after.shift;
  if (before.autoKitchen !== after.autoKitchen) patch.autoKitchen = after.autoKitchen;
  if (before.simulate !== after.simulate) patch.simulate = after.simulate;
  if (viewer.staff && before.display !== after.display) patch.display = after.display;
  return Object.keys(patch).length ? patch : null;
}

function mergeById<T extends { id: string; at: number }>(old: T[], fresh: T[], max: number): T[] {
  const incoming = new Map(fresh.map((entry) => [entry.id, entry]));
  const out = old.map((entry) => {
    const next = incoming.get(entry.id);
    if (next) incoming.delete(entry.id);
    return next || entry;
  });
  return incoming.size ? [...incoming.values(), ...out].sort((a, b) => b.at - a.at).slice(0, max) : out;
}

export type Shown = Pick<Room, "orders" | "payments" | "calls" | "feed" | "soldOut" | "shift" | "autoKitchen" | "simulate" | "display"> & { open: number };

/** Memasang kiriman server ke data yang sudah ada di layar. */
export function merge<T extends Shown>(state: T, patch: Patch, whole = false): T {
  const next: T = { ...state };
  if (whole) {
    next.orders = patch.orders || [];
    next.payments = patch.payments || [];
    next.calls = patch.calls || [];
    next.feed = patch.feed || [];
  } else {
    if (patch.drop) {
      const drop = new Set(patch.drop);
      next.orders = next.orders.filter((order) => !drop.has(order.id));
      next.payments = next.payments.filter((payment) => !drop.has(payment.orderId));
    }
    if (patch.orders) next.orders = mergeById(next.orders, patch.orders, MAX_ORDERS);
    if (patch.payments) next.payments = mergeById(next.payments, patch.payments, MAX_ORDERS);
    if (patch.calls) next.calls = mergeById(next.calls, patch.calls, 40);
    if (patch.feed) {
      const known = new Set(next.feed.map((entry) => entry.id));
      next.feed = [...patch.feed.filter((entry) => !known.has(entry.id)), ...next.feed].slice(0, MAX_FEED);
    }
  }
  if (patch.soldOut) next.soldOut = patch.soldOut;
  if (patch.shift) next.shift = patch.shift;
  if (patch.autoKitchen !== undefined) next.autoKitchen = patch.autoKitchen;
  if (patch.simulate !== undefined) next.simulate = patch.simulate;
  if (patch.display !== undefined) next.display = patch.display;
  if (patch.open !== undefined) next.open = patch.open;
  return next;
}
