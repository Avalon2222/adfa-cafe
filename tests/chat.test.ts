import assert from "node:assert/strict";
import { test } from "node:test";
import { MENU } from "../src/content/menu.ts";
import { replySchema, toReply, readContext } from "../src/lib/chat/ai.ts";
import { answer, fallback, greeting, recommend } from "../src/lib/chat/engine.ts";
import { systemPrompt } from "../src/lib/chat/knowledge.ts";
import { detectLang, findBudget, findItems, findPax, findTime, normalize } from "../src/lib/chat/nlu.ts";
import type { ChatContext } from "../src/lib/chat/types.ts";

// Senin 28 Desember 2026, 15.20 WIB: kafe sedang buka.
const NOW = Date.parse("2026-12-28T08:20:00Z");
const ctx = (patch: Partial<ChatContext> = {}): ChatContext => ({ lang: "id", now: NOW, soldOut: [], cartCount: 0, member: null, orders: [], ...patch });

test("nama menu dan jumlahnya terbaca dari kalimat sehari-hari", () => {
  const read = (text: string) => findItems(normalize(text)).map((entry) => `${entry.qty} ${entry.id}`);
  assert.deepEqual(read("pesen 2 es latte sama 1 croissant"), ["2 es-latte", "1 croissant"]);
  assert.deepEqual(read("kopsus dua, nasgor satu"), ["2 kopi-susu-aren", "1 nasi-goreng"]);
  assert.deepEqual(read("I'd like 2 iced lattes and a butter croissant"), ["2 es-latte", "1 croissant"]);
  assert.deepEqual(read("latte x3"), ["3 latte"]);
  assert.deepEqual(read("americano dingin"), ["1 es-americano"]);
  assert.deepEqual(read("cokelat panas"), ["1 cokelat"]);
  assert.deepEqual(read("buka jam berapa"), []);
});

test("setiap nama lain menunjuk ke menu yang memang ada", () => {
  for (const item of MENU) {
    assert.equal(findItems(normalize(item.name.id))[0]?.id, item.id, item.name.id);
    assert.equal(findItems(normalize(item.name.en))[0]?.id, item.id, item.name.en);
  }
});

test("jumlah orang, jam, dan anggaran terbaca", () => {
  assert.equal(findPax(normalize("meja buat 4 orang")), 4);
  assert.equal(findPax(normalize("kami berlima")), 5);
  assert.equal(findPax(normalize("table for 2")), 2);
  assert.equal(findTime(normalize("jam 7 malam")), "19:00");
  assert.equal(findTime(normalize("pukul 10.30 pagi")), "10:30");
  assert.equal(findTime(normalize("at 7pm")), "19:00");
  assert.equal(findTime(normalize("jam 3")), "15:00");
  assert.equal(findBudget(normalize("di bawah 30 ribu")), 30000);
  assert.equal(findBudget(normalize("under 40k")), 40000);
});

test("bahasa jawaban mengikuti bahasa pesan", () => {
  assert.equal(detectLang("is this a real cafe?", "id"), "en");
  assert.equal(detectLang("buka sampai jam berapa?", "en"), "id");
  assert.equal(detectLang("latte", "en"), "en");
  assert.equal(detectLang("latte", "id"), "id");
});

test("pesan dengan jumlah masuk keranjang, pertanyaan tidak", () => {
  const order = answer("pesen 2 es latte sama 1 croissant", ctx())!;
  assert.deepEqual(order.run, [{ type: "add", item: "es-latte", qty: 2 }, { type: "add", item: "croissant", qty: 1 }]);
  assert.match(order.text, /Rp 108\.000/);

  const question = answer("mau tanya, cappuccino ada susunya?", ctx())!;
  assert.equal(question.run, undefined);
  assert.deepEqual(question.items, ["cappuccino"]);

  const price = answer("es kopi susu aren berapa?", ctx())!;
  assert.equal(price.run, undefined);
  assert.match(price.text, /Rp 32\.000/);
});

test("menu yang habis tidak pernah dimasukkan", () => {
  const reply = answer("tiramisu 2", ctx({ soldOut: ["tiramisu"] }))!;
  assert.equal(reply.run, undefined);
  assert.ok(reply.items!.length > 0 && !reply.items!.includes("tiramisu"));
  const mixed = answer("pesan 1 tiramisu dan 1 espresso", ctx({ soldOut: ["tiramisu"] }))!;
  assert.deepEqual(mixed.run, [{ type: "add", item: "espresso", qty: 1 }]);
});

test("rekomendasi mengikuti permintaan", () => {
  const cold = recommend(normalize("yang seger tanpa kopi"), ctx()).items;
  assert.equal(cold.length, 3);
  assert.ok(cold.every((item) => !item.coffee && item.temp === "dingin"));
  const cheap = recommend(normalize("ada yang di bawah 30 ribu?"), ctx()).items;
  assert.ok(cheap.length > 0 && cheap.every((item) => item.price <= 30000));
  const food = recommend(normalize("lagi lapar"), ctx()).items;
  assert.ok(food.every((item) => item.cat === "makanan"));
  const none = recommend(normalize("rekomendasi dong"), ctx({ soldOut: ["kopi-susu-aren"] })).items;
  assert.ok(!none.some((item) => item.id === "kopi-susu-aren"));
});

test("jam buka, reservasi, dan status pesanan dijawab dari keadaan saat itu", () => {
  assert.match(answer("buka sampe jam brp?", ctx())!.text, /buka sampai 22\.00/);
  assert.match(answer("buka jam berapa", ctx({ now: Date.parse("2026-12-28T17:00:00Z") }))!.text, /Sekarang tutup/);

  const booking = answer("reservasi buat 4 orang jam 7 malam besok", ctx())!;
  assert.deepEqual(booking.buttons![0]!.action, { type: "go", to: "reservasi", query: "orang=4&jam=19:00&hari=1" });
  assert.match(answer("booking untuk 12 orang", ctx())!.text, /sampai 8 orang/);

  assert.match(answer("pesanan saya sampai mana?", ctx())!.text, /Belum ada pesanan/);
  const status = answer("where is my order?", ctx({ orders: [{ no: 91, status: "making", secondsLeft: 20, where: "Table T3" }] }))!;
  assert.match(status.text, /#91/);
  assert.match(status.text, /being made/);
});

test("pertanyaan umum punya jawaban, yang di luar itu diteruskan ke AI", () => {
  for (const text of ["alamatnya dimana", "ada wifi?", "bisa bayar pakai qris?", "ada promo apa", "halal?", "jual biji kopi?", "bisa delivery?", "boleh bawa anjing?", "member itu apa", "menu", "halo", "makasih"]) {
    assert.ok(answer(text, ctx()), text);
  }
  assert.equal(answer("siapa presiden pertama indonesia", ctx()), null);
  assert.equal(answer("", ctx()), null);
  assert.ok(fallback(ctx()).chips!.length >= 3);
  assert.match(greeting(ctx({ orders: [{ no: 7, status: "ready", secondsLeft: 0, where: "Meja J1" }] })).text, /#7/);
});

test("jawaban tidak menyebut harga di luar daftar menu", () => {
  const prices = new Set(MENU.map((item) => item.price));
  for (const item of MENU) {
    const reply = answer(`${item.name.id} berapa?`, ctx())!;
    const first = Number(reply.text.match(/Rp ([\d.]+)/)![1]!.replaceAll(".", ""));
    assert.ok(prices.has(first), `${item.name.id}: ${first}`);
  }
});

test("usulan model disaring sebelum sampai ke browser", () => {
  const reply = toReply(
    {
      reply: "**Siap**, sudah saya masukkan.",
      items: ["es-latte", "kopi-luwak", "es-latte"],
      actions: [
        { type: "add", item: "es-latte", qty: 40, to: "" },
        { type: "add", item: "tiramisu", qty: 1, to: "" },
        { type: "add", item: "kopi-luwak", qty: 1, to: "" },
        { type: "go", item: "", qty: 0, to: "admin" },
        { type: "go", item: "", qty: 0, to: "reservasi" },
        { type: "hapus", item: "", qty: 0, to: "" },
      ],
    },
    { soldOut: ["tiramisu"] },
    "id",
  )!;
  assert.equal(reply.text, "Siap, sudah saya masukkan.");
  assert.deepEqual(reply.items, ["es-latte"]);
  assert.deepEqual(reply.run, [{ type: "add", item: "es-latte", qty: 9 }]);
  assert.deepEqual(reply.buttons!.map((button) => button.action), [{ type: "cart" }, { type: "go", to: "reservasi" }]);
  assert.equal(toReply({ reply: "  ", items: [], actions: [] }, { soldOut: [] }, "id"), null);
});

test("konteks dari browser dibersihkan", () => {
  const read = readContext({ context: { lang: "fr", soldOut: ["tiramisu", "<script>", 4], cartCount: 1e9, member: { stamps: 99, rewards: -3 }, orders: [{ no: 5, status: "making", secondsLeft: 9999, where: "Meja <b>T1</b>" }, { no: 6, status: "dihapus" }] } }, NOW);
  assert.equal(read.lang, "id");
  assert.deepEqual(read.soldOut, ["tiramisu"]);
  assert.equal(read.cartCount, 99);
  assert.deepEqual(read.member, { stamps: 9, rewards: 0 });
  assert.deepEqual(read.orders, [{ no: 5, status: "making", secondsLeft: 600, where: "Meja bT1b" }]);
});

test("petunjuk untuk model memuat semua menu dan tetap ringkas", () => {
  const prompt = systemPrompt(ctx({ soldOut: ["tiramisu"] }));
  for (const item of MENU) assert.ok(prompt.includes(`${item.id} | `), item.id);
  assert.ok(prompt.includes("Sold out today: tiramisu"));
  assert.ok(prompt.length < 9500, `panjang ${prompt.length}`);
  assert.deepEqual(replySchema.required, ["reply", "items", "actions"]);
});
