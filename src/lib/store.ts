import { SLOT_MINUTES, TABLES, tableById, toMinutes } from "../content/floor.ts";
import { itemById } from "../content/menu.ts";
import { clampQty, findPromo, makeLine, STAMPS_PER_REWARD, totals } from "./pricing.ts";
import type { Line, Opts } from "./pricing.ts";
import { dayOrdersUntil, hashText, random, randomLines, seedReservations, daypart } from "./seed.ts";
import { wib } from "./time.ts";

/**
 * Satu sumber data untuk situs, kasir, layar dapur, dan dashboard. Semua fungsi di sini
 * murni: menerima keadaan lama dan mengembalikan keadaan baru, sehingga mudah diuji.
 * Penyimpanan ke browser dan sinkron antar-tab ada di useStore.ts.
 */
export type Status = "new" | "making" | "ready" | "done" | "void";
export type Channel = "web" | "kasir";
export type Mode = "dinein" | "pickup" | "takeaway";
/** "nanti" berarti bayar di kasir, belum lunas. */
export type Pay = "qris" | "tunai" | "debit" | "nanti";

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
  cash: number;
  status: Status;
  at: number;
  makingAt: number;
  readyAt: number;
  doneAt: number;
  /** Dapur otomatis: pesanan maju sendiri kalau tidak ada yang menekan tombol. */
  auto: boolean;
  member: boolean;
  stamps: number;
  /** Pesanan simulasi, bukan dibuat pengunjung. */
  sim: boolean;
};

export type Reservation = { id: string; code: string; name: string; phone: string; date: string; time: string; pax: number; tableId: string; note: string; status: "booked" | "cancelled"; at: number };

export type MemberLog = { at: number; kind: "earn" | "redeem"; n: number; ref: string };
export type Member = { id: string; name: string; phone: string; birthMonth: number; joinedAt: number; stamps: number; rewards: number; lifetime: number; log: MemberLog[]; photo?: string };

export type CartMeta = { mode: Mode; table: string; pickupAt: string; pickupNext: boolean; name: string; note: string; promo: string; redeem: boolean };

export type State = {
  v: 1;
  ready: boolean;
  orders: Order[];
  reservations: Reservation[];
  member: Member | null;
  cart: Line[];
  meta: CartMeta;
  soldOut: string[];
  shift: { openedAt: number; float: number };
  autoKitchen: boolean;
  simulate: boolean;
  lastSim: number;
};

export const STORAGE_KEY = "adfa-cafe:v1";
const MAX_ORDERS = 160;

export const EMPTY_META: CartMeta = { mode: "dinein", table: "", pickupAt: "", pickupNext: false, name: "", note: "", promo: "", redeem: false };

export function emptyState(): State {
  return { v: 1, ready: false, orders: [], reservations: [], member: null, cart: [], meta: { ...EMPTY_META }, soldOut: [], shift: { openedAt: 0, float: 500000 }, autoKitchen: true, simulate: true, lastSim: 0 };
}

/** Membaca data tersimpan dengan hati-hati: bentuk yang tidak dikenal diganti keadaan kosong. */
export function revive(raw: string | null): State {
  const fresh = { ...emptyState(), ready: true };
  if (!raw) return fresh;
  try {
    const data = JSON.parse(raw) as Partial<State>;
    if (!data || data.v !== 1 || !Array.isArray(data.orders)) return fresh;
    return {
      ...fresh,
      ...data,
      ready: true,
      orders: data.orders.filter((order) => order && Array.isArray(order.lines)),
      reservations: Array.isArray(data.reservations) ? data.reservations : [],
      cart: Array.isArray(data.cart) ? data.cart.filter((line) => itemById(line.itemId)) : [],
      meta: { ...EMPTY_META, ...(data.meta || {}) },
      soldOut: Array.isArray(data.soldOut) ? data.soldOut : [],
      member: data.member && typeof data.member.id === "string" ? data.member : null,
    };
  } catch {
    return fresh;
  }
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

// ---------- Pesanan ----------

export function ordersOn(state: State, day: string): Order[] {
  return state.orders.filter((order) => order.day === day);
}

/** Nomor antrean melanjutkan pesanan contoh hari itu, jadi tidak selalu mulai dari 1. */
function nextNumber(state: State, now: number): number {
  const day = wib(now).key;
  const today = ordersOn(state, day);
  // Pesanan lama bisa sudah dibuang dari penyimpanan, jadi nomor terakhir ikut diperhitungkan.
  return Math.max(dayOrdersUntil(day, now).length + today.length, ...today.map((order) => order.no)) + 1;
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

function creditMember(state: State, order: Order, now: number): State {
  if (!state.member || !order.member) return state;
  let { stamps, rewards, lifetime } = state.member;
  const log = [...state.member.log];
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
  return { ...state, member: { ...state.member, stamps, rewards, lifetime, log: log.slice(0, 40) } };
}

type NewOrder = {
  channel: Channel;
  lines: Line[];
  mode: Mode;
  table?: string;
  pickupAt?: string;
  pickupNext?: boolean;
  name?: string;
  note?: string;
  promo?: string;
  redeem?: boolean;
  manualPercent?: number;
  pay: Pay;
  cash?: number;
  member?: boolean;
  sim?: boolean;
};

export function createOrder(state: State, input: NewOrder, now: number): { state: State; order: Order | null } {
  const lines = input.lines.filter((line) => itemById(line.itemId) && line.qty > 0);
  if (!lines.length) return { state, order: null };
  const member = Boolean(input.member && state.member);
  const redeemed = Boolean(input.redeem && member && state.member!.rewards > 0);
  const sum = totals(lines, { promo: input.promo, redeem: redeemed, manualPercent: input.manualPercent });
  const order: Order = {
    id: uid("o", now),
    no: nextNumber(state, now),
    day: wib(now).key,
    channel: input.channel,
    mode: input.mode,
    table: input.mode === "dinein" ? (input.table || "").slice(0, 4) : "",
    pickupAt: input.mode === "pickup" ? input.pickupAt || "" : "",
    ...(input.mode === "pickup" && input.pickupNext ? { pickupNext: true } : {}),
    name: (input.name || "").trim().slice(0, 40),
    note: (input.note || "").trim().slice(0, 120),
    lines,
    subtotal: sum.subtotal,
    discount: sum.discount,
    total: sum.total,
    promo: sum.promoDiscount > 0 ? (input.promo || "").trim().toUpperCase() : "",
    redeemed: sum.rewardDiscount > 0,
    pay: input.pay,
    paid: input.pay !== "nanti",
    cash: input.pay === "tunai" ? Math.max(sum.total, input.cash || 0) : 0,
    status: "new",
    at: now,
    makingAt: 0,
    readyAt: 0,
    doneAt: 0,
    auto: state.autoKitchen,
    member,
    stamps: member ? sum.stamps : 0,
    sim: Boolean(input.sim),
  };
  let next: State = { ...state, orders: trimOrders([order, ...state.orders]) };
  if (order.paid) next = creditMember(next, order, now);
  return { state: next, order };
}

/** Kode untuk pesanan pertama hanya berlaku sekali. Pesanan yang dibatalkan tidak dihitung. */
export function usedPromo(state: State, code: string): boolean {
  const promo = findPromo(code);
  return Boolean(promo?.once && state.orders.some((order) => !order.sim && order.channel === "web" && order.status !== "void" && order.promo === promo.code));
}

/** Pesanan dari situs: isi keranjang menjadi pesanan, lalu keranjang dikosongkan. */
export function checkout(state: State, pay: Pay, now: number): { state: State; order: Order | null } {
  const result = createOrder(
    state,
    { channel: "web", lines: state.cart, mode: state.meta.mode, table: state.meta.table, pickupAt: state.meta.pickupAt, pickupNext: state.meta.pickupNext, name: state.meta.name, note: state.meta.note, promo: usedPromo(state, state.meta.promo) ? "" : state.meta.promo, redeem: state.meta.redeem, pay, member: Boolean(state.member) },
    now,
  );
  if (!result.order) return result;
  return { state: { ...result.state, cart: [], meta: { ...result.state.meta, note: "", promo: "", redeem: false } }, order: result.order };
}

function patchOrder(state: State, id: string, patch: (order: Order) => Order): State {
  let changed = false;
  const orders = state.orders.map((order) => {
    if (order.id !== id) return order;
    const next = patch(order);
    if (next !== order) changed = true;
    return next;
  });
  return changed ? { ...state, orders } : state;
}

const FLOW: Status[] = ["new", "making", "ready", "done"];

/** Pesanan lunas yang dibatalkan: stempelnya ditarik dan minuman gratis yang terpakai dikembalikan. */
function refundMember(state: State, order: Order): State {
  if (!state.member || !order.member || !order.paid || !state.member.log.some((entry) => entry.ref === order.id)) return state;
  let { stamps, rewards } = state.member;
  if (order.redeemed) rewards += 1;
  stamps -= order.stamps;
  while (stamps < 0 && rewards > 0) {
    stamps += STAMPS_PER_REWARD;
    rewards -= 1;
  }
  return { ...state, member: { ...state.member, stamps: Math.max(0, stamps), rewards, lifetime: Math.max(0, state.member.lifetime - order.stamps), log: state.member.log.filter((entry) => entry.ref !== order.id) } };
}

/** Membatalkan pesanan yang belum dibuat. */
export function voidOrder(state: State, id: string, now: number): State {
  const order = state.orders.find((entry) => entry.id === id);
  if (!order || order.status === "void" || order.status === "done") return state;
  return refundMember(setStatus(state, id, "void", now), order);
}

/** Memindahkan pesanan ke tahap lain. Kalau ditekan orang, dapur otomatis berhenti untuk pesanan itu. */
export function setStatus(state: State, id: string, status: Status, now: number, manual = true): State {
  return patchOrder(state, id, (order) => {
    if (order.status === status || order.status === "void") return order;
    const next: Order = { ...order, status, auto: manual ? false : order.auto };
    if (status === "making") next.makingAt = order.makingAt || now;
    if (status === "ready") {
      next.makingAt = order.makingAt || now;
      next.readyAt = now;
    }
    if (status === "done") {
      next.makingAt = order.makingAt || now;
      next.readyAt = order.readyAt || now;
      next.doneAt = now;
    }
    if (status === "new") {
      next.makingAt = 0;
      next.readyAt = 0;
      next.doneAt = 0;
    }
    return next;
  });
}

export function nextStatus(status: Status): Status | null {
  const index = FLOW.indexOf(status);
  return index >= 0 && index < FLOW.length - 1 ? FLOW[index + 1]! : null;
}

/** Menerima pembayaran untuk pesanan "bayar di kasir". */
export function payOrder(state: State, id: string, pay: Exclude<Pay, "nanti">, cash: number, now: number): State {
  const order = state.orders.find((entry) => entry.id === id);
  if (!order || order.paid || order.status === "void") return state;
  const paid: Order = { ...order, pay, paid: true, cash: pay === "tunai" ? Math.max(order.total, cash) : 0 };
  return creditMember({ ...state, orders: state.orders.map((entry) => (entry.id === id ? paid : entry)) }, paid, now);
}

/** Detik yang dibutuhkan dapur otomatis. Waktunya dipercepat supaya demo tidak membosankan. */
export function makingSeconds(order: Pick<Order, "lines">): number {
  let longest = 2;
  for (const line of order.lines) longest = Math.max(longest, itemById(line.itemId)?.prep || 2);
  return Math.min(80, Math.max(28, 16 + longest * 5));
}

const AUTO_ACCEPT_SECONDS = 9;
const AUTO_SERVE_SECONDS = 70;
const AUTO_PICKUP_SECONDS = 140;
const SIM_EVERY_SECONDS = 38;
const SIM_MAX_OPEN = 6;
const STALE_MS = 6 * 60 * 60_000;
const STALE_NEXT_MS = 18 * 60 * 60_000;

/** Dipanggil tiap detik: memajukan pesanan otomatis, dan sesekali memasukkan pesanan simulasi. */
export function tick(state: State, now: number, staffOpen = false): State {
  let next = state;
  const today = wib(now).key;
  for (const order of state.orders) {
    if (order.status === "done" || order.status === "void") continue;
    // Pesanan kemarin yang tertinggal ditutup: yang lunas dianggap selesai, yang belum dibayar batal.
    if (order.day !== today && now - order.at > (order.pickupNext ? STALE_NEXT_MS : STALE_MS)) {
      next = setStatus(next, order.id, order.paid ? "done" : "void", now, false);
      continue;
    }
    if (!order.auto) continue;
    if (order.status === "new" && now - order.at >= AUTO_ACCEPT_SECONDS * 1000) next = setStatus(next, order.id, "making", now, false);
    else if (order.status === "making" && now - order.makingAt >= makingSeconds(order) * 1000) next = setStatus(next, order.id, "ready", now, false);
    else if (order.status === "ready" && now - order.readyAt >= (order.mode === "pickup" ? AUTO_PICKUP_SECONDS : AUTO_SERVE_SECONDS) * 1000) {
      // Pesanan yang belum dibayar menunggu di kasir, tidak ikut selesai sendiri.
      if (order.paid) next = setStatus(next, order.id, "done", now, false);
    }
  }
  if (staffOpen && next.simulate && now - next.lastSim >= SIM_EVERY_SECONDS * 1000) {
    const open = next.orders.filter((order) => order.status === "new" || order.status === "making").length;
    next = open < SIM_MAX_OPEN ? simulateOrder(next, now) : { ...next, lastSim: now };
  }
  return next;
}

const SIM_NAMES = ["Dimas", "Sekar", "Raka", "Nadia", "Bima", "Laras", "Yoga", "Citra", "Arya", "Tiara", "Fajar", "Maya"];

/** Pesanan masuk buatan, supaya kasir dan dapur terasa hidup saat dicoba sendirian. */
export function simulateOrder(state: State, now: number): State {
  const next = random(hashText(`sim:${now}:${state.orders.length}:${state.orders[0]?.no ?? 0}`));
  const clock = wib(now);
  const lines = randomLines(next, daypart(clock.hour)).filter((line) => !state.soldOut.includes(line.itemId));
  if (!lines.length) return { ...state, lastSim: now };
  const web = next() < 0.6;
  const dinein = next() < 0.6;
  const table = TABLES[Math.floor(next() * TABLES.length)]!.id;
  const pickup = clock.minutes + 15 + Math.floor(next() * 3) * 5;
  const result = createOrder(
    { ...state, member: null },
    {
      channel: web ? "web" : "kasir",
      lines,
      mode: dinein ? "dinein" : web ? "pickup" : "takeaway",
      table,
      pickupAt: `${String(Math.floor(pickup / 60) % 24).padStart(2, "0")}:${String(pickup % 60).padStart(2, "0")}`,
      name: SIM_NAMES[Math.floor(next() * SIM_NAMES.length)]!,
      pay: web ? (next() < 0.8 ? "qris" : "nanti") : next() < 0.5 ? "qris" : "tunai",
      sim: true,
    },
    now,
  );
  return { ...result.state, member: state.member, lastSim: now };
}

/** Perkiraan menit tunggu untuk pesanan baru, dari banyaknya pesanan yang sedang dikerjakan. */
export function waitMinutes(state: State, lines: Line[] = []): number {
  const open = state.orders.filter((order) => order.status === "new" || order.status === "making").length;
  let longest = 4;
  for (const line of lines) longest = Math.max(longest, itemById(line.itemId)?.prep || 3);
  return Math.min(40, longest + open * 2);
}

// ---------- Reservasi ----------

export type Busy = { tableId: string; time: string; own: boolean };

/** Meja yang sudah dipesan pada satu tanggal: contoh ditambah reservasi pengunjung ini. */
export function busyTables(state: State, date: string): Busy[] {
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

// ---------- Dapur ----------

/** Dapur otomatis dinyalakan atau dimatikan, termasuk untuk pesanan yang sedang berjalan. */
export function setAutoKitchen(state: State, on: boolean): State {
  return { ...state, autoKitchen: on, orders: state.orders.map((order) => (order.status === "done" || order.status === "void" || order.auto === on ? order : { ...order, auto: on })) };
}

export function setSimulate(state: State, on: boolean): State {
  return { ...state, simulate: on };
}

// ---------- Lain-lain ----------

export function toggleSoldOut(state: State, itemId: string): State {
  const soldOut = state.soldOut.includes(itemId) ? state.soldOut.filter((id) => id !== itemId) : [...state.soldOut, itemId];
  return { ...state, soldOut, cart: state.cart.filter((line) => !soldOut.includes(line.itemId)) };
}
