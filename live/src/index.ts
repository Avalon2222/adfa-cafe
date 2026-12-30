import { DurableObject } from "cloudflare:workers";
import { actOnce, cleanCode, diff, emptyRoom, nextDue, openRoom, refill, reviveRoom, snapshot, tick } from "../../src/lib/room.ts";
import type { Action, Pace, Room, Viewer } from "../../src/lib/room.ts";
import { tableById } from "../../src/content/floor.ts";
import { atWib, hoursFor, wib } from "../../src/lib/time.ts";
import { HAND_SCREENS, PROTOCOL, SCREENS, STAFF_SCREENS } from "../../src/lib/wire.ts";
import type { FromClient, FromServer, Guest, Peers, Screen } from "../../src/lib/wire.ts";

/**
 * Server langsung untuk demo ADFA Cafe. Tiap sesi demo punya satu Durable Object yang memegang
 * pesanannya dan mengabari semua perangkat di sesi itu: HP pembeli, kasir, dapur, dan dashboard.
 * Aturan pesanannya sendiri ada di src/lib/room.ts, file yang sama dengan yang dipakai situs.
 */
export interface Env {
  ROOMS: DurableObjectNamespace<RoomServer>;
  GATE?: { limit(options: { key: string }): Promise<{ success: boolean }> };
  ORIGINS: string;
}

/** Yang diingat tentang satu sambungan, ikut tersimpan saat objeknya tidur. */
type Seat = { screen: Screen; device: string; table: string; watch: string; on: boolean; offAt: number; frame: boolean };

const KEEP_MS = 36 * 60 * 60_000;
const HANDS_LINGER_MS = 60_000;
const MAX_SOCKETS = 60;
const MAX_MESSAGE = 16_384;
const BURST = 40;
const REFILL_PER_SECOND = 6;

function allowed(origin: string | null, list: string): boolean {
  if (!origin) return false;
  let host: string;
  try {
    host = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }
  return list.split(",").some((rule) => {
    const wanted = rule.trim().toLowerCase();
    if (!wanted) return false;
    // "adfa-cafe-*.vercel.app" untuk pratinjau, "localhost:*" untuk pengembangan.
    const star = wanted.indexOf("*");
    return star < 0 ? host === wanted : host.length >= wanted.length - 1 && host.startsWith(wanted.slice(0, star)) && host.endsWith(wanted.slice(star + 1));
  });
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    const code = cleanCode(/^\/r\/([A-Za-z0-9]+)$/.exec(url.pathname)?.[1]);
    if (!code) return Response.json({ name: "adfa-cafe-live", ok: url.pathname === "/" }, { status: url.pathname === "/" ? 200 : 404, headers: { "cache-control": "no-store" } });
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("Butuh sambungan WebSocket", { status: 426 });
    if (!allowed(request.headers.get("origin"), env.ORIGINS)) return new Response("Asal tidak dikenal", { status: 403 });
    if (env.GATE) {
      const { success } = await env.GATE.limit({ key: request.headers.get("cf-connecting-ip") || "tanpa-ip" });
      if (!success) return new Response("Terlalu sering", { status: 429 });
    }
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
  },
} satisfies ExportedHandler<Env>;

export class RoomServer extends DurableObject<Env> {
  private room: Room | null = null;
  private usedAt = 0;
  private alarmAt = 0;
  private buckets = new WeakMap<WebSocket, { left: number; at: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    void ctx.blockConcurrencyWhile(async () => {
      this.room = reviveRoom(await ctx.storage.get("room"));
      this.usedAt = (await ctx.storage.get<number>("usedAt")) ?? 0;
      this.alarmAt = (await ctx.storage.getAlarm()) ?? 0;
    });
  }

  override async fetch(): Promise<Response> {
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS) return new Response("Sesi ini penuh", { status: 503 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  override async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== "string" || raw.length > MAX_MESSAGE) return socket.close(1009, "terlalu besar");
    if (!this.take(socket)) return this.send(socket, { t: "ack", i: messageId(raw), ok: false, error: "busy" });
    let message: FromClient;
    try {
      message = JSON.parse(raw) as FromClient;
    } catch {
      return socket.close(1007, "bukan JSON");
    }
    const now = Date.now();
    if (message.t === "hi") return this.hello(socket, message, now);
    const seat = seatOf(socket);
    if (!seat || !this.room) return socket.close(1008, "belum menyapa");

    if (message.t === "sync") {
      this.advance(now);
      return this.send(socket, { t: "snap", v: PROTOCOL, now, p: snapshot(this.room, viewer(seat)), peers: this.peers(now) });
    }
    if (message.t === "on") {
      const next: Seat = { ...seat, on: Boolean(message.on), offAt: message.on ? 0 : now };
      socket.serializeAttachment(next);
      this.advance(now);
      this.tellPeers(now);
      return this.plan(now);
    }
    if (message.t === "act" && message.a && typeof message.i === "string" && message.i.length <= 60) return this.run(socket, seat, message.i, message.a, now);
  }

  override async webSocketClose(socket: WebSocket, code: number, _reason: string, clean: boolean): Promise<void> {
    // Kode 1005 dan 1006 tidak boleh dikirim balik.
    if (clean && code !== 1005 && code !== 1006) socket.close(code);
    this.left(socket);
  }

  override async webSocketError(socket: WebSocket): Promise<void> {
    this.left(socket);
  }

  override async alarm(): Promise<void> {
    this.alarmAt = 0;
    const now = Date.now();
    if (!this.ctx.getWebSockets().length && now - this.usedAt >= KEEP_MS) {
      // Sesi yang tidak dibuka lagi selama satu setengah hari dihapus bersih.
      this.room = null;
      this.usedAt = 0;
      await this.ctx.storage.deleteAll();
      return;
    }
    this.advance(now);
    this.tellPeers(now, true);
    this.plan(now);
  }

  private hello(socket: WebSocket, message: Extract<FromClient, { t: "hi" }>, now: number): void {
    const screen: Screen = SCREENS.includes(message.screen) ? message.screen : "situs";
    const device = /^[A-Za-z0-9]{8,40}$/.test(message.device) ? message.device : "";
    const seat: Seat = { screen, device, table: tableById(String(message.table || ""))?.id ?? "", watch: cleanCode(message.watch), on: message.on !== false, offAt: message.on === false ? now : 0, frame: message.frame === true };
    const others = this.seats().filter((entry) => entry.socket !== socket);
    const today = wib(now).key;

    let room = this.room;
    if (!room || (!others.length && wib(this.usedAt || room.bornAt).key !== today)) {
      // Sesi baru, atau sesi kemarin yang dibuka lagi: hari ini dimulai dengan lembar bersih.
      const fresh = openRoom(now, room?.simulate ?? true);
      const from = room?.seq ?? 0;
      room = { ...fresh, autoKitchen: room?.autoKitchen ?? false, soldOut: room?.soldOut ?? [], seen: room?.seen ?? [], seq: from + fresh.seq, feed: fresh.feed.map((entry) => ({ ...entry, id: entry.id + from })) };
    } else {
      room = tick(room, now, this.pace(now));
      if (STAFF_SCREENS.includes(screen) && !others.some((entry) => STAFF_SCREENS.includes(entry.seat.screen))) room = refill(room, now);
      if (wib(room.shift.openedAt).key !== today) room = { ...room, shift: { ...room.shift, openedAt: atWib(today, 0, hoursFor(wib(now).weekday).open) } };
    }
    this.commit(room, now);
    if (now - this.usedAt > 30 * 60_000 || wib(this.usedAt).key !== today) {
      this.usedAt = now;
      void this.ctx.storage.put("usedAt", now);
    }
    socket.serializeAttachment(seat);
    this.send(socket, { t: "snap", v: PROTOCOL, now, p: snapshot(room, viewer(seat)), peers: this.peers(now) });
    this.tellPeers(now);
    this.plan(now);
  }

  private run(socket: WebSocket, seat: Seat, id: string, action: Action, now: number): void {
    this.advance(now);
    const out = actOnce(this.room ?? emptyRoom(now), `${seat.device.slice(0, 8)}:${id}`, action, viewer(seat), now);
    if (out.ok) this.commit(out.room, now, out.whole);
    this.send(socket, { t: "ack", i: id, ok: out.ok, ...(out.error ? { error: out.error } : {}), ...(out.order ? { order: out.order } : {}), ...(out.payment ? { payment: out.payment } : {}), ...(out.amount ? { amount: out.amount } : {}), ...(out.items ? { items: out.items } : {}) });
    if (out.ok) this.plan(now);
  }

  /** Dapur otomatis, QR kedaluwarsa, dan pesanan contoh yang waktunya sudah tiba. */
  private advance(now: number): void {
    if (this.room) this.commit(tick(this.room, now, this.pace(now)), now);
  }

  /** Menyimpan keadaan baru, lalu mengirim ke tiap perangkat hanya bagian yang berubah untuknya. */
  private commit(next: Room, now: number, whole = false): void {
    const before = this.room;
    if (next === before) return;
    this.room = next;
    void this.ctx.storage.put("room", next);
    if (!before) return;
    const peers = whole ? this.peers(now) : null;
    for (const { socket, seat } of this.seats()) {
      if (peers) {
        this.send(socket, { t: "snap", v: PROTOCOL, now, p: snapshot(next, viewer(seat)), peers, reset: true });
        continue;
      }
      const patch = diff(before, next, viewer(seat));
      if (patch) this.send(socket, { t: "patch", now, p: patch });
    }
  }

  private seats(): { socket: WebSocket; seat: Seat }[] {
    return this.ctx.getWebSockets().flatMap((socket) => {
      const seat = seatOf(socket);
      return seat && socket.readyState === WebSocket.OPEN ? [{ socket, seat }] : [];
    });
  }

  private pace(now: number): Pace {
    let hands = false;
    let awake = false;
    for (const { seat } of this.seats()) {
      if (HAND_SCREENS.includes(seat.screen) && (seat.on || now - seat.offAt < HANDS_LINGER_MS)) hands = true;
      if (STAFF_SCREENS.includes(seat.screen) && seat.on) awake = true;
    }
    return { hands, awake };
  }

  private peers(now: number): Peers {
    const screens: Screen[] = [];
    const guests: Guest[] = [];
    for (const { seat } of this.seats()) {
      if (STAFF_SCREENS.includes(seat.screen)) screens.push(seat.screen);
      else guests.push({ table: seat.table, screen: seat.screen, frame: seat.frame });
    }
    return { screens, guests: guests.slice(0, 40), hands: this.pace(now).hands === true };
  }

  private lastPeers = "";

  private tellPeers(now: number, onlyIfChanged = false): void {
    const peers = this.peers(now);
    const text = JSON.stringify({ t: "peers", ...peers } satisfies FromServer);
    if (onlyIfChanged && text === this.lastPeers) return;
    this.lastPeers = text;
    // Pembeli cukup tahu apakah dapur sedang dipegang orang, bukan siapa saja yang terhubung.
    const brief = JSON.stringify({ t: "peers", screens: [], guests: [], hands: peers.hands } satisfies FromServer);
    for (const { socket, seat } of this.seats()) this.sendText(socket, STAFF_SCREENS.includes(seat.screen) ? text : brief);
  }

  private left(socket: WebSocket): void {
    const now = Date.now();
    socket.serializeAttachment(null);
    this.usedAt = now;
    void this.ctx.storage.put("usedAt", now);
    this.advance(now);
    this.tellPeers(now);
    this.plan(now);
  }

  /** Memasang satu alarm untuk kejadian berikutnya, supaya objek ini bisa tidur di antaranya. */
  private plan(now: number): void {
    if (!this.room) return;
    const seats = this.seats();
    let due = (this.usedAt || now) + KEEP_MS;
    if (seats.length) {
      due = now + KEEP_MS;
      const next = nextDue(this.room, this.pace(now));
      if (next) due = Math.min(due, next);
      // Layar yang baru saja ditinggal: setelah semenit dapur boleh jalan sendiri lagi.
      for (const { seat } of seats) if (HAND_SCREENS.includes(seat.screen) && !seat.on && now - seat.offAt < HANDS_LINGER_MS) due = Math.min(due, seat.offAt + HANDS_LINGER_MS + 50);
    }
    due = Math.max(due, now + 200);
    if (this.alarmAt && Math.abs(this.alarmAt - due) < 150) return;
    this.alarmAt = due;
    void this.ctx.storage.setAlarm(due);
  }

  private take(socket: WebSocket): boolean {
    const now = Date.now();
    const bucket = this.buckets.get(socket) ?? { left: BURST, at: now };
    bucket.left = Math.min(BURST, bucket.left + ((now - bucket.at) / 1000) * REFILL_PER_SECOND);
    bucket.at = now;
    this.buckets.set(socket, bucket);
    if (bucket.left < 1) return false;
    bucket.left -= 1;
    return true;
  }

  private send(socket: WebSocket, message: FromServer): void {
    this.sendText(socket, JSON.stringify(message));
  }

  private sendText(socket: WebSocket, text: string): void {
    try {
      socket.send(text);
    } catch {
      // Sambungannya baru saja putus, nanti dibersihkan oleh webSocketClose.
    }
  }
}

function seatOf(socket: WebSocket): Seat | null {
  return (socket.deserializeAttachment() as Seat | null) ?? null;
}

function viewer(seat: Seat): Viewer {
  return { staff: STAFF_SCREENS.includes(seat.screen), device: seat.device, watch: seat.watch };
}

function messageId(raw: string): string {
  return /"i":"([\w:-]{1,60})"/.exec(raw)?.[1] ?? "";
}
