import { SLOT_MINUTES, tableById, toMinutes } from "../content/floor.ts";
import { itemById } from "../content/menu.ts";
import { clampQty, makeLine, STAMPS_PER_REWARD } from "./pricing.ts";
import type { Line, Opts } from "./pricing.ts";
import { emptyRoom, promoSpent } from "./room.ts";
import type { Order, Shown } from "./room.ts";
import { hashText, seedReservations } from "./seed.ts";

export type { Channel, Mode, Order, Pay, Payment, Status } from "./room.ts";

/**
 * Data yang dilihat semua komponen. Isinya dua bagian: yang pribadi (keranjang, kartu member,
 * reservasi, riwayat) tersimpan di perangkat ini saja, dan yang bersama (pesanan, pembayaran,
 * panggilan, menu habis) datang dari sesi demo di room.ts. Semua fungsi di sini murni dan
 * hanya mengubah bagian pribadi; penyimpanan dan sambungannya ada di useStore.ts.
 */
export type Reservation = { id: string; code: string; name: string; phone: string; date: string; time: string; pax: number; tableId: string; note: string; status: "booked" | "cancelled"; at: number };

export type MemberLog = { at: number; kind: "earn" | "redeem"; n: number; ref: string };
export type Member = { id: string; name: string; phone: string; birthMonth: number; joinedAt: number; stamps: number; rewards: number; lifetime: number; log: MemberLog[]; photo?: string; /** Pesanan yang stempelnya sudah dihitung. */ counted?: string[] };

export type CartMeta = { mode: "dinein" | "pickup"; table: string; pickupAt: string; pickupNext: boolean; name: string; note: string; promo: string; redeem: boolean };

export type Personal = {
  reservations: Reservation[];
  member: Member | null;
  cart: Line[];
  meta: CartMeta;
  /** Pesanan dari perangkat ini, tetap ada walau sesi demonya sudah dibersihkan. */
  history: Order[];
};

export type State = Personal & Shown & { ready: boolean };

export const STORAGE_KEY = "adfa-cafe:v2";
/** Data dari versi sebelum ada sesi bersama. Keranjang, member, dan reservasinya masih dibaca. */
export const OLD_STORAGE_KEY = "adfa-cafe:v1";
const MAX_HISTORY = 24;

export const EMPTY_META: CartMeta = { mode: "dinein", table: "", pickupAt: "", pickupNext: false, name: "", note: "", promo: "", redeem: false };

export function emptyPersonal(): Personal {
  return { reservations: [], member: null, cart: [], meta: { ...EMPTY_META }, history: [] };
}

export function emptyShown(): Shown {
  const { orders, payments, calls, feed, soldOut, shift, autoKitchen, simulate, display } = emptyRoom();
  return { orders, payments, calls, feed, soldOut, shift, autoKitchen, simulate, display, open: 0 };
}

export function emptyState(): State {
  return { ready: false, ...emptyPersonal(), ...emptyShown() };
}

/** Membaca data tersimpan dengan hati-hati: bentuk yang tidak dikenal diganti keadaan kosong. */
export function revive(raw: string | null): Personal {
  const fresh = emptyPersonal();
  if (!raw) return fresh;
  try {
    const data = JSON.parse(raw) as Partial<Personal> | null;
    if (!data || typeof data !== "object") return fresh;
    const meta = { ...EMPTY_META, ...(data.meta || {}) };
    return {
      reservations: Array.isArray(data.reservations) ? data.reservations : [],
      cart: Array.isArray(data.cart) ? data.cart.filter((line) => line && itemById(line.itemId)) : [],
      meta: { ...meta, mode: meta.mode === "pickup" ? "pickup" : "dinein" },
      member: data.member && typeof data.member.id === "string" ? data.member : null,
      history: Array.isArray(data.history) ? data.history.filter((order) => order && Array.isArray(order.lines)) : [],
    };
  } catch {
    return fresh;
  }
}

export function personalOf(state: Personal): Personal {
  return { reservations: state.reservations, member: state.member, cart: state.cart, meta: state.meta, history: state.history };
}

function uid(prefix: string, now: number): string {
  return `${prefix}${now.toString(36)}${Math.floor(Math.random() * 1296).toString(36).padStart(2, "0")}`;
}

// ---------- Keranjang ----------

export function addToCart(state: State, itemId: string, qty: number, opts?: Opts, note = ""): State {
  const line = makeLine(itemId, qty, opts, note);
  if (!line || state.soldOut.includes(itemId)) return state;
  const same = state.cart.find((entry) => entry.key === line.key);
  const cart = same ? state.cart.map((entry) => (entry.key === line.key ? { ...entry, qty: clampQty(entry.qty + line.qty) } : entry)) : [...state.cart, line];
  return { ...state, cart };
}

export function setCartQty(state: State, key: string, qty: number): State {
  if (qty <= 0) return { ...state, cart: state.cart.filter((line) => line.key !== key) };
  return { ...state, cart: state.cart.map((line) => (line.key === key ? { ...line, qty: clampQty(qty) } : line)) };
}

/** Mengganti pilihan satu baris keranjang di tempatnya. Kalau hasilnya sama dengan baris lain, keduanya digabung. */
export function replaceCartLine(state: State, key: string, qty: number, opts: Opts, note: string): State {
  const old = state.cart.find((entry) => entry.key === key);
  const line = old && makeLine(old.itemId, qty, opts, note);
  if (!old || !line) return state;
  const twin = state.cart.find((entry) => entry.key === line.key && entry.key !== key);
  if (twin) return { ...state, cart: state.cart.filter((entry) => entry.key !== key).map((entry) => (entry.key === twin.key ? { ...entry, qty: clampQty(entry.qty + line.qty) } : entry)) };
  return { ...state, cart: state.cart.map((entry) => (entry.key === key ? line : entry)) };
}

export function setMeta(state: State, patch: Partial<CartMeta>): State {
  return { ...state, meta: { ...state.meta, ...patch } };
}

/** Dipanggil setelah pesanan terkirim: keranjang kosong, nama dan meja tetap teringat. */
export function clearCart(state: State): State {
  return { ...state, cart: [], meta: { ...state.meta, note: "", promo: "", redeem: false } };
}

// ---------- Pesanan milik perangkat ini ----------

export function isMine(order: Order, device: string): boolean {
  return Boolean(device) && order.by === device && !order.sim;
}

/** Pesanan dari HP ini, yang terbaru dulu. Pesanan yang diketik kasir di perangkat yang sama tidak ikut. */
export function myOrders(state: Pick<State, "orders" | "history">, device: string): Order[] {
  const live = state.orders.filter((order) => order.channel === "web" && isMine(order, device));
  const known = new Set(live.map((order) => order.id));
  return [...live, ...state.history.filter((order) => !known.has(order.id))].sort((a, b) => b.at - a.at);
}

const RECENT_MS = 24 * 60 * 60_000;

/**
 * Pesanan dari HP ini yang masih berjalan. Selama belum tersambung (`fresh` salah), salinan di
 * riwayat dipakai dulu. Setelah tersambung, pesanan yang tidak lagi dikenal sesinya dianggap lewat.
 */
export function runningOrders(state: Pick<State, "orders" | "history">, device: string, fresh: boolean, now: number): Order[] {
  const known = new Set(state.orders.map((order) => order.id));
  return myOrders(state, device).filter((order) => order.status !== "done" && order.status !== "void" && (fresh ? known.has(order.id) : now - order.at < RECENT_MS));
}

/** Kode untuk pesanan pertama hanya berlaku sekali per perangkat. */
export function usedPromo(state: Pick<State, "orders" | "history">, code: string, device: string): boolean {
  return promoSpent(myOrders(state, device), code);
}

function creditMember(member: Member, order: Order, now: number): Member {
  let { stamps, rewards, lifetime } = member;
  const log = [...member.log];
  if (order.redeemed && rewards > 0) {
    rewards -= 1;
    log.unshift({ at: now, kind: "redeem", n: 1, ref: order.id });
  }
  if (order.stamps > 0) {
    stamps += order.stamps;
    lifetime += order.stamps;
    log.unshift({ at: now, kind: "earn", n: order.stamps, ref: order.id });
    while (stamps >= STAMPS_PER_REWARD) {
      stamps -= STAMPS_PER_REWARD;
      rewards += 1;
    }
  }
  return { ...member, stamps, rewards, lifetime, log: log.slice(0, 40), counted: [order.id, ...(member.counted || [])].slice(0, 200) };
}

/** Pesanan lunas yang dibatalkan: stempelnya ditarik dan minuman gratis yang terpakai dikembalikan. */
function refundMember(member: Member, order: Order): Member {
  let { stamps, rewards } = member;
  if (order.redeemed) rewards += 1;
  stamps -= order.stamps;
  while (stamps < 0 && rewards > 0) {
    stamps += STAMPS_PER_REWARD;
    rewards -= 1;
  }
  return { ...member, stamps: Math.max(0, stamps), rewards, lifetime: Math.max(0, member.lifetime - order.stamps), log: member.log.filter((entry) => entry.ref !== order.id) };
}

/**
 * Dijalankan tiap kali data bersama berubah: stempel member dihitung begitu pesanan lunas, ditarik
 * lagi kalau dibatalkan, dan salinan pesanan dari perangkat ini disimpan sebagai riwayat.
 */
export function settleOwn(state: State, device: string, now: number): State {
  const own = state.orders.filter((order) => isMine(order, device));
  let { member, history } = state;
  if (member) {
    for (const order of [...own].reverse()) {
      if (!order.member || order.at < member.joinedAt) continue;
      const counted = (member.counted || []).includes(order.id);
      if (order.status !== "void" && order.paid && !counted) member = creditMember(member, order, now);
      else if (order.status === "void" && counted && member.log.some((entry) => entry.ref === order.id)) member = refundMember(member, order);
    }
  }
  const saved = new Map(history.map((order) => [order.id, order]));
  const changed = own.filter((order) => order.channel === "web" && !sameStage(saved.get(order.id), order));
  if (changed.length) {
    for (const order of changed) saved.set(order.id, order);
    history = [...saved.values()].sort((a, b) => b.at - a.at).slice(0, MAX_HISTORY);
  }
  return member === state.member && history === state.history ? state : { ...state, member, history };
}

function sameStage(a: Order | undefined, b: Order): boolean {
  return Boolean(a) && a!.status === b.status && a!.paid === b.paid && a!.got === b.got && a!.rating?.stars === b.rating?.stars;
}

/** Perkiraan menit tunggu untuk pesanan baru, dari banyaknya pesanan yang sedang dikerjakan. */
export function waitMinutes(state: Pick<State, "open">, lines: Line[] = []): number {
  let longest = 4;
  for (const line of lines) longest = Math.max(longest, itemById(line.itemId)?.prep || 3);
  return Math.min(40, longest + state.open * 2);
}

// ---------- Reservasi ----------

export type Busy = { tableId: string; time: string; own: boolean };

/** Meja yang sudah dipesan pada satu tanggal: contoh ditambah reservasi pengunjung ini. */
export function busyTables(state: Pick<State, "reservations">, date: string): Busy[] {
  return [
    ...seedReservations(date).map((entry) => ({ tableId: entry.tableId, time: entry.time, own: false })),
    ...state.reservations.filter((entry) => entry.date === date && entry.status === "booked").map((entry) => ({ tableId: entry.tableId, time: entry.time, own: true })),
  ];
}

export function tableFree(busy: Busy[], tableId: string, time: string): boolean {
  const start = toMinutes(time);
  return !busy.some((entry) => entry.tableId === tableId && Math.abs(toMinutes(entry.time) - start) < SLOT_MINUTES);
}

export function addReservation(state: State, input: { name: string; phone: string; date: string; time: string; pax: number; tableId: string; note?: string }, now: number): { state: State; reservation: Reservation | null; error?: "table" | "seats" | "taken" | "name" } {
  const table = tableById(input.tableId);
  if (!table) return { state, reservation: null, error: "table" };
  if (!input.name.trim()) return { state, reservation: null, error: "name" };
  if (input.pax < 1 || input.pax > table.seats) return { state, reservation: null, error: "seats" };
  if (!tableFree(busyTables(state, input.date), input.tableId, input.time)) return { state, reservation: null, error: "taken" };
  const reservation: Reservation = {
    id: uid("r", now),
    code: `RSV-${(hashText(`${now}${input.name}`) % 46656).toString(36).toUpperCase().padStart(3, "0")}`,
    name: input.name.trim().slice(0, 40),
    phone: input.phone.trim().slice(0, 20),
    date: input.date,
    time: input.time,
    pax: input.pax,
    tableId: input.tableId,
    note: (input.note || "").trim().slice(0, 120),
    status: "booked",
    at: now,
  };
  return { state: { ...state, reservations: [reservation, ...state.reservations].slice(0, 30) }, reservation };
}

export function cancelReservation(state: State, id: string): State {
  return { ...state, reservations: state.reservations.map((entry) => (entry.id === id ? { ...entry, status: "cancelled" as const } : entry)) };
}

// ---------- Member ----------

export function joinMember(state: State, input: { name: string; phone: string; birthMonth?: number }, now: number): State {
  const name = input.name.trim().slice(0, 40);
  if (!name) return state;
  const code = (hashText(`${name}${input.phone}${now}`) % 1679616).toString(36).toUpperCase().padStart(4, "0");
  // Member baru langsung dapat satu stempel sebagai ucapan selamat datang.
  const member: Member = { id: `ADFA-${code}`, name, phone: input.phone.trim().slice(0, 20), birthMonth: input.birthMonth || 0, joinedAt: now, stamps: 1, rewards: 0, lifetime: 1, log: [{ at: now, kind: "earn", n: 1, ref: "welcome" }] };
  return { ...state, member };
}

export function updateMember(state: State, patch: Partial<Pick<Member, "name" | "phone" | "birthMonth" | "photo">>): State {
  if (!state.member) return state;
  const name = patch.name !== undefined ? patch.name.trim().slice(0, 40) : state.member.name;
  return { ...state, member: { ...state.member, ...patch, name: name || state.member.name } };
}

/** Menghapus kartu member dari perangkat ini. */
export function leaveMember(state: State): State {
  return { ...state, member: null, meta: { ...state.meta, redeem: false } };
}
