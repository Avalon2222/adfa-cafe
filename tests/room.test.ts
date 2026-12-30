import assert from "node:assert/strict";
import { test } from "node:test";
import { itemById } from "../src/content/menu.ts";
import { act, actOnce, awaiting, cleanCode, cleanText, diff, due, emptyRoom, inKitchen, makingSeconds, merge, moveOrder, nextDue, openRoom, PAY_MS, placeOrder, randomCode, refill, simulateOrder, snapshot, splitParts, tableState, tick, voidOrder } from "../src/lib/room.ts";
import type { Action, Order, Room, Viewer, Who } from "../src/lib/room.ts";
import { emptyShown } from "../src/lib/store.ts";
import { dayOrdersUntil } from "../src/lib/seed.ts";
import { salesOn } from "../src/lib/stats.ts";
import { atWib, wib } from "../src/lib/time.ts";

const NOW = atWib("2026-12-28", 10, 30);
const guest: Who = { staff: false, device: "hp-pembeli-1" };
const friend: Who = { staff: false, device: "hp-teman-22" };
const staff: Who = { staff: true, device: "laptop-kasir" };
const quiet = (): Room => ({ ...emptyRoom(NOW), simulate: false });
const latte = { itemId: "latte", qty: 1 };

function must(room: Room, action: Action, who: Who, now: number): Room {
  const out = act(room, action, who, now);
  assert.equal(out.ok, true, `${action.k}: ${out.error}`);
  return out.room;
}
const order = (room: Room, id: string): Order => room.orders.find((entry) => entry.id === id)!;
const put = (room: Room, extra: Partial<Extract<Action, { k: "order" }>> = {}, who = guest, now = NOW) => must(room, { k: "order", id: "pesan-1", lines: [latte], mode: "dinein", table: "T3", name: "Avalon", pay: "qris", payment: "ABC234", ...extra }, who, now);

test("bayar QR: dapur baru menerima pesanan setelah uangnya masuk", () => {
  let room = put(quiet());
  const placed = order(room, "pesan-1");
  assert.equal(placed.no, dayOrdersUntil("2026-12-28", NOW).length + 1);
  assert.deepEqual([placed.paid, placed.sentAt, awaiting(placed), inKitchen(placed)], [false, 0, true, false]);
  assert.equal(room.payments[0]!.amount, 38000);
  assert.equal(room.payments[0]!.expiresAt, NOW + PAY_MS);
  // Dapur tidak bisa memajukan pesanan yang belum dibayar.
  assert.equal(act(room, { k: "status", order: "pesan-1", to: "making" }, staff, NOW).error, "closed");

  room = must(room, { k: "look", payment: "ABC234" }, friend, NOW + 4000);
  assert.equal(room.feed[0]!.kind, "scan");
  room = must(room, { k: "pay", payment: "ABC234", name: "Avalon" }, friend, NOW + 9000);
  const paid = order(room, "pesan-1");
  assert.deepEqual([paid.paid, paid.pay, paid.got, paid.paidAt, paid.sentAt, paid.status], [true, "qris", 38000, NOW + 9000, NOW + 9000, "new"]);
  assert.equal(room.payments[0]!.status, "paid");
  assert.deepEqual([room.feed[0]!.kind, room.feed[0]!.amount, room.feed[0]!.table], ["paid", 38000, "T3"]);
  // Dipindai lagi setelah lunas: ditolak, uangnya tidak dihitung dua kali.
  assert.equal(act(room, { k: "pay", payment: "ABC234" }, guest, NOW + 9500).error, "closed");
});

test("patungan: tiap orang membayar bagiannya, pesanan jalan setelah semua lunas", () => {
  assert.deepEqual(splitParts(64000, 3), [21334, 21333, 21333]);
  assert.deepEqual(splitParts(2, 5), [1, 1]);
  assert.equal(splitParts(100, 99).length, 8);
  let room = put(quiet(), { lines: [{ itemId: "kopi-susu-aren", qty: 2 }], parts: 3 });
  room = must(room, { k: "pay", payment: "ABC234", name: "Raka" }, guest, NOW + 1000);
  assert.deepEqual([order(room, "pesan-1").paid, order(room, "pesan-1").got, due(order(room, "pesan-1"))], [false, 21334, 42666]);
  assert.deepEqual([room.feed[0]!.kind, room.feed[0]!.count], ["part", 2]);
  room = must(room, { k: "pay", payment: "ABC234" }, friend, NOW + 2000);
  // QR baru untuk sisanya: dibagi ulang dari uang yang belum masuk.
  room = must(room, { k: "qr", order: "pesan-1", payment: "XYZ789" }, guest, NOW + 3000);
  assert.deepEqual([room.payments[0]!.amount, room.payments[1]!.status], [21333, "cancelled"]);
  room = must(room, { k: "pay", payment: "XYZ789" }, friend, NOW + 4000);
  assert.deepEqual([order(room, "pesan-1").paid, order(room, "pesan-1").got], [true, 64000]);
});

test("QR kedaluwarsa: ditolak, bisa dibuat ulang, dan pesanan yang ditinggal dibatalkan", () => {
  let room = put(quiet());
  room = tick(room, NOW + PAY_MS);
  assert.equal(room.payments[0]!.status, "expired");
  assert.equal(act(room, { k: "pay", payment: "ABC234" }, guest, NOW + PAY_MS + 1).error, "closed");
  const again = must(room, { k: "qr", order: "pesan-1", payment: "NEW234", parts: 2 }, guest, NOW + PAY_MS + 5);
  assert.deepEqual([again.payments[0]!.status, again.payments[0]!.parts.length], ["open", 2]);
  room = tick(room, NOW + 31 * 60_000);
  assert.equal(order(room, "pesan-1").status, "void");
  assert.equal(act(room, { k: "qr", order: "pesan-1", payment: "LATE23" }, guest, NOW + 32 * 60_000).error, "closed");
});

test("bayar di kasir: langsung ke dapur, dibayar belakangan lewat tunai atau QR", () => {
  let room = put(quiet(), { pay: "nanti" });
  assert.equal(inKitchen(order(room, "pesan-1")), true);
  assert.equal(room.payments.length, 0);
  room = must(room, { k: "status", order: "pesan-1", to: "ready" }, staff, NOW + 1000);
  assert.equal(act(room, { k: "status", order: "pesan-1", to: "done" }, staff, NOW + 2000).error, "closed", "belum dibayar tidak bisa ditutup");
  const cash = must(room, { k: "cash", order: "pesan-1", pay: "tunai", cash: 50000 }, staff, NOW + 3000);
  assert.deepEqual([order(cash, "pesan-1").paid, order(cash, "pesan-1").pay, order(cash, "pesan-1").cash], [true, "tunai", 50000]);
  let later = must(room, { k: "qr", order: "pesan-1", payment: "QRQR23" }, guest, NOW + 3000);
  later = must(later, { k: "pay", payment: "QRQR23" }, guest, NOW + 4000);
  assert.deepEqual([order(later, "pesan-1").paid, order(later, "pesan-1").status, order(later, "pesan-1").sentAt], [true, "ready", NOW], "sedang siap tetap siap");
  // Pembeli berubah pikiran dan membayar tunai: QR yang masih terbuka ikut ditutup.
  const waiting = put(quiet());
  const changed = must(waiting, { k: "cash", order: "pesan-1", pay: "tunai" }, staff, NOW + 5000);
  assert.deepEqual([changed.payments[0]!.status, order(changed, "pesan-1").sentAt], ["cancelled", NOW + 5000]);
});

test("harga dihitung ulang di server, bukan dipercaya dari HP", () => {
  const room = put(quiet(), { lines: [{ itemId: "es-latte", qty: 2, opts: { ukuran: ["besar"], ngawur: ["x"] }, note: "  es\u0000 sedikit  " }, { itemId: "tidak-ada", qty: 3 }, { itemId: "latte", qty: -4 }] });
  const placed = order(room, "pesan-1");
  assert.equal(placed.lines.length, 1);
  assert.equal(placed.total, 92000);
  assert.equal(placed.lines[0]!.note, "es sedikit");
  assert.equal(act(quiet(), { k: "order", id: "kosong", lines: [], mode: "pickup", pay: "qris" }, guest, NOW).error, "empty");
  assert.equal(act(quiet(), { k: "order", id: "meja-salah", lines: [latte], mode: "dinein", table: "Z9", pay: "qris" }, guest, NOW).error, "table");
  assert.equal(cleanText("a\u202eb\n c", 10), "a b c");
});

test("izin: HP pembeli tidak bisa memakai tombol kasir atau menyentuh pesanan orang lain", () => {
  const room = put(quiet());
  for (const action of [{ k: "status", order: "pesan-1", to: "ready" }, { k: "cash", order: "pesan-1", pay: "tunai" }, { k: "soldout", item: "latte", on: true }, { k: "reset" }, { k: "auto", on: true }, { k: "sample" }] as Action[]) assert.equal(act(room, action, guest, NOW).error, "forbidden", action.k);
  assert.equal(act(room, { k: "void", order: "pesan-1" }, friend, NOW).error, "gone");
  assert.equal(act(room, { k: "qr", order: "pesan-1", payment: "NYOLONG" }, friend, NOW).error, "gone");
  assert.equal(order(must(room, { k: "void", order: "pesan-1" }, guest, NOW), "pesan-1").status, "void");
  const paid = must(room, { k: "pay", payment: "ABC234" }, guest, NOW);
  assert.equal(act(paid, { k: "void", order: "pesan-1" }, guest, NOW).error, "closed", "yang sudah lunas hanya bisa dibatalkan kasir");
  const refunded = must(paid, { k: "void", order: "pesan-1" }, staff, NOW + 10);
  assert.deepEqual([refunded.feed[0]!.kind, refunded.feed[0]!.amount], ["void", 38000]);
  assert.equal(act(room, { k: "asal" } as unknown as Action, staff, NOW).error, "bad");
  assert.equal(act(room, null as unknown as Action, staff, NOW).error, "bad");
});

test("menu habis: pesanan ditolak dengan menyebut menunya", () => {
  const room = must(quiet(), { k: "soldout", item: "latte", on: true }, staff, NOW);
  const out = act(room, { k: "order", id: "habis-1", lines: [latte, { itemId: "mocha", qty: 1 }], mode: "pickup", pay: "nanti" }, guest, NOW);
  assert.deepEqual([out.error, out.items], ["soldout", ["latte"]]);
  assert.equal(must(room, { k: "soldout", item: "latte", on: false }, staff, NOW).soldOut.length, 0);
});

test("kiriman ulang tidak menggandakan pesanan maupun pembayaran", () => {
  const send = (room: Room, key: string, action: Action, now = NOW) => actOnce(room, key, action, guest, now);
  const make: Action = { k: "order", id: "pesan-1", lines: [latte], mode: "dinein", table: "T1", pay: "qris", payment: "ABC234", parts: 2 };
  let room = send(quiet(), "a1", make).room;
  assert.equal(send(room, "a1", make).room, room);
  assert.equal(send(room, "a2", make).room.orders.length, 1, "id pesanan yang sama tetap satu");
  room = send(room, "b1", { k: "pay", payment: "ABC234" }).room;
  room = send(room, "b1", { k: "pay", payment: "ABC234" }).room;
  assert.equal(room.payments[0]!.paid.length, 1);
});

test("dapur: maju sendiri kalau tidak ada yang memegang, menunggu tombol kalau ada", () => {
  let room = must(put(quiet()), { k: "pay", payment: "ABC234" }, guest, NOW);
  const cook = makingSeconds(order(room, "pesan-1")) * 1000;
  assert.equal(nextDue(room, {}), NOW + 9000);
  assert.equal(tick(room, NOW + 8000), room, "tanpa perubahan, objeknya sama");
  assert.equal(order(tick(room, NOW + 600_000, { hands: true }), "pesan-1").status, "new");
  assert.equal(order(tick({ ...room, autoKitchen: true }, NOW + 9000, { hands: true }), "pesan-1").status, "making");
  room = tick(room, NOW + 9000);
  assert.equal(order(room, "pesan-1").status, "making");
  // Server yang lama tidur menyusul semua tahap sekaligus, dengan jam yang seharusnya.
  room = tick(room, NOW + 3_600_000);
  const done = order(room, "pesan-1");
  assert.deepEqual([done.status, done.makingAt, done.readyAt, done.doneAt], ["done", NOW + 9000, NOW + 9000 + cook, NOW + 9000 + cook + 70_000]);
});

test("dapur: centang per menu, mundur satu tahap mengulang penghitung waktunya", () => {
  let room = put(quiet(), { pay: "nanti", lines: [latte, { itemId: "croissant", qty: 1 }] });
  const [first] = order(room, "pesan-1").lines;
  room = must(room, { k: "status", order: "pesan-1", to: "making" }, staff, NOW + 1000);
  room = must(room, { k: "line", order: "pesan-1", key: first!.key, on: true }, staff, NOW + 2000);
  assert.deepEqual(order(room, "pesan-1").checked, [first!.key]);
  assert.equal(act(room, { k: "line", order: "pesan-1", key: "asal", on: true }, staff, NOW).error, "closed");
  room = moveOrder(room, "pesan-1", "ready", NOW + 3000);
  assert.equal(order(room, "pesan-1").checked.length, 2);
  room = moveOrder(room, "pesan-1", "making", NOW + 9000);
  assert.deepEqual([order(room, "pesan-1").makingAt, order(room, "pesan-1").readyAt], [NOW + 9000, 0]);
});

test("panggilan pelayan: satu per meja sampai dijawab, lalu terlihat di denah", () => {
  let room = must(quiet(), { k: "call", id: "call-1", table: "T3", kind: "bon" }, guest, NOW);
  assert.equal(must(room, { k: "call", id: "call-2", table: "T3", kind: "bon" }, guest, NOW + 1), room);
  assert.equal(tableState(room, "T3", NOW).state, "call");
  room = must(room, { k: "answer", call: "call-1" }, staff, NOW + 5000);
  assert.equal(tableState(room, "T3", NOW).state, "free");
  assert.equal(tableState(room, "T3", NOW, ["T3"]).state, "browsing");
  let busy = put(room);
  assert.equal(tableState(busy, "T3", NOW).state, "waiting");
  busy = must(busy, { k: "pay", payment: "ABC234" }, guest, NOW);
  assert.equal(tableState(busy, "T3", NOW).state, "cooking");
  busy = moveOrder(busy, "pesan-1", "ready", NOW);
  assert.equal(tableState(busy, "T3", NOW).state, "ready");
  busy = moveOrder(busy, "pesan-1", "done", NOW);
  assert.equal(tableState(busy, "T3", NOW + 60_000).state, "eating");
  assert.equal(tableState(busy, "T3", NOW + 3_600_000).state, "free");
});

test("rating: hanya untuk pesanan sendiri yang sudah selesai", () => {
  let room = put(quiet(), { pay: "nanti" });
  assert.equal(act(room, { k: "rate", order: "pesan-1", stars: 5 }, guest, NOW).error, "closed");
  room = must(room, { k: "cash", order: "pesan-1", pay: "debit" }, staff, NOW);
  room = moveOrder(room, "pesan-1", "done", NOW + 1000);
  assert.equal(act(room, { k: "rate", order: "pesan-1", stars: 5 }, friend, NOW).error, "gone");
  room = must(room, { k: "rate", order: "pesan-1", stars: 4.6, words: ["enak", "ngasal"] }, guest, NOW + 2000);
  assert.deepEqual(order(room, "pesan-1").rating, { stars: 5, words: ["enak"], at: NOW + 2000 });
});

test("kiriman per perangkat: pembeli hanya melihat miliknya, staf melihat semua, tanpa tanda perangkat orang", () => {
  const eye = (who: Who, watch = ""): Viewer => ({ ...who, watch });
  const before = simulateOrder(quiet(), NOW - 5000);
  const after = put(before);
  assert.equal(diff(before, before, eye(guest)), null);
  assert.deepEqual(diff(before, after, eye(guest))!.orders!.map((entry) => entry.id), ["pesan-1"]);
  assert.equal(diff(before, after, eye(guest))!.payments!.length, 1);
  assert.equal(diff(before, after, eye(friend)), null);
  const kasir = diff(before, after, eye(staff))!;
  assert.deepEqual([kasir.orders!.length, kasir.orders![0]!.by, kasir.feed!.length], [1, "", 1]);
  assert.equal(snapshot(after, eye(friend)).orders!.length, 0);
  assert.equal(snapshot(after, eye(friend)).open, 1);
  // Teman yang memindai kode bayarnya ikut melihat pesanan itu.
  assert.equal(snapshot(after, eye(friend, "ABC234")).orders!.length, 1);
  assert.equal(snapshot(after, eye(guest)).orders![0]!.by, guest.device);

  // Potret awal ditambah semua kiriman perubahan sama dengan potret terakhir.
  let room = before;
  let shown = merge(emptyShown(), snapshot(room, eye(staff)), true);
  const steps: Action[] = [{ k: "sample" }, { k: "soldout", item: "mocha", on: true }, { k: "call", id: "call-1", table: "T3", kind: "pelayan" }, { k: "auto", on: true }];
  for (const [index, action] of steps.entries()) {
    const next = must(room, action, staff, NOW + index * 1000);
    shown = merge(shown, diff(room, next, eye(staff))!);
    room = next;
  }
  const whole = merge(emptyShown(), snapshot(room, eye(staff)), true);
  assert.deepEqual(shown, whole);
});

test("sesi baru sudah berisi pesanan di tiap tahap, dan reset mengulangnya", () => {
  const room = openRoom(NOW);
  const statuses = new Set(room.orders.map((entry) => entry.status));
  for (const status of ["new", "making", "ready", "done"]) assert.ok(statuses.has(status as Order["status"]), status);
  assert.ok(room.orders.every((entry) => entry.sim && entry.table !== "T3"));
  assert.equal(new Set(room.orders.map((entry) => entry.no)).size, room.orders.length);
  assert.equal(openRoom(NOW, false).orders.length, 0);
  const used = put({ ...room, autoKitchen: true });
  const out = act(used, { k: "reset" }, staff, NOW + 60_000);
  assert.equal(out.whole, true);
  assert.ok(out.room.orders.every((entry) => entry.sim));
  assert.ok(out.room.autoKitchen);
  assert.ok(Math.min(...out.room.feed.map((entry) => entry.id)) > used.seq, "nomor kabar terus naik");
  assert.equal(refill(room, NOW), room, "masih ada antrean, tidak ditambah");
  assert.ok(refill(tick(room, NOW + 3_600_000), NOW + 3_600_000).orders.length > room.orders.length);
});

test("pesanan contoh: hanya saat layar staf dilihat, berbeda-beda, dan berhenti saat antrean penuh", () => {
  let room: Room = { ...emptyRoom(NOW), lastSim: NOW };
  assert.equal(tick(room, NOW + 46_000).orders.length, 0);
  room = tick(room, NOW + 46_000, { awake: true });
  assert.equal(room.orders.length, 1);
  assert.equal(room.orders[0]!.paid, true);
  const first = simulateOrder(room, NOW + 50_000);
  const second = simulateOrder(first, NOW + 50_000);
  assert.notDeepEqual(second.orders[0]!.lines.map((line) => line.itemId + line.qty), first.orders[0]!.lines.map((line) => line.itemId + line.qty));
  for (let i = 0; i < 20; i++) room = tick(room, NOW + 50_000 + i, { awake: true });
  assert.equal(room.orders.length, 1, "jaraknya tetap dijaga");
  assert.equal(tick({ ...room, simulate: false }, NOW + 500_000, { awake: true }).orders.length, 1);
});

test("nomor pesanan tidak kembar walau pesanan lama sudah dibuang", () => {
  let room = put(quiet(), {}, guest, NOW);
  const numbers = new Set([order(room, "pesan-1").no]);
  for (let i = 1; i <= 230; i++) {
    const made = placeOrder(room, { channel: "web", lines: [{ itemId: "espresso", qty: 1 }], mode: "dinein", table: "T2", pay: "qris", sim: true }, NOW + i * 1000);
    room = made.room;
    assert.ok(!numbers.has(made.order!.no), `nomor kembar: ${made.order!.no}`);
    numbers.add(made.order!.no);
  }
  assert.equal(room.orders.length, 160);
  assert.ok(room.orders.some((entry) => entry.id === "pesan-1"), "pesanan pengunjung tidak ikut terbuang");
  assert.ok(room.feed.length <= 60);
});

test("pesanan yang tertinggal berjam-jam ditutup sendiri", () => {
  const evening = atWib("2026-12-28", 21, 30);
  let room: Room = quiet();
  room = put(room, { id: "lunas-1", payment: "AAA234" }, guest, evening);
  room = must(room, { k: "pay", payment: "AAA234" }, guest, evening);
  room = put(room, { id: "utang-1", pay: "nanti" }, guest, evening);
  room = must(room, { k: "order", id: "besok-1", lines: [latte], mode: "pickup", pickupAt: "07:15", pickupNext: true, pay: "nanti" }, guest, evening);
  room = tick(room, atWib("2026-12-29", 7, 0), { hands: true });
  assert.equal(order(room, "lunas-1").status, "done");
  assert.equal(order(room, "utang-1").status, "void");
  assert.equal(order(room, "besok-1").status, "new", "pesanan untuk pagi ini masih menunggu diambil");
});

test("kode sesi: tanpa huruf yang mudah tertukar", () => {
  for (let i = 0; i < 50; i++) assert.equal(cleanCode(randomCode(6)).length, 6);
  assert.equal(cleanCode(" k7m2qx "), "K7M2QX");
  for (const bad of ["", "AB", "O0O0O0", "ABC-12", "ABCDEFGHJKMN", null]) assert.equal(cleanCode(bad), "");
  assert.ok(itemById("latte"));
  assert.equal(voidOrder(quiet(), "tidak-ada", NOW).orders.length, 0);
});

test("meja tamu sungguhan bersih dari pesanan contoh, sebelum dan sesudah tamunya duduk", () => {
  let room = openRoom(NOW);
  for (let i = 1; i <= 6; i++) room = simulateOrder(room, NOW + i * 1000);
  const taken = room.orders.find((order) => order.mode === "dinein" && inKitchen(order))!.table;
  const at = (all: Room) => all.orders.filter((order) => order.sim && order.mode === "dinein" && order.table === taken);
  assert.ok(at(room).length > 0);
  const count = room.orders.length;
  room = act(room, { k: "seat", table: taken }, guest, NOW + 10_000).room;
  assert.equal(at(room).length, 0, "pesanan contoh pindah meja");
  assert.equal(room.orders.length, count, "tidak ada yang hilang");
  assert.equal(tableState(room, taken, NOW + 10_000, [taken]).state, "browsing");
  for (let i = 1; i <= 60; i++) room = simulateOrder(room, NOW + 10_000 + i * 1000);
  assert.equal(at(room).length, 0, "pesanan contoh berikutnya tidak memakai meja itu");
});

test("riwayat contoh berhenti saat sesi dibuka, jadi omzet hanya naik dari pesanan yang kelihatan", () => {
  const room = openRoom(NOW);
  const day = wib(NOW).key;
  const later = NOW + 50 * 60_000;
  assert.ok(dayOrdersUntil(day, later).length > dayOrdersUntil(day, NOW).length);
  assert.equal(salesOn(room, day, later).length, salesOn(room, day, NOW).length);
  const next = simulateOrder(room, later);
  assert.equal(next.orders[0]!.no, room.orders[0]!.no + 1, "nomornya tidak melompat");
  assert.equal(salesOn(next, day, later).length, salesOn(room, day, NOW).length + 1);
  // Dibuka lagi setelah lama ditinggal: riwayatnya menyusul.
  assert.equal(refill(room, later).shift.pastAt, later);
  assert.equal(refill(room, NOW + 60_000).shift.pastAt, NOW);
});
