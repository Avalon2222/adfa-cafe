"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { act as applyAct, actOnce, emptyRoom, merge, openRoom, randomCode, refill, reviveRoom, snapshot, tick } from "./room";
import type { Action, Room, Who } from "./room";
import { DEVICE_KEY, joinSession, newDevice, reviveSession, SESSION_KEY } from "./session";
import type { Session } from "./session";
import { emptyPersonal, emptyShown, emptyState, OLD_STORAGE_KEY, personalOf, revive, settleOwn, STORAGE_KEY } from "./store";
import type { State } from "./store";
import { HAND_SCREENS, PROTOCOL, STAFF_SCREENS } from "./wire";
import type { Ack, FromClient, FromServer, Peers, Screen } from "./wire";

/**
 * Penghubung antara halaman dan data. Bagian pribadi (keranjang, member, reservasi) tersimpan di
 * localStorage perangkat ini. Bagian bersama (pesanan, pembayaran, panggilan) datang dari server
 * langsung lewat WebSocket, sehingga HP pembeli, kasir, dapur, dan dashboard di perangkat berbeda
 * berubah bersamaan. Kalau server itu tidak bisa dihubungi, aturan yang sama dijalankan di
 * peramban ini dan dibagi antar-tab, jadi demonya tetap bisa dipakai di satu perangkat.
 */
const LIVE_URL = (process.env.NEXT_PUBLIC_LIVE_URL || "https://cafe-live.adfastones.com").replace(/^http/, "ws").replace(/\/$/, "");
const LOCAL_KEY = "adfa-cafe:lokal";
const HANDS_KEY = "adfa-cafe:lokal-dapur";

const LOCAL_AFTER_MS = 6000;
const ANSWER_MS = 12_000;
const CLOSE_AFTER_MS = 20_000;
const PING_EVERY_MS = 25_000;
const IDLE_MS = 40 * 60_000;

/** idle: belum perlu tersambung. lost: tadi tersambung, sekarang mencoba lagi. local: berjalan di perangkat ini saja. */
export type Link = "idle" | "connecting" | "live" | "lost" | "local";
export type Live = { link: Link; session: Session; peers: Peers };

const NO_PEERS: Peers = { screens: [], guests: [], hands: false };
const SERVER_STATE: State = emptyState();
const SERVER_LIVE: Live = { link: "idle", session: { own: "", code: "", at: 0, guest: false }, peers: NO_PEERS };

let state: State = SERVER_STATE;
let live: Live = SERVER_LIVE;
let device = "";
let skew = 0;
let loaded = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of [...listeners]) listener();
}

function setLive(patch: Partial<Live>) {
  live = { ...live, ...patch };
  emit();
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
  } catch {
    // Mode privat atau penyimpanan penuh: situs tetap jalan, hanya tidak tersimpan.
  }
}

// ---------- Memuat dan menyimpan ----------

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  device = read(DEVICE_KEY) || "";
  if (!/^[A-Z0-9]{16}$/.test(device)) {
    device = newDevice();
    write(DEVICE_KEY, device);
  }
  const now = Date.now();
  let session = reviveSession(read(SESSION_KEY), now);
  // Tautan dari QR membawa ?sesi=K7M2QX. Dibaca paling awal, sebelum ada sambungan ke sesi lain.
  const url = new URL(location.href);
  if (url.searchParams.has("sesi")) {
    session = joinSession(session, url.searchParams.get("sesi"), ["meja", "kode", "ambil"].some((key) => url.searchParams.has(key)), now);
    url.searchParams.delete("sesi");
    history.replaceState(history.state, "", url.pathname + url.search + url.hash);
  }
  write(SESSION_KEY, session);
  live = { ...live, session };
  state = { ...emptyShown(), ...revive(read(STORAGE_KEY) ?? read(OLD_STORAGE_KEY)), ready: true };

  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY) {
      state = { ...state, ...revive(event.newValue) };
      emit();
    } else if (event.key === LOCAL_KEY && live.link === "local" && event.newValue) {
      const room = parseRoom(event.newValue);
      if (room) showLocal(room);
    } else if (event.key === SESSION_KEY && event.newValue) {
      const next = reviveSession(event.newValue, Date.now());
      if (next.code !== live.session.code) switchTo(next);
      else setLive({ session: next });
    }
  });
  window.addEventListener("online", () => retry(0));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      touch();
      if (!socket) retry(0);
      else ping();
    }
    tellPresence();
  });
  for (const type of ["pointerdown", "keydown", "touchstart"] as const) window.addEventListener(type, touch, { passive: true, capture: true });
  window.setInterval(everySecond, 1000);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  load();
  return () => {
    listeners.delete(listener);
  };
}

/** Hanya bagian yang berubah yang ditimpa, supaya tab lain yang baru mengosongkan keranjang tidak tertulis ulang dengan isi lama. */
function keep(before: State, after: State) {
  const was = personalOf(before);
  const now = personalOf(after);
  const changed = (Object.keys(now) as (keyof typeof now)[]).filter((key) => now[key] !== was[key]);
  if (!changed.length) return;
  write(STORAGE_KEY, { ...revive(read(STORAGE_KEY) ?? read(OLD_STORAGE_KEY)), ...Object.fromEntries(changed.map((key) => [key, now[key]])) });
}

function commit(next: State) {
  const settled = settleOwn(next, device, clockNow());
  if (settled === state) return;
  const before = state;
  state = settled;
  if (settled.meta.table !== before.meta.table || settled.meta.mode !== before.meta.mode) greet();
  keep(before, settled);
  emit();
}

/** Mengubah data pribadi dengan fungsi murni dari store.ts, menyimpannya, lalu memberi tahu semua komponen. */
export function update(change: (current: State) => State): State {
  load();
  commit(change(state));
  return state;
}

export function getState(): State {
  load();
  return state;
}

/** Seluruh data. `ready` bernilai false selama halaman masih versi server. */
export function useStore(): State {
  return useSyncExternalStore(subscribe, () => state, () => SERVER_STATE);
}

export function useLive(): Live {
  return useSyncExternalStore(subscribe, () => live, () => SERVER_LIVE);
}

export function deviceId(): string {
  load();
  return device;
}

/** Jam server: HP pembeli yang jamnya meleset tetap menghitung mundur dengan benar. */
export function clockNow(): number {
  return Date.now() + (Math.abs(skew) > 1500 ? skew : 0);
}

/** Jam yang berdetak. Bernilai 0 di server, supaya halaman statis tidak membawa waktu saat dibangun. */
export function useClock(every = 1000): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(clockNow());
    const timer = window.setInterval(() => setNow(clockNow()), every);
    return () => window.clearInterval(timer);
  }, [every]);
  return now;
}

// ---------- Siapa yang butuh sambungan ----------

type Need = { screen: Screen; watch: string };
const needs = new Set<Need>();
let closing = 0;

function current(): Need {
  const list = [...needs];
  return list.find((need) => HAND_SCREENS.includes(need.screen)) || list.find((need) => STAFF_SCREENS.includes(need.screen)) || list.find((need) => need.screen === "bayar") || list[0] || { screen: "situs", watch: "" };
}

function who(): Who {
  return { staff: STAFF_SCREENS.includes(current().screen), device };
}

/** Dipasang selama komponennya tampil: layar ini ikut mendengarkan sesi demo. */
function need(screen: Screen, watch = ""): () => void {
  load();
  const entry: Need = { screen, watch };
  needs.add(entry);
  window.clearTimeout(closing);
  if (socket) greet();
  else retry(0);
  return () => {
    needs.delete(entry);
    window.clearTimeout(closing);
    // Pindah halaman sebentar tidak perlu memutus dan menyambung ulang.
    closing = window.setTimeout(() => {
      if (needs.size) greet();
      else hangUp("idle");
    }, needs.size ? 300 : CLOSE_AFTER_MS);
  };
}

export function useScreen(screen: Screen, on = true, watch = "") {
  useEffect(() => (on ? need(screen, watch) : undefined), [screen, on, watch]);
}

// ---------- Sambungan ----------

let socket: WebSocket | null = null;
let greeted = "";
let tries = 0;
let retryTimer = 0;
let localTimer = 0;
let lastHeard = 0;
let lastTouch = Date.now();
let wasLive = false;
let presence = true;

type Job = { i: string; a: Action; resolve: (ack: Ack) => void; timer: number; sent: boolean; guessed: boolean };
const jobs = new Map<string, Job>();

function awake(): boolean {
  return document.visibilityState === "visible" && Date.now() - lastTouch < IDLE_MS;
}

function touch() {
  lastTouch = Date.now();
  if (!presence) tellPresence();
}

function tellPresence() {
  const on = awake();
  if (on === presence) return;
  presence = on;
  push({ t: "on", on });
}

function push(message: FromClient): boolean {
  if (!socket || socket.readyState !== WebSocket.OPEN || !greeted) return false;
  socket.send(JSON.stringify(message));
  return true;
}

function greet() {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  const { screen, watch } = current();
  const table = state.meta.mode === "dinein" ? state.meta.table : "";
  presence = awake();
  const hello: FromClient = { t: "hi", v: PROTOCOL, screen, device, table, watch, on: presence, frame: window.self !== window.top };
  const text = JSON.stringify(hello);
  if (text === greeted) return;
  greeted = text;
  socket.send(text);
}

function ping() {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  const at = Date.now();
  const line = socket;
  line.send("ping");
  window.setTimeout(() => {
    // Tidak ada jawaban: sambungannya mati diam-diam, biasa terjadi setelah HP tidur.
    if (line === socket && lastHeard < at) drop(line);
  }, 6000);
}

function drop(line: WebSocket) {
  if (line !== socket) return;
  line.onopen = line.onmessage = line.onclose = line.onerror = null;
  try {
    line.close();
  } catch {
    // sudah tertutup
  }
  socket = null;
  greeted = "";
  for (const job of jobs.values()) job.sent = false;
  if (!needs.size && !jobs.size) return setLive({ link: "idle", peers: NO_PEERS });
  if (live.link === "live") setLive({ link: "lost" });
  retry();
}

function hangUp(link: Link) {
  window.clearTimeout(retryTimer);
  window.clearTimeout(localTimer);
  localTimer = 0;
  const line = socket;
  socket = null;
  greeted = "";
  if (line) {
    line.onopen = line.onmessage = line.onclose = line.onerror = null;
    line.close(1000);
  }
  setLive({ link, peers: NO_PEERS });
}

function retry(delay = Math.min(20_000, 700 * 1.8 ** tries) * (0.8 + Math.random() * 0.4)) {
  if (typeof WebSocket === "undefined" || (!needs.size && !jobs.size) || socket) return;
  window.clearTimeout(retryTimer);
  if (live.link === "idle") {
    setLive({ link: "connecting" });
    window.clearTimeout(localTimer);
    localTimer = window.setTimeout(goLocal, LOCAL_AFTER_MS);
  }
  retryTimer = window.setTimeout(connect, delay);
}

function connect() {
  if (socket || (!needs.size && !jobs.size)) return;
  tries += 1;
  let line: WebSocket;
  try {
    line = new WebSocket(`${LIVE_URL}/r/${live.session.code}`);
  } catch {
    return retry();
  }
  socket = line;
  const slow = window.setTimeout(() => drop(line), 9000);
  line.onopen = () => {
    lastHeard = Date.now();
    greeted = "";
    greet();
  };
  line.onmessage = (event) => {
    window.clearTimeout(slow);
    lastHeard = Date.now();
    if (event.data !== "pong") hear(JSON.parse(String(event.data)) as FromServer);
  };
  line.onclose = line.onerror = () => {
    window.clearTimeout(slow);
    drop(line);
  };
}

function hear(message: FromServer) {
  if (message.t === "snap") {
    skew = message.now - Date.now();
    tries = 0;
    wasLive = true;
    window.clearTimeout(localTimer);
    localTimer = 0;
    const session = { ...live.session, at: Date.now() };
    write(SESSION_KEY, session);
    const wasLocal = live.link === "local";
    live = { link: "live", session, peers: message.peers };
    // Demo dimulai ulang dari salah satu layar: keranjang dan riwayat di semua perangkat ikut bersih.
    const base = message.reset ? { ...state, cart: [], history: [], meta: { ...emptyPersonal().meta, mode: state.meta.mode, table: state.meta.table } } : state;
    const next = merge(base, message.p, true);
    if (message.reset) for (const listener of resets) listener();
    commit(next);
    emit();
    // Yang dikerjakan selagi server tidak terjangkau menyusul dikirim sekarang.
    if (wasLocal) for (const { i, a } of backlog.splice(0)) push({ t: "act", i, a });
    flush();
  } else if (message.t === "patch") {
    commit(merge(state, message.p));
  } else if (message.t === "peers") {
    setLive({ peers: { screens: message.screens, guests: message.guests, hands: message.hands } });
  } else if (message.t === "ack") {
    const job = jobs.get(message.i);
    if (!job) return;
    // Tebakan di layar ini ternyata ditolak server, jadi keadaan yang benar diminta lagi.
    if (!message.ok && job.guessed) push({ t: "sync" });
    finish(job, message);
  }
}

const resets = new Set<() => void>();

/** Dipanggil saat demo dimulai ulang dari perangkat mana pun di sesi ini. */
export function onReset(listener: () => void): () => void {
  resets.add(listener);
  return () => resets.delete(listener);
}

// ---------- Mengirim aksi ----------

/** Aksi yang hasilnya sudah pasti, jadi langsung tampak di layar tanpa menunggu jawaban server. */
const GUESSED = new Set<Action["k"]>(["status", "line", "soldout", "auto", "sim", "answer", "call", "rate"]);

function finish(job: Job, ack: Ack) {
  window.clearTimeout(job.timer);
  jobs.delete(job.i);
  const { ok, error, order, payment, amount, items } = ack;
  job.resolve({ ok, error, order, payment, amount, items });
  if (!needs.size && !jobs.size) closing = window.setTimeout(() => !needs.size && !jobs.size && hangUp("idle"), CLOSE_AFTER_MS);
}

function flush() {
  for (const job of jobs.values()) if (!job.sent) job.sent = push({ t: "act", i: job.i, a: job.a });
}

function shownRoom(): Room {
  const { orders, payments, calls, feed, soldOut, shift, autoKitchen, simulate, display } = state;
  return { ...emptyRoom(), orders, payments, calls, feed, soldOut, shift, autoKitchen, simulate, display };
}

/** Mengirim satu aksi ke sesi demo dan menunggu jawabannya. */
export function send(action: Action): Promise<Ack> {
  load();
  const id = `${Date.now().toString(36)}${randomCode(4)}`;
  if (live.link === "local") return Promise.resolve(runLocal(id, action));
  let guessed = false;
  if (GUESSED.has(action.k)) {
    const out = applyAct(shownRoom(), action, who(), clockNow());
    if (!out.ok) return Promise.resolve({ ok: false, error: out.error });
    guessed = out.room.orders !== state.orders || out.room.calls !== state.calls || out.room.soldOut !== state.soldOut || out.room.autoKitchen !== state.autoKitchen || out.room.simulate !== state.simulate;
    if (guessed) commit({ ...state, orders: out.room.orders, calls: out.room.calls, soldOut: out.room.soldOut, autoKitchen: out.room.autoKitchen, simulate: out.room.simulate });
  }
  return new Promise((resolve) => {
    const job: Job = { i: id, a: action, resolve, sent: false, guessed, timer: 0 };
    job.timer = window.setTimeout(() => finish(job, { ok: false, error: "offline" }), ANSWER_MS);
    jobs.set(id, job);
    job.sent = push({ t: "act", i: id, a: action });
    if (!job.sent && !socket) retry(0);
  });
}

// ---------- Cadangan: berjalan di perangkat ini saja ----------

let local: Room | null = null;
let handsAt = 0;
const backlog: { i: string; a: Action }[] = [];

function parseRoom(raw: string | null): Room | null {
  try {
    return reviveRoom(JSON.parse(raw || "null"));
  } catch {
    return null;
  }
}

function goLocal() {
  localTimer = 0;
  if (wasLive || live.link === "live" || (!needs.size && !jobs.size)) return;
  const now = Date.now();
  const saved = parseRoom(read(LOCAL_KEY));
  const fresh = saved && now - (saved.orders[0]?.at ?? saved.bornAt) < 12 * 60 * 60_000 ? saved : openRoom(now);
  live = { ...live, link: "local", peers: { ...NO_PEERS, screens: [...needs].map((entry) => entry.screen).filter((screen) => STAFF_SCREENS.includes(screen)) } };
  saveLocal(who().staff ? refill(tick(fresh, now), now) : tick(fresh, now));
  for (const job of [...jobs.values()]) finish(job, runLocal(job.i, job.a));
  emit();
}

function showLocal(room: Room) {
  local = room;
  commit(merge(state, snapshot(room, { staff: true, device, watch: "" }), true));
}

function saveLocal(room: Room) {
  if (room === local) return;
  write(LOCAL_KEY, room);
  showLocal(room);
}

function runLocal(id: string, action: Action): Ack {
  const room = local ?? parseRoom(read(LOCAL_KEY)) ?? openRoom(Date.now());
  const out = actOnce(room, id, action, who(), Date.now());
  if (out.ok) {
    if (out.whole) for (const listener of resets) listener();
    if (action.k !== "display" && backlog.length < 40) backlog.push({ i: id, a: action });
    saveLocal(out.room);
  }
  return { ok: out.ok, error: out.error, order: out.order, payment: out.payment, amount: out.amount, items: out.items };
}

function everySecond() {
  if (socket && Date.now() - lastHeard > PING_EVERY_MS && document.visibilityState === "visible") {
    lastHeard = Date.now() - PING_EVERY_MS + 7000;
    ping();
  }
  tellPresence();
  if (live.link !== "local" || !local || document.visibilityState !== "visible") return;
  const now = Date.now();
  const screens = [...needs].map((entry) => entry.screen);
  if (screens.some((screen) => HAND_SCREENS.includes(screen)) && now - handsAt > 5000) {
    handsAt = now;
    write(HANDS_KEY, String(now));
  }
  saveLocal(tick(local, now, { hands: now - Number(read(HANDS_KEY) || 0) < 60_000, awake: screens.some((screen) => STAFF_SCREENS.includes(screen)) }));
}

// ---------- Sesi ----------

function switchTo(session: Session) {
  write(SESSION_KEY, session);
  wasLive = false;
  tries = 0;
  local = null;
  hangUp("idle");
  live = { ...live, session };
  state = { ...state, ...emptyShown() };
  emit();
  retry(0);
}

/** Pindah ke sesi demo lain, misalnya untuk membuka kasir di perangkat kedua. */
export function join(code: string, guest = false): boolean {
  load();
  const next = joinSession(live.session, code, guest, Date.now());
  if (next === live.session) return false;
  if (next.code === live.session.code) {
    write(SESSION_KEY, next);
    setLive({ session: next });
  } else switchTo(next);
  return true;
}

/** Memulai ulang demo: semua perangkat di sesi ini kembali ke awal, dan data pribadi di perangkat ini dihapus. */
export async function resetDemo(): Promise<boolean> {
  const ack = await send({ k: "reset" });
  if (!ack.ok) return false;
  try {
    sessionStorage.removeItem("adfa-cafe:chat");
  } catch {
    // diabaikan
  }
  commit({ ...state, ...emptyPersonal() });
  return true;
}
