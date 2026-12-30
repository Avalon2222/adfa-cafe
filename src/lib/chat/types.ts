import type { Lang } from "../i18n.ts";

/** Tempat yang bisa dibuka Bara. */
export const PLACES = ["menu", "reservasi", "member", "pesanan", "kunjungi", "biji", "ruang", "demo"] as const;
export type Place = (typeof PLACES)[number];

export type ChatAction =
  | { type: "open"; item: string }
  | { type: "add"; item: string; qty: number }
  | { type: "go"; to: Place; query?: string }
  | { type: "cart" };

export type ChatButton = { label: string; action: ChatAction };

export type ChatReply = {
  text: string;
  /** Menu yang ditampilkan sebagai kartu kecil di bawah jawaban. */
  items?: string[];
  buttons?: ChatButton[];
  /** Saran pertanyaan berikutnya. */
  chips?: string[];
  /** Aksi yang langsung dijalankan, misalnya memasukkan menu ke keranjang. */
  run?: ChatAction[];
};

/** Keadaan pengunjung yang perlu diketahui Bara. Tidak memuat nama atau nomor telepon. */
export type ChatContext = {
  lang: Lang;
  now: number;
  soldOut: string[];
  cartCount: number;
  member: { stamps: number; rewards: number } | null;
  orders: { no: number; status: "unpaid" | "new" | "making" | "ready"; secondsLeft: number; where: string }[];
};

export type ChatApiReply = { mode: "ai"; reply: ChatReply; model: string } | { mode: "unavailable"; reason: "no_key" | "busy" | "rate_limit" };
