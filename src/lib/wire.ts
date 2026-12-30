import type { Action, Fail, Patch } from "./room.ts";

/** Bentuk pesan antara peramban dan server langsung (folder live/). Dipakai kedua sisi supaya tidak pernah berbeda. */
export const PROTOCOL = 1;

export type Screen = "situs" | "bayar" | "kasir" | "dapur" | "dashboard" | "layar" | "demo";
export const SCREENS: Screen[] = ["situs", "bayar", "kasir", "dapur", "dashboard", "layar", "demo"];
/** Layar milik kafe. Sisanya HP pembeli. */
export const STAFF_SCREENS: Screen[] = ["kasir", "dapur", "dashboard", "layar", "demo"];
/** Layar yang punya tombol untuk memajukan pesanan. Selama salah satunya dibuka, dapur menunggu orang. */
export const HAND_SCREENS: Screen[] = ["kasir", "dapur", "demo"];

export type Hello = { t: "hi"; v: number; screen: Screen; device: string; table: string; watch: string; on: boolean; frame: boolean };
export type FromClient = Hello | { t: "act"; i: string; a: Action } | { t: "on"; on: boolean } | { t: "sync" };

export type Guest = { table: string; screen: Screen; frame: boolean };
export type Peers = { screens: Screen[]; guests: Guest[]; hands: boolean };

export type Ack = { ok: boolean; error?: Fail | "offline" | "busy"; order?: string; payment?: string; amount?: number; items?: string[] };
export type FromServer =
  | { t: "snap"; v: number; now: number; p: Patch; peers: Peers; reset?: boolean }
  | { t: "patch"; now: number; p: Patch }
  | ({ t: "ack"; i: string } & Ack)
  | ({ t: "peers" } & Peers);
