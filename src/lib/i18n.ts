export type Lang = "id" | "en";
export const LANGS: Lang[] = ["id", "en"];
export const DEFAULT_LANG: Lang = "id";

export function isLang(value: unknown): value is Lang {
  return value === "id" || value === "en";
}

/** Teks dua bahasa: { id: "...", en: "..." }. */
export type Text = { id: string; en: string };

export function tx(lang: Lang, text: Text): string {
  return text[lang];
}

/** Pilih salah satu dari dua kalimat menurut bahasa halaman. */
export function L(lang: Lang, id: string, en: string): string {
  return lang === "en" ? en : id;
}

/** Alamat halaman dalam bahasa yang dipakai: /menu jadi /en/menu untuk bahasa Inggris. */
export function localize(lang: Lang, path: string): string {
  if (lang === "id") return path;
  if (path === "/") return "/en";
  if (path.startsWith("/#")) return `/en${path.slice(1)}`;
  return `/en${path}`;
}

/** Alamat tanpa awalan bahasa. Halaman statis dibangun di /id/..., jadi awalan itu juga dibuang supaya sama dengan di peramban. */
export function barePath(pathname: string | null): string {
  return (pathname || "/").replace(/^\/(en|id)(?=\/|$)/, "") || "/";
}

/** Alamat yang sama dalam bahasa lain, untuk tombol ID | EN. */
export function switchLang(pathname: string, to: Lang): string {
  return localize(to, barePath(pathname));
}

const rupiahFormat = new Intl.NumberFormat("id-ID");

/** 38000 jadi "Rp 38.000". */
export function rupiah(amount: number): string {
  const sign = amount < 0 ? "-" : "";
  return `${sign}Rp ${rupiahFormat.format(Math.abs(Math.round(amount)))}`;
}

/** 38000 jadi "38", 42500 jadi "42,5": harga ringkas gaya papan menu. */
export function ribuan(amount: number): string {
  const value = amount / 1000;
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(".", ",");
}

/** 1250000 jadi "1,25 jt", 86000 jadi "86 rb": angka ringkas untuk dashboard. */
export function ringkas(amount: number, lang: Lang = "id"): string {
  const abs = Math.abs(amount);
  if (abs >= 1_000_000) {
    const value = (amount / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2).replace(/\.?0+$/, "");
    return lang === "en" ? `${value}M` : `${value.replace(".", ",")} jt`;
  }
  if (abs >= 1000) return lang === "en" ? `${Math.round(amount / 1000)}K` : `${Math.round(amount / 1000)} rb`;
  return String(Math.round(amount));
}

export function plural(lang: Lang, count: number, id: string, enOne: string, enMany: string): string {
  return lang === "en" ? `${count} ${count === 1 ? enOne : enMany}` : `${count} ${id}`;
}
