import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { SLOTS, TABLES } from "../src/content/floor.ts";
import { BEANS, CATEGORIES, GROUPS, INGREDIENTS, MENU, itemById } from "../src/content/menu.ts";
import { site } from "../src/content/site.ts";
import { cashSuggestions, defaultOpts, describeOpts, makeLine, totals, unitPrice } from "../src/lib/pricing.ts";
import { qrMatrix, qrPath } from "../src/lib/qr.ts";
import { dayOrders, dayOrdersUntil, seedReservations } from "../src/lib/seed.ts";
import { lastDays, MDR, qrisReport, ratingReport, salesOn, stockToday, summarize, toCsv, topItems } from "../src/lib/stats.ts";
import { addReservation, addToCart, busyTables, cancelReservation, emptyState, joinMember, leaveMember, myOrders, personalOf, replaceCartLine, revive, runningOrders, setCartQty, setMeta, settleOwn, tableFree, updateMember, usedPromo, waitMinutes } from "../src/lib/store.ts";
import type { State } from "../src/lib/store.ts";
import { act, emptyRoom, merge, snapshot, voidOrder } from "../src/lib/room.ts";
import type { Action, Room } from "../src/lib/room.ts";
import { expandLink, joinSession, newDevice, payLink, pickupLink, reviveSession, screenLink, tableLink, VISIT_MS } from "../src/lib/session.ts";
import { alertFor, describeFeed, terbilang } from "../src/lib/news.ts";
import { addDays, atWib, clock, hoursFor, openState, pickupSlots, wib } from "../src/lib/time.ts";
import { localize, ribuan, ringkas, rupiah, switchLang } from "../src/lib/i18n.ts";

const NOW = atWib("2026-12-28", 10, 30); // Senin pagi
const HP = "hp-pembeli-1";
const quiet = (): Room => ({ ...emptyRoom(NOW), simulate: false });

/** Menjalankan aksi dari HP pembeli di sesi, lalu memasang hasilnya ke data HP itu seperti kiriman server. */
function through(state: State, room: Room, actions: Action[], now = NOW, staff = false): { state: State; room: Room } {
  for (const action of actions) {
    const out = act(room, action, { staff, device: staff ? "laptop-kasir" : HP }, now);
    assert.equal(out.ok, true, `${action.k}: ${out.error}`);
    room = out.room;
  }
  return { room, state: settleOwn(merge(state, snapshot(room, { staff: false, device: HP, watch: "" }), true), HP, now) };
}
const buy = (id: string, itemId: string, qty: number, extra: Partial<Extract<Action, { k: "order" }>> = {}): Action => ({ k: "order", id, lines: [{ itemId, qty }], mode: "dinein", table: "T1", pay: "qris", payment: id.replace(/[^2-9A-Z]/g, "").padEnd(6, "X"), ...extra });

test("menu: tiap item lengkap dua bahasa, punya foto, kelompok pilihan, dan resep yang dikenal", () => {
  assert.ok(MENU.length >= 30);
  const ids = new Set<string>();
  for (const item of MENU) {
    assert.ok(!ids.has(item.id), `id ganda: ${item.id}`);
    ids.add(item.id);
    assert.ok(item.name.id && item.name.en && item.desc.id.length > 20 && item.desc.en.length > 20, item.id);
    assert.ok(item.price >= 15000 && item.price % 1000 === 0, item.id);
    assert.ok(CATEGORIES.some((category) => category.id === item.cat));
    for (const group of item.groups) assert.ok(GROUPS[group], `${item.id}: ${group}`);
    for (const ingredient of Object.keys(item.recipe)) assert.ok(INGREDIENTS.some((entry) => entry.id === ingredient), `${item.id}: ${ingredient}`);
    assert.ok(existsSync(new URL(`../public/menu/${item.id}.webp`, import.meta.url)), `foto ${item.id}`);
    assert.ok(existsSync(new URL(`../public/menu/${item.id}-l.webp`, import.meta.url)), `foto besar ${item.id}`);
  }
  assert.equal(BEANS.length, 4);
});

test("situs: penanda proyek konsep dan nomor contoh tetap ada", () => {
  assert.equal(site.official, false);
  assert.match(site.phone, /0000/);
  assert.equal(site.whatsapp, "https://wa.me/?text=");
  assert.equal(TABLES.reduce((sum, table) => sum + table.seats, 0), site.seats);
});

test("harga: pilihan menambah harga, pilihan asing dibuang", () => {
  const latte = itemById("es-latte")!;
  assert.equal(unitPrice(latte, defaultOpts(latte)), 40000);
  const line = makeLine("es-latte", 2, { ukuran: ["besar"], susu: ["oat"], "tambahan-kopi": ["shot", "shot", "ngawur"], asing: ["x"] })!;
  assert.equal(line.unit, 40000 + 6000 + 8000 + 8000);
  assert.deepEqual(describeOpts(line, "id"), ["Besar", "Oat milk", "Extra shot"]);
  assert.equal(makeLine("tidak-ada", 1), null);
  assert.equal(makeLine("espresso", 99)!.qty, 20);
});

test("total: promo, hadiah member, pajak termasuk, dan stempel", () => {
  const lines = [makeLine("kopi-susu-aren", 2)!, makeLine("croissant", 1)!];
  const plain = totals(lines);
  assert.equal(plain.subtotal, 92000);
  assert.equal(plain.total, 92000);
  assert.equal(plain.tax, Math.round(92000 - 92000 / 1.1));
  assert.equal(plain.stamps, 2);
  const promo = totals(lines, { promo: "kenalan" });
  assert.equal(promo.promoDiscount, 9000);
  assert.equal(totals(lines, { promo: "RAMEAN" }).promoError, "min");
  assert.equal(totals(lines, { promo: "ASAL" }).promoError, "unknown");
  const reward = totals(lines, { redeem: true });
  assert.equal(reward.rewardDiscount, 32000);
  assert.equal(reward.stamps, 1);
  assert.equal(totals([makeLine("croissant", 1)!], { redeem: true }).rewardDiscount, 0);
  assert.equal(totals(lines, { manualPercent: 10 }).manualDiscount, 9000);
  assert.deepEqual(cashSuggestions(92000), [92000, 95000, 100000]);
});

test("QR: ukuran sesuai versi dan pola pencari ada di tiga sudut", () => {
  const grid = qrMatrix("https://cafe.adfastones.com/menu?meja=T3");
  assert.equal(grid.length, 29);
  for (const [r, c] of [[0, 0], [0, 22], [22, 0]] as const) {
    assert.ok(grid[r]![c] && grid[r + 6]![c + 6] && grid[r + 3]![c + 3] && !grid[r + 1]![c + 1]);
  }
  assert.ok(qrPath("ADFA-1A2B").d.startsWith("M"));
  assert.throws(() => qrMatrix("x".repeat(200)));
});

test("waktu: jam Jakarta, jam buka, dan pergantian tanggal", () => {
  const monday = wib(NOW);
  assert.deepEqual([monday.key, monday.hour, monday.minute, monday.weekday], ["2026-12-28", 10, 30, 1]);
  assert.equal(clock(NOW), "10.30");
  assert.equal(clock(NOW, "en"), "10:30");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.deepEqual(hoursFor(6), { open: 480, close: 1380 });
  assert.equal(openState(NOW).open, true);
  assert.equal(openState(atWib("2026-12-28", 6, 0)).open, false);
  assert.equal(openState(atWib("2026-12-28", 22, 30)).opensToday, false);
  assert.equal(openState(atWib("2026-12-28", 21, 30)).closingSoon, true);
});

test("bahasa: alamat dan format angka", () => {
  assert.equal(localize("en", "/menu"), "/en/menu");
  assert.equal(localize("id", "/menu"), "/menu");
  assert.equal(localize("en", "/"), "/en");
  assert.equal(localize("en", "/#ruang"), "/en#ruang");
  assert.equal(switchLang("/en/kasir", "id"), "/kasir");
  assert.equal(switchLang("/", "en"), "/en");
  assert.equal(rupiah(38000), "Rp 38.000");
  assert.equal(ribuan(42500), "42,5");
  assert.equal(ringkas(14250000), "14,3 jt");
  assert.equal(ringkas(86400, "en"), "86K");
});

test("riwayat contoh: sama tiap kali, urut waktu, di dalam jam buka, dan masuk akal", () => {
  const a = dayOrders("2026-12-21");
  const b = dayOrders("2026-12-21");
  assert.equal(a, b);
  assert.ok(a.length > 150 && a.length < 330, String(a.length));
  for (let i = 1; i < a.length; i++) assert.ok(a[i]!.at >= a[i - 1]!.at);
  for (const order of a) {
    const time = wib(order.at);
    assert.ok(time.hour >= 7 && time.hour < 22);
    assert.ok(order.total > 0 && order.lines.length > 0);
  }
  const revenue = a.reduce((sum, order) => sum + order.total, 0);
  assert.ok(revenue > 8_000_000 && revenue < 26_000_000, String(revenue));
  assert.ok(dayOrders("2026-12-26").length > a.length, "Sabtu lebih ramai dari Senin");
  const until = dayOrdersUntil("2026-12-21", atWib("2026-12-21", 12, 0));
  assert.ok(until.length > 40 && until.length < a.length);
  assert.ok(until.every((order) => order.at <= atWib("2026-12-21", 12, 0)));
});

test("keranjang: jumlah digabung, dikurangi sampai hilang, dan menu habis keluar sendiri", () => {
  let state: State = { ...emptyState(), ready: true };
  state = addToCart(state, "kopi-susu-aren", 1);
  state = addToCart(state, "kopi-susu-aren", 1);
  state = addToCart(state, "nasi-goreng", 1, { pedas: ["pedas"] }, "tanpa kerupuk");
  assert.deepEqual([state.cart.length, state.cart[0]!.qty], [2, 2]);
  assert.equal(setCartQty(state, state.cart[1]!.key, 0).cart.length, 1);
  assert.equal(addToCart({ ...emptyState(), soldOut: ["croissant"] }, "croissant", 1).cart.length, 0);
});

test("member: stempel baru masuk setelah lunas, 9 stempel jadi satu hadiah, hadiah bisa dipakai", () => {
  const start = joinMember({ ...emptyState(), ready: true }, { name: "Avalon", phone: "0812-0000-0000" }, NOW);
  assert.match(start.member!.id, /^ADFA-[0-9A-Z]{4}$/);
  assert.equal(start.member!.stamps, 1);
  let at = through(start, quiet(), [buy("beli-AA", "latte", 8, { member: true })]);
  assert.equal(at.state.member!.stamps, 1, "QR belum dibayar, stempel belum masuk");
  at = through(at.state, at.room, [{ k: "pay", payment: "AAXXXX" }], NOW + 1000);
  assert.deepEqual([at.state.member!.stamps, at.state.member!.rewards], [0, 1]);
  // Kiriman yang sama datang lagi: stempel tidak dihitung dua kali.
  assert.equal(settleOwn(at.state, HP, NOW + 2000), at.state);
  at = through(at.state, at.room, [buy("beli-BB", "mocha", 1, { member: true, redeem: true }), buy("beli-CC", "latte", 1, { member: true, pay: "nanti" })], NOW + 3000);
  assert.equal(at.room.orders.find((order) => order.id === "beli-BB")!.total, 0);
  assert.deepEqual([at.state.member!.rewards, at.state.member!.stamps], [0, 0]);
  at = through(at.state, at.room, [{ k: "cash", order: "beli-CC", pay: "tunai", cash: 50000 }], NOW + 4000, true);
  assert.equal(at.state.member!.stamps, 1, "bayar di kasir juga menambah stempel");
});

test("pembatalan: stempel ditarik dan minuman gratis dikembalikan, sekali saja", () => {
  const start = joinMember({ ...emptyState(), ready: true }, { name: "Rani", phone: "0812-0000-0000", birthMonth: 5 }, NOW);
  const before = start.member!;
  const paid = through(start, quiet(), [buy("beli-AA", "kopi-susu-aren", 2, { member: true }), { k: "pay", payment: "AAXXXX" }]);
  assert.equal(paid.state.member!.lifetime, before.lifetime + 2);
  const back = through(paid.state, voidOrder(paid.room, "beli-AA", NOW + 1000), [], NOW + 1000);
  assert.deepEqual([back.state.member!.stamps, back.state.member!.rewards, back.state.member!.lifetime], [before.stamps, before.rewards, before.lifetime]);
  assert.equal(settleOwn(back.state, HP, NOW + 2000), back.state);
});

test("riwayat: tersimpan di HP walau sesinya berganti, dan yang masih berjalan dikenali", () => {
  const at = through({ ...emptyState(), ready: true }, quiet(), [buy("beli-AA", "latte", 1)]);
  assert.equal(at.state.history.length, 1);
  assert.deepEqual(runningOrders(at.state, HP, true, NOW).map((order) => order.id), ["beli-AA"]);
  const moved: State = { ...at.state, orders: [] };
  assert.equal(myOrders(moved, HP).length, 1);
  assert.equal(runningOrders(moved, HP, false, NOW).length, 1, "belum tersambung, salinannya dipakai");
  assert.equal(runningOrders(moved, HP, true, NOW).length, 0, "sesinya sudah tidak mengenal pesanan itu");
  assert.equal(myOrders(at.state, "hp-orang-lain").filter((order) => order.by === "hp-orang-lain").length, 0);
});

test("promo pesanan pertama hanya sekali, dan kembali berlaku kalau pesanannya batal", () => {
  const start: State = { ...emptyState(), ready: true };
  assert.equal(usedPromo(start, "KENALAN", HP), false);
  const at = through(start, quiet(), [buy("beli-AA", "kopi-susu-aren", 3, { promo: "KENALAN" })]);
  assert.ok(at.room.orders[0]!.discount > 0);
  assert.equal(usedPromo(at.state, "kenalan", HP), true);
  assert.equal(usedPromo(at.state, "RAMEAN", HP), false);
  const again = through(at.state, at.room, [buy("beli-BB", "kopi-susu-aren", 3, { promo: "KENALAN" })], NOW + 60_000);
  assert.equal(again.room.orders.find((order) => order.id === "beli-BB")!.discount, 0);
  const gone = through(at.state, voidOrder(at.room, "beli-AA", NOW + 1000), [], NOW + 1000);
  assert.equal(usedPromo(gone.state, "KENALAN", HP), false);
});

test("member: profil bisa diubah, nama kosong ditolak, kartu bisa dihapus", () => {
  let state = joinMember({ ...emptyState(), ready: true }, { name: "Avalon", phone: "0812-0000-0000" }, NOW);
  state = updateMember(state, { name: "  ", photo: "data:image/webp;base64,AAAA", birthMonth: 12 });
  assert.equal(state.member!.name, "Avalon");
  assert.equal(state.member!.photo, "data:image/webp;base64,AAAA");
  assert.equal(state.member!.birthMonth, 12);
  assert.equal(updateMember(state, { name: " Adam " }).member!.name, "Adam");
  const gone = leaveMember(setMeta(state, { redeem: true }));
  assert.equal(gone.member, null);
  assert.equal(gone.meta.redeem, false);
  assert.equal(updateMember(gone, { name: "Siapa" }).member, null);
});

test("reservasi: meja yang bentrok ditolak, kapasitas dijaga", () => {
  const state = { ...emptyState(), ready: true };
  const date = "2026-12-30";
  const seeded = seedReservations(date);
  assert.ok(seeded.length >= 4);
  assert.deepEqual(seeded, seedReservations(date));
  const busy = busyTables(state, date);
  const taken = seeded[0]!;
  assert.equal(tableFree(busy, taken.tableId, taken.time), false);
  assert.equal(addReservation(state, { name: "Avalon", phone: "", date, time: taken.time, pax: 2, tableId: taken.tableId }, NOW).error, "taken");
  assert.equal(addReservation(state, { name: "Avalon", phone: "", date, time: "08:00", pax: 9, tableId: "M1" }, NOW).error, "seats");
  assert.equal(addReservation(state, { name: " ", phone: "", date, time: "08:00", pax: 2, tableId: "M1" }, NOW).error, "name");
  const free = TABLES.find((table) => tableFree(busy, table.id, "08:00"))!;
  const made = addReservation(state, { name: "Avalon", phone: "0812-0000-0000", date, time: "08:00", pax: 2, tableId: free.id }, NOW);
  assert.match(made.reservation!.code, /^RSV-[0-9A-Z]{3}$/);
  assert.equal(addReservation(made.state, { name: "Lain", phone: "", date, time: "08:30", pax: 2, tableId: free.id }, NOW).error, "taken");
  const cancelled = cancelReservation(made.state, made.reservation!.id);
  assert.equal(addReservation(cancelled, { name: "Lain", phone: "", date, time: "08:30", pax: 2, tableId: free.id }, NOW).error, undefined, "meja yang dibatalkan kosong lagi");
  assert.ok(SLOTS.includes("20:30") && SLOTS[0] === "08:00");
});

test("ambil sendiri: malam hari yang ditawarkan jam pertama besok", () => {
  const noon = pickupSlots(atWib("2026-12-28", 12, 2));
  assert.equal(noon.next, false);
  assert.equal(noon.times[0], "12:20");
  assert.equal(noon.times.length, 8);
  const late = pickupSlots(atWib("2026-12-28", 22, 10)); // Senin malam, besok buka 07.00
  assert.equal(late.next, true);
  assert.equal(late.times[0], "07:15");
  const friday = pickupSlots(atWib("2027-01-01", 23, 30)); // besok Sabtu, buka 08.00
  assert.deepEqual([friday.next, friday.times[0]], [true, "08:15"]);
  const early = pickupSlots(atWib("2026-12-28", 5, 0));
  assert.deepEqual([early.next, early.times[0]], [false, "07:15"]);
});

test("keranjang: satu baris bisa diubah pilihannya di tempat", () => {
  const latte = itemById("es-latte")!;
  let state = addToCart(emptyState(), "croissant", 1);
  state = addToCart(state, "es-latte", 1, defaultOpts(latte));
  state = addToCart(state, "es-latte", 2, { ...defaultOpts(latte), ukuran: ["besar"] });
  const plain = state.cart[1]!;
  const changed = replaceCartLine(state, plain.key, 3, { ...defaultOpts(latte), susu: ["oat"] }, "");
  assert.equal(changed.cart.length, 3);
  assert.deepEqual([changed.cart[1]!.qty, changed.cart[1]!.unit], [3, 48000]);
  // Dibuat sama persis dengan baris lain: jumlahnya digabung.
  const merged = replaceCartLine(state, plain.key, 1, { ...defaultOpts(latte), ukuran: ["besar"] }, "");
  assert.equal(merged.cart.length, 2);
  assert.equal(merged.cart[1]!.qty, 3);
  assert.equal(replaceCartLine(state, "tidak-ada", 1, {}, ""), state);
});

test("stok dan laporan: ringkasan cocok dengan transaksi, QR yang belum dibayar tidak dihitung", () => {
  let room = quiet();
  for (const action of [
    { k: "till", id: "kasir-1", lines: [{ itemId: "cappuccino", qty: 2 }], mode: "takeaway", pay: "tunai", cash: 100000 },
    { k: "till", id: "kasir-2", lines: [{ itemId: "latte", qty: 1 }], mode: "takeaway", pay: "qris", payment: "QRQRQR" },
  ] as Action[])
    room = act(room, action, { staff: true, device: "laptop-kasir" }, NOW).room;
  const sales = salesOn(room, "2026-12-28", NOW);
  const summary = summarize(sales);
  assert.equal(summary.orders, sales.length);
  assert.equal(summary.revenue, sales.reduce((sum, sale) => sum + sale.total, 0));
  assert.equal(summary.byChannel.web + summary.byChannel.kasir, summary.revenue);
  assert.equal(topItems(summary, 5).length, 5);
  assert.equal(sales.filter((sale) => sale.live).length, 1);
  assert.equal(salesOn(room, "2026-12-29", NOW).length, 0, "besok belum ada penjualan");
  const beans = stockToday(sales, NOW, 22 * 60).find((row) => row.id === "biji-espresso")!;
  assert.ok(beans.used > 0 && beans.left < 7000 && beans.ratio <= 1);
  assert.equal(lastDays("2026-12-28", 7)[0], "2026-12-22");
  assert.equal(toCsv(sales).split("\n").length, sales.length + 1);
});

test("laporan QRIS: gratis sampai Rp100.000 per transaksi, 0,7% di atasnya", () => {
  const sale = { id: "a", at: NOW, channel: "web" as const, mode: "dinein" as const, lines: [], member: false, live: true };
  const report = qrisReport([
    { ...sale, pay: "qris", total: MDR.free },
    { ...sale, pay: "qris", total: 200_000 },
    { ...sale, pay: "tunai", total: 500_000 },
  ]);
  assert.deepEqual(report, { count: 2, amount: 300_000, fee: 1400, net: 298_600 });
});

test("laporan penilaian: rata-rata, sebaran bintang, dan kata yang paling sering", () => {
  const { room } = through({ ...emptyState(), ready: true }, quiet(), [buy("beli-AA", "latte", 1, { pay: "nanti" })]);
  const base = room.orders[0]!;
  const orders = [{ ...base, id: "a", rating: { stars: 5, words: ["enak", "cepat"], at: NOW } }, { ...base, id: "b", rating: { stars: 4, words: ["enak"], at: NOW } }, { ...base, id: "c" }];
  const sales = salesOn({ orders }, wib(NOW).key, NOW);
  const report = ratingReport(orders, sales.filter((sale) => sale.live));
  assert.deepEqual([report.count, report.average, report.stars[4], report.stars[3], report.words[0]], [2, 4.5, 1, 1, ["enak", 2]]);
  // Riwayat contoh ikut dinilai, dan hasilnya tidak berubah setiap dibuka.
  const all = ratingReport(orders, sales);
  assert.ok(all.count > report.count && all.average > 4);
  assert.deepEqual(all, ratingReport(orders, sales));
});

test("data tersimpan: bentuk rusak diganti keadaan kosong, bentuk yang benar kembali utuh", () => {
  assert.equal(revive("bukan json").cart.length, 0);
  assert.equal(revive(null).member, null);
  const state = setMeta(addToCart({ ...emptyState(), ready: true }, "latte", 2), { mode: "dinein", table: "T3", name: "Avalon" });
  const back = revive(JSON.stringify(personalOf(state)));
  assert.deepEqual([back.cart[0]!.qty, back.meta.table, back.meta.name], [2, "T3", "Avalon"]);
});

test("perkiraan tunggu naik mengikuti antrean", () => {
  assert.ok(waitMinutes({ open: 5 }) > waitMinutes({ open: 0 }));
  assert.ok(waitMinutes({ open: 99 }) <= 40);
});

test("sesi: kode sendiri tetap, tamu ikut kode di QR, lalu kembali setelah lama tidak dipakai", () => {
  const own = reviveSession(null, NOW);
  assert.match(own.own, /^[2-9A-HJKMNP-Z]{6}$/);
  const visit = joinSession(own, "k7m2qx", true, NOW);
  assert.deepEqual([visit.code, visit.own, visit.guest], ["K7M2QX", own.own, true]);
  assert.equal(joinSession(own, "salah!", true, NOW), own);
  assert.equal(joinSession(own, own.own, true, NOW).guest, false, "QR milik sendiri tidak menyembunyikan layar staf");
  const raw = JSON.stringify(visit);
  assert.equal(reviveSession(raw, NOW + 1000).code, "K7M2QX");
  assert.deepEqual([reviveSession(raw, NOW + VISIT_MS + 1).code, reviveSession(raw, NOW + VISIT_MS + 1).guest], [own.own, false]);
  assert.match(newDevice(), /^[A-Z0-9]{16}$/);
});

test("tautan QR: pendek, dan hanya membuka halaman yang dikenal", () => {
  const open = (link: string) => expandLink(new URL(link).pathname);
  assert.equal(open(tableLink("https://cafe.contoh", "id", "K7M2QX", "T3")), "/menu?meja=T3&sesi=K7M2QX");
  assert.equal(open(payLink("https://cafe.contoh", "id", "K7M2QX", "ABC234")), "/bayar?kode=ABC234&sesi=K7M2QX");
  assert.equal(open(screenLink("https://cafe.contoh", "id", "K7M2QX", "dapur")), "/dapur?sesi=K7M2QX");
  assert.equal(open(pickupLink("https://cafe.contoh", "id", "K7M2QX")), "/menu?ambil=1&sesi=K7M2QX");
  assert.equal(tableLink("https://cafe.contoh", "en", "K7M2QX", "T3"), "https://cafe.contoh/en/m/K7M2QX/T3");
  for (const path of ["/m/K7M2QX/zzz", "/s/K7M2QX/admin", "/b/../x", "/m/K7M2QX/T3/lagi", "/menu"]) assert.equal(expandLink(path), null, path);
});

test("pengumuman: angka dibaca lengkap, dan pesanan contoh tidak pernah berbunyi", () => {
  assert.equal(terbilang(76_500), "tujuh puluh enam ribu lima ratus");
  assert.equal(terbilang(1_111_000), "satu juta seratus sebelas ribu");
  assert.equal(terbilang(10_019), "sepuluh ribu sembilan belas");
  const entry = { id: 1, at: NOW, kind: "paid" as const, ref: "x", no: 12, table: "T3", amount: 76_500, pay: "qris" as const, channel: "web" as const, mode: "dinein" as const };
  assert.equal(alertFor(entry, "kasir", "id")!.say, "Pembayaran diterima, tujuh puluh enam ribu lima ratus rupiah, meja T tiga.");
  assert.equal(alertFor(entry, "dapur", "id")!.say, "Pesanan baru, meja T tiga.");
  assert.equal(alertFor({ ...entry, sim: true }, "kasir", "id"), null);
  for (const kind of ["seat", "order", "scan", "part", "paid", "making", "ready", "done", "void", "call", "rating", "soldout", "back"] as const) {
    for (const lang of ["id", "en"] as const) {
      const news = describeFeed({ ...entry, kind, item: "latte", stars: 5, count: 1, call: "bon" }, lang);
      assert.ok(news.title.length > 3 && news.text.length > 2 && !/undefined|NaN/.test(news.title + news.text), `${kind} ${lang}: ${news.title}`);
    }
  }
});
