import { GROUPS, isDrink, itemById } from "../content/menu.ts";
import type { Item } from "../content/menu.ts";
import type { Lang } from "./i18n.ts";

export type Opts = Record<string, string[]>;
export type Line = { key: string; itemId: string; qty: number; opts: Opts; note: string; unit: number };

/** Pilihan bawaan: opsi pertama untuk kelompok pilih-satu, kosong untuk tambahan. */
export function defaultOpts(item: Item): Opts {
  const opts: Opts = {};
  for (const id of item.groups) {
    const group = GROUPS[id]!;
    opts[id] = group.kind === "one" ? [group.choices[0]!.id] : [];
  }
  return opts;
}

/** Membuang pilihan yang tidak dikenal dan mengisi yang kosong, supaya harga tidak bisa dimainkan. */
export function cleanOpts(item: Item, opts: Opts | undefined): Opts {
  const clean = defaultOpts(item);
  if (!opts) return clean;
  for (const id of item.groups) {
    const group = GROUPS[id]!;
    const valid = (opts[id] || []).filter((choice) => group.choices.some((entry) => entry.id === choice));
    if (group.kind === "one") {
      if (valid[0]) clean[id] = [valid[0]];
    } else {
      clean[id] = [...new Set(valid)];
    }
  }
  return clean;
}

export function unitPrice(item: Item, opts: Opts): number {
  let price = item.price;
  for (const id of item.groups) {
    const group = GROUPS[id]!;
    for (const choice of opts[id] || []) price += group.choices.find((entry) => entry.id === choice)?.price || 0;
  }
  return price;
}

/** Dua baris dengan menu, pilihan, dan catatan yang sama digabung menjadi satu. */
export function lineKey(itemId: string, opts: Opts, note: string): string {
  const parts = Object.keys(opts)
    .sort()
    .map((id) => `${id}=${[...(opts[id] || [])].sort().join("+")}`);
  return `${itemId}|${parts.join("|")}|${note.trim().toLowerCase()}`;
}

export function makeLine(itemId: string, qty: number, opts?: Opts, note = ""): Line | null {
  const item = itemById(itemId);
  if (!item) return null;
  const clean = cleanOpts(item, opts);
  const text = note.trim().slice(0, 80);
  return { key: lineKey(itemId, clean, text), itemId, qty: clampQty(qty), opts: clean, note: text, unit: unitPrice(item, clean) };
}

export function clampQty(qty: number): number {
  return Math.min(20, Math.max(1, Math.round(qty) || 1));
}

/** Pilihan yang berbeda dari bawaan, untuk tiket dapur dan struk: ["Besar", "Oat milk", "Extra shot"]. */
export function describeOpts(line: Pick<Line, "itemId" | "opts">, lang: Lang): string[] {
  const item = itemById(line.itemId);
  if (!item) return [];
  const out: string[] = [];
  for (const id of item.groups) {
    const group = GROUPS[id]!;
    const picked = line.opts[id] || [];
    for (const choice of picked) {
      if (group.kind === "one" && choice === group.choices[0]!.id) continue;
      const entry = group.choices.find((option) => option.id === choice);
      if (!entry) continue;
      out.push(id === "gula" || id === "es" ? `${group.name[lang]}: ${entry.name[lang].toLowerCase()}` : entry.name[lang]);
    }
  }
  return out;
}

export type Promo = { code: string; label: { id: string; en: string }; min: number; percent?: number; max?: number; flat?: number; once?: boolean };

export const PROMOS: Promo[] = [
  { code: "KENALAN", label: { id: "Diskon 10% untuk pesanan pertama, maksimal Rp 15.000", en: "10% off your first order, up to Rp 15.000" }, min: 50000, percent: 10, max: 15000, once: true },
  { code: "RAMEAN", label: { id: "Potongan Rp 20.000 untuk pesanan dari Rp 150.000", en: "Rp 20.000 off orders from Rp 150.000" }, min: 150000, flat: 20000 },
];

export function findPromo(code: string | undefined): Promo | undefined {
  const wanted = (code || "").trim().toUpperCase();
  return PROMOS.find((promo) => promo.code === wanted);
}

/** 9 stempel ditukar satu minuman gratis senilai sampai Rp 45.000. */
export const STAMPS_PER_REWARD = 9;
export const REWARD_CAP = 45000;
/** Harga menu sudah termasuk PB1 10 persen. */
export const TAX_RATE = 0.1;

export type Totals = {
  count: number;
  subtotal: number;
  promoDiscount: number;
  rewardDiscount: number;
  manualDiscount: number;
  discount: number;
  total: number;
  /** Pajak yang sudah termasuk di dalam total. */
  tax: number;
  drinks: number;
  /** Stempel yang didapat: satu per minuman yang dibayar. */
  stamps: number;
  promoError?: "min" | "unknown";
};

export function totals(lines: Line[], extra: { promo?: string; redeem?: boolean; manualPercent?: number } = {}): Totals {
  const count = lines.reduce((sum, line) => sum + line.qty, 0);
  const subtotal = lines.reduce((sum, line) => sum + line.unit * line.qty, 0);
  let drinks = 0;
  let priciestDrink = 0;
  for (const line of lines) {
    const item = itemById(line.itemId);
    if (item && isDrink(item)) {
      drinks += line.qty;
      priciestDrink = Math.max(priciestDrink, line.unit);
    }
  }

  const rewardDiscount = extra.redeem && drinks > 0 ? Math.min(priciestDrink, REWARD_CAP) : 0;
  const afterReward = subtotal - rewardDiscount;

  let promoDiscount = 0;
  let promoError: Totals["promoError"];
  if (extra.promo && extra.promo.trim()) {
    const promo = findPromo(extra.promo);
    if (!promo) promoError = "unknown";
    else if (afterReward < promo.min) promoError = "min";
    else if (promo.flat) promoDiscount = promo.flat;
    else if (promo.percent) promoDiscount = Math.min(promo.max ?? Infinity, Math.floor((afterReward * promo.percent) / 100 / 500) * 500);
  }

  const percent = Math.min(100, Math.max(0, extra.manualPercent || 0));
  const manualDiscount = Math.floor(((afterReward - promoDiscount) * percent) / 100 / 500) * 500;

  const discount = rewardDiscount + promoDiscount + manualDiscount;
  const total = Math.max(0, subtotal - discount);
  return {
    count,
    subtotal,
    promoDiscount,
    rewardDiscount,
    manualDiscount,
    discount,
    total,
    tax: Math.round(total - total / (1 + TAX_RATE)),
    drinks,
    stamps: Math.max(0, drinks - (rewardDiscount > 0 ? 1 : 0)),
    ...(promoError ? { promoError } : {}),
  };
}

/** Pecahan uang yang biasa disodorkan pembeli, untuk tombol cepat di kasir. */
export function cashSuggestions(total: number): number[] {
  const out = new Set<number>([total]);
  for (const step of [5000, 10000, 20000, 50000, 100000]) {
    const rounded = Math.ceil(total / step) * step;
    if (rounded > total) out.add(rounded);
  }
  return [...out].sort((a, b) => a - b).slice(0, 5);
}
