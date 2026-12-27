"use client";

import { useSyncExternalStore } from "react";

/** Keadaan tampilan yang dipakai lintas komponen: produk yang dibuka, laci keranjang, chat, dan pesan singkat. */
export type Toast = { id: number; text: string; tone: "ok" | "info" | "warn" };
type Ui = { product: string | null; cart: boolean; cartStep: "cart" | "details" | "pay"; chat: boolean; toast: Toast | null };

let ui: Ui = { product: null, cart: false, cartStep: "cart", chat: false, toast: null };
const INITIAL = ui;
const listeners = new Set<() => void>();
let toastTimer = 0;

function set(patch: Partial<Ui>) {
  ui = { ...ui, ...patch };
  for (const listener of listeners) listener();
}

export function useUi(): Ui {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => ui,
    () => INITIAL,
  );
}

/**
 * Lapisan penuh (produk, keranjang) menambah satu entri riwayat, supaya tombol Kembali di
 * ponsel menutup lapisan itu, bukan meninggalkan halaman.
 */
function pushLayer(name: string) {
  if (typeof window === "undefined") return;
  if (!(history.state && history.state.layer)) history.pushState({ ...(history.state || {}), layer: name }, "");
}

function popLayer() {
  if (typeof window !== "undefined" && history.state && history.state.layer) history.back();
}

if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    if (ui.product || ui.cart) set({ product: null, cart: false });
  });
}

export function openProduct(id: string) {
  pushLayer("product");
  set({ product: id, cart: false });
}

export function closeProduct() {
  if (!ui.product) return;
  set({ product: null });
  popLayer();
}

export function openCart(step: Ui["cartStep"] = "cart") {
  pushLayer("cart");
  set({ cart: true, cartStep: step, product: null, chat: false });
}

export function closeCart() {
  if (!ui.cart) return;
  set({ cart: false });
  popLayer();
}

/** Menutup keranjang tanpa mundur di riwayat, dipakai tepat sebelum pindah halaman. */
export function dismissCart() {
  set({ cart: false, cartStep: "cart" });
}

export function setCartStep(step: Ui["cartStep"]) {
  set({ cartStep: step });
}

export function setChat(open: boolean) {
  set({ chat: open });
}

export function toast(text: string, tone: Toast["tone"] = "ok") {
  window.clearTimeout(toastTimer);
  set({ toast: { id: Date.now(), text, tone } });
  toastTimer = window.setTimeout(() => set({ toast: null }), 2600);
}
