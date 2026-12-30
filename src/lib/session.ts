import { cleanCode, randomCode } from "./room.ts";

/**
 * Sesi demo yang sedang diikuti perangkat ini. Tiap peramban punya kode sendiri yang tetap, jadi
 * kartu QR meja yang sudah dicetak terus berlaku. HP yang memindai QR ikut ke sesi pemilik QR itu,
 * lalu kembali ke kodenya sendiri setelah beberapa jam tidak dipakai.
 */
export type Session = { own: string; code: string; at: number; /** Datang lewat QR meja, jadi tautan ke layar staf tidak ditampilkan. */ guest: boolean };

export const SESSION_KEY = "adfa-cafe:sesi";
export const DEVICE_KEY = "adfa-cafe:perangkat";
export const VISIT_MS = 3 * 60 * 60_000;

export function newSession(now: number): Session {
  const code = randomCode(6);
  return { own: code, code, at: now, guest: false };
}

export function reviveSession(raw: string | null, now: number): Session {
  try {
    const data = JSON.parse(raw || "null") as Partial<Session> | null;
    const own = cleanCode(data?.own);
    if (!own) return newSession(now);
    const code = cleanCode(data?.code) || own;
    const at = Number(data?.at) || 0;
    if (code !== own && now - at > VISIT_MS) return { own, code: own, at: now, guest: false };
    return { own, code, at, guest: code !== own && data?.guest === true };
  } catch {
    return newSession(now);
  }
}

export function joinSession(session: Session, value: string | null, guest: boolean, now: number): Session {
  const code = cleanCode(value);
  if (!code || code.length !== 6) return session;
  return { ...session, code, at: now, guest: guest && code !== session.own };
}

export function newDevice(): string {
  return `${randomCode(8)}${randomCode(8)}`;
}

// ---------- Tautan pendek di dalam kode QR ----------

const prefix = (lang: "id" | "en") => (lang === "en" ? "/en" : "");

/** QR di meja: menu terbuka dengan nomor meja dan sesinya. */
export function tableLink(origin: string, lang: "id" | "en", code: string, table: string): string {
  return `${origin}${prefix(lang)}/m/${code}/${table}`;
}

/** QR di layar pelanggan: pesan dari HP, ambil di konter. */
export function pickupLink(origin: string, lang: "id" | "en", code: string): string {
  return `${origin}${prefix(lang)}/m/${code}/ambil`;
}

/** QR pembayaran: halaman bayar simulasi. */
export function payLink(origin: string, lang: "id" | "en", code: string, payment: string): string {
  return `${origin}${prefix(lang)}/b/${code}/${payment}`;
}

/** QR untuk membuka satu layar staf di perangkat lain, di sesi yang sama. */
export function screenLink(origin: string, lang: "id" | "en", code: string, screen: string): string {
  return `${origin}${prefix(lang)}/s/${code}/${screen}`;
}

/** Tujuan sebenarnya dari tautan pendek di atas, atau null kalau bukan salah satunya. Dipakai proxy.ts. */
export function expandLink(path: string): string | null {
  const [, kind, rawCode, rest] = /^\/([mbs])\/([^/]+)\/([^/]+)$/.exec(path) || [];
  const code = cleanCode(rawCode);
  if (!kind || !code || !rest) return null;
  if (kind === "m" && rest === "ambil") return `/menu?ambil=1&sesi=${code}`;
  if (kind === "m") return /^[A-Za-z]\d$/.test(rest) ? `/menu?meja=${rest.toUpperCase()}&sesi=${code}` : null;
  if (kind === "b") return cleanCode(rest) ? `/bayar?kode=${cleanCode(rest)}&sesi=${code}` : null;
  return ["kasir", "dapur", "dashboard", "layar", "demo"].includes(rest) ? `/${rest}?sesi=${code}` : null;
}
