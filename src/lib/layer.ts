"use client";

import { useEffect, useRef } from "react";
import type { RefObject } from "react";

let locks = 0;

/** Menghentikan guliran halaman di belakang lapisan, tanpa membuat isinya bergeser selebar scrollbar. */
function lockScroll(): () => void {
  const root = document.documentElement;
  if (locks++ === 0) {
    const bar = window.innerWidth - root.clientWidth;
    root.style.setProperty("--scrollbar", `${bar}px`);
    root.style.overflow = "hidden";
  }
  return () => {
    if (--locks > 0) return;
    root.style.overflow = "";
    root.style.removeProperty("--scrollbar");
  };
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Perilaku bersama untuk semua lapisan (produk, keranjang, jendela di kasir): halaman di belakangnya
 * tidak ikut bergulir, Esc menutup, Tab berputar di dalamnya, dan fokus kembali ke tempat semula.
 */
export function useLayer(ref: RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const layer = ref.current;
    if (!layer) return;
    const before = document.activeElement as HTMLElement | null;
    const unlock = lockScroll();
    if (!layer.contains(document.activeElement)) {
      layer.setAttribute("tabindex", "-1");
      layer.focus({ preventScroll: true });
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        close.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = [...layer.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => element.offsetParent !== null);
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const now = document.activeElement;
      if (event.shiftKey ? now === first || now === layer || !layer.contains(now) : now === last || !layer.contains(now)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      unlock();
      if (before?.isConnected && before !== document.body) before.focus({ preventScroll: true });
    };
  }, [ref]);
}
