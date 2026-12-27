import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { SLOTS, TABLES } from "../src/content/floor.ts";
import { BEANS, CATEGORIES, GROUPS, INGREDIENTS, MENU, itemById } from "../src/content/menu.ts";
import { site } from "../src/content/site.ts";
import { cashSuggestions, defaultOpts, describeOpts, makeLine, totals, unitPrice } from "../src/lib/pricing.ts";
import { qrMatrix, qrPath } from "../src/lib/qr.ts";
import { dayOrders, dayOrdersUntil, seedReservations } from "../src/lib/seed.ts";
import { lastDays, salesOn, stockToday, summarize, toCsv, topItems } from "../src/lib/stats.ts";
import { addReservation, addToCart, busyTables, cancelReservation, checkout, createOrder, emptyState, joinMember, leaveMember, makingSeconds, payOrder, replaceCartLine, revive, setAutoKitchen, setCartQty, setMeta, setSimulate, setStatus, simulateOrder, tableFree, tick, toggleSoldOut, updateMember, usedPromo, voidOrder } from "../src/lib/store.ts";
import { addDays, atWib, clock, hoursFor, openState, pickupSlots, wib } from "../src/lib/time.ts";
import { localize, ribuan, ringkas, rupiah, switchLang } from "../src/lib/i18n.ts";

const NOW = atWib("2026-12-28", 10, 30); // Senin pagi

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

test("pesanan: keranjang, checkout, nomor antrean, dan alur dapur otomatis", () => {
  let state = { ...emptyState(), ready: true };
  state = addToCart(state, "kopi-susu-aren", 1);
  state = addToCart(state, "kopi-susu-aren", 1);
  state = addToCart(state, "nasi-goreng", 1, { pedas: ["pedas"] }, "tanpa kerupuk");
  assert.equal(state.cart.length, 2);
  assert.equal(state.cart[0]!.qty, 2);
  state = setCartQty(state, state.cart[1]!.key, 0);
  assert.equal(state.cart.length, 1);
  state = setMeta(state, { mode: "dinein", table: "T3", name: "Avalon" });
  const placed = checkout(state, "qris", NOW);
  assert.ok(placed.order);
  state = placed.state;
  const order = placed.order!;
  assert.equal(state.cart.length, 0);
  assert.equal(order.total, 64000);
  assert.equal(order.no, dayOrdersUntil("2026-12-28", NOW).length + 1);
  assert.equal(order.table, "T3");
  assert.equal(order.paid, true);

  state = tick(state, NOW + 5000);
  assert.equal(state.orders[0]!.status, "new");
  state = tick(state, NOW + 10_000);
  assert.equal(state.orders[0]!.status, "making");
  state = tick(state, NOW + 10_000 + makingSeconds(order) * 1000);
  assert.equal(state.orders[0]!.status, "ready");
  state = tick(state, NOW + 10_000 + makingSeconds(order) * 1000 + 71_000);
  assert.equal(state.orders[0]!.status, "done");
  assert.equal(tick(state, NOW + 999_000), state, "tanpa perubahan, objeknya sama");
});

test("pesanan: tombol manusia menghentikan dapur otomatis, bayar di kasir menunggu pembayaran", () => {
  let state = { ...emptyState(), ready: true };
  const made = createOrder(state, { channel: "web", lines: [makeLine("latte", 1)!], mode: "pickup", pickupAt: "11:00", pay: "nanti" }, NOW);
  state = made.state;
  const id = made.order!.id;
  assert.equal(made.order!.paid, false);
  state = setStatus(state, id, "making", NOW + 1000);
  state = tick(state, NOW + 600_000);
  assert.equal(state.orders[0]!.status, "making", "tidak maju sendiri setelah disentuh");
  state = setStatus(state, id, "ready", NOW + 2000);
  state = payOrder(state, id, "tunai", 50000, NOW + 3000);
  assert.equal(state.orders[0]!.paid, true);
  assert.equal(state.orders[0]!.cash, 50000);
  assert.equal(createOrder(state, { channel: "kasir", lines: [], mode: "takeaway", pay: "tunai" }, NOW).order, null);
});

test("simulasi: pesanan masuk hanya saat halaman staf terbuka, dan berhenti kalau antrean penuh", () => {
  let state = { ...emptyState(), ready: true, autoKitchen: false };
  assert.equal(tick(state, NOW).orders.length, 0);
  state = tick(state, NOW, true);
  assert.equal(state.orders.length, 1);
  assert.equal(state.orders[0]!.sim, true);
  assert.equal(tick(state, NOW + 5000, true).orders.length, 1);
  for (let i = 1; i <= 12; i++) state = tick(state, NOW + i * 40_000, true);
  assert.equal(state.orders.filter((order) => order.status === "new").length, 6);
});

test("member: stempel bertambah per minuman, 9 stempel jadi satu hadiah, hadiah bisa dipakai", () => {
  let state = joinMember({ ...emptyState(), ready: true }, { name: "Avalon", phone: "0812-0000-0000" }, NOW);
  assert.match(state.member!.id, /^ADFA-[0-9A-Z]{4}$/);
  assert.equal(state.member!.stamps, 1);
  state = createOrder(state, { channel: "web", lines: [makeLine("latte", 8)!, makeLine("croissant", 2)!], mode: "dinein", pay: "qris", member: true }, NOW).state;
  assert.equal(state.member!.stamps, 0);
  assert.equal(state.member!.rewards, 1);
  const free = createOrder(state, { channel: "web", lines: [makeLine("mocha", 1)!, makeLine("espresso", 1)!], mode: "dinein", pay: "qris", member: true, redeem: true }, NOW + 1000);
  assert.equal(free.order!.total, 25000);
  assert.equal(free.state.member!.rewards, 0);
  assert.equal(free.state.member!.stamps, 1);
  const unpaid = createOrder(free.state, { channel: "web", lines: [makeLine("latte", 1)!], mode: "dinein", pay: "nanti", member: true }, NOW + 2000);
  assert.equal(unpaid.state.member!.stamps, 1, "stempel baru masuk setelah lunas");
  assert.equal(payOrder(unpaid.state, unpaid.order!.id, "qris", 0, NOW + 3000).member!.stamps, 2);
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

test("dapur: sakelar otomatis ikut mengubah pesanan yang sedang berjalan, pesanan contoh berbeda-beda", () => {
  let state = { ...emptyState(), ready: true };
  state = createOrder(state, { channel: "web", lines: [makeLine("latte", 1)!], mode: "dinein", pay: "qris" }, NOW).state;
  assert.equal(state.orders[0]!.auto, true);
  state = setAutoKitchen(state, false);
  assert.equal(state.autoKitchen, false);
  assert.equal(state.orders[0]!.auto, false);
  assert.equal(tick(state, NOW + 600_000).orders[0]!.status, "new", "tanpa dapur otomatis pesanan menunggu tombol");
  state = setAutoKitchen(state, true);
  assert.equal(state.orders[0]!.auto, true);
  assert.equal(setSimulate(state, false).simulate, false);

  const first = simulateOrder(state, NOW);
  const second = simulateOrder(first, NOW);
  assert.equal(second.orders.length, 3);
  assert.notDeepEqual(second.orders[0]!.lines.map((line) => line.itemId + line.qty), first.orders[0]!.lines.map((line) => line.itemId + line.qty));
  assert.ok(second.orders[0]!.no > first.orders[0]!.no);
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

test("stok dan laporan: ringkasan cocok dengan transaksi, menu habis keluar dari keranjang", () => {
  let state = { ...emptyState(), ready: true };
  state = createOrder(state, { channel: "kasir", lines: [makeLine("cappuccino", 2)!], mode: "takeaway", pay: "tunai", cash: 100000 }, NOW).state;
  const sales = salesOn(state, "2026-12-28", NOW);
  const summary = summarize(sales);
  assert.equal(summary.orders, sales.length);
  assert.equal(summary.revenue, sales.reduce((sum, sale) => sum + sale.total, 0));
  assert.equal(summary.byChannel.web + summary.byChannel.kasir, summary.revenue);
  assert.ok(topItems(summary, 5).length === 5);
  assert.equal(sales.filter((sale) => sale.live).length, 1);
  assert.equal(salesOn(state, "2026-12-29", NOW).length, 0, "besok belum ada penjualan");
  const stock = stockToday(sales, NOW, 22 * 60);
  const beans = stock.find((row) => row.id === "biji-espresso")!;
  assert.ok(beans.used > 0 && beans.left < 7000 && beans.ratio <= 1);
  assert.equal(lastDays("2026-12-28", 7)[0], "2026-12-22");
  assert.ok(toCsv(sales).split("\n").length === sales.length + 1);
  state = addToCart(state, "croissant", 1);
  state = toggleSoldOut(state, "croissant");
  assert.equal(state.cart.length, 0);
  assert.equal(addToCart(state, "croissant", 1).cart.length, 0);
});

test("data tersimpan: bentuk rusak diganti keadaan kosong", () => {
  assert.equal(revive("bukan json").orders.length, 0);
  assert.equal(revive(JSON.stringify({ v: 2, orders: [] })).ready, true);
  const state = createOrder({ ...emptyState(), ready: true }, { channel: "web", lines: [makeLine("latte", 1)!], mode: "dinein", pay: "qris" }, NOW).state;
  assert.equal(revive(JSON.stringify(state)).orders.length, 1);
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

test("nomor pesanan tidak kembar walau pesanan lama sudah dibuang dari penyimpanan", () => {
  let state = emptyState();
  const numbers = new Set<number>();
  const mine = createOrder(state, { channel: "web", lines: [makeLine("espresso", 1)!], mode: "dinein", table: "T1", pay: "qris" }, NOW);
  state = mine.state;
  numbers.add(mine.order!.no);
  for (let i = 1; i <= 230; i++) {
    const made = createOrder(state, { channel: "web", lines: [makeLine("espresso", 1)!], mode: "dinein", table: "T2", pay: "qris", sim: true }, NOW + i * 1000);
    state = made.state;
    assert.ok(!numbers.has(made.order!.no), `nomor kembar: ${made.order!.no}`);
    numbers.add(made.order!.no);
  }
  assert.equal(state.orders.length, 160);
  assert.ok(state.orders.some((order) => order.id === mine.order!.id), "pesanan pengunjung tidak ikut terbuang");
});

test("promo pesanan pertama hanya sekali, dan kembali berlaku kalau pesanannya batal", () => {
  let state = setMeta(addToCart(emptyState(), "kopi-susu-aren", 3), { mode: "dinein", table: "T1", promo: "KENALAN" });
  assert.equal(usedPromo(state, "KENALAN"), false);
  const first = checkout(state, "qris", NOW);
  assert.ok(first.order!.discount > 0);
  assert.equal(usedPromo(first.state, "kenalan"), true);
  assert.equal(usedPromo(first.state, "RAMEAN"), false);
  state = setMeta(addToCart(first.state, "kopi-susu-aren", 3), { mode: "dinein", table: "T1", promo: "KENALAN" });
  assert.equal(checkout(state, "qris", NOW + 60_000).order!.discount, 0);
  assert.equal(usedPromo(voidOrder(first.state, first.order!.id, NOW + 1000), "KENALAN"), false);
});

test("pembatalan: stempel ditarik, minuman gratis dikembalikan", () => {
  let state = joinMember(emptyState(), { name: "Rani", phone: "0812-0000-0000", birthMonth: 5 }, NOW);
  const before = state.member!;
  state = setMeta(addToCart(state, "kopi-susu-aren", 2), { mode: "dinein", table: "T1" });
  const made = checkout(state, "qris", NOW);
  assert.equal(made.state.member!.lifetime, before.lifetime + 2);
  const back = voidOrder(made.state, made.order!.id, NOW + 1000);
  assert.equal(back.orders[0]!.status, "void");
  assert.deepEqual([back.member!.stamps, back.member!.rewards, back.member!.lifetime], [before.stamps, before.rewards, before.lifetime]);
  // Membatalkan dua kali tidak menarik stempel dua kali.
  assert.equal(voidOrder(back, made.order!.id, NOW + 2000), back);
});

test("pesanan kemarin yang tertinggal ditutup sendiri", () => {
  let state = setAutoKitchen(emptyState(), false);
  const evening = atWib("2026-12-28", 21, 30);
  const paid = createOrder(state, { channel: "web", lines: [makeLine("espresso", 1)!], mode: "dinein", table: "T1", pay: "qris" }, evening);
  const unpaid = createOrder(paid.state, { channel: "web", lines: [makeLine("espresso", 1)!], mode: "dinein", table: "T2", pay: "nanti" }, evening);
  const next = createOrder(unpaid.state, { channel: "web", lines: [makeLine("espresso", 1)!], mode: "pickup", pickupAt: "07:15", pickupNext: true, pay: "qris" }, evening);
  state = tick(next.state, atWib("2026-12-29", 7, 0));
  const status = (id: string) => state.orders.find((order) => order.id === id)!.status;
  assert.equal(status(paid.order!.id), "done");
  assert.equal(status(unpaid.order!.id), "void");
  assert.notEqual(status(next.order!.id), "done", "pesanan untuk pagi ini masih menunggu diambil");
});
