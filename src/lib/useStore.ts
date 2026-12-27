"use client";

import { useEffect, useSyncExternalStore } from "react";
import { emptyState, revive, STORAGE_KEY, tick } from "./store";
import type { State } from "./store";
import { atWib, hoursFor, wib } from "./time";

/**
 * Penyimpanan di sisi browser. Datanya ada di localStorage perangkat pengunjung, jadi situs,
 * kasir, dapur, dan dashboard yang dibuka di tab lain langsung ikut berubah lewat event "storage".
 */
const SERVER_STATE: State = emptyState();
let state: State = SERVER_STATE;
let loaded = false;
let started = false;
let staffPages = 0;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function persist(next: State) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Mode privat atau penyimpanan penuh: situs tetap jalan, hanya tidak tersimpan.
  }
}

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    raw = null;
  }
  state = revive(raw);
  const now = wib(Date.now());
  const opening = atWib(now.key, 0, hoursFor(now.weekday).open);
  if (wib(state.shift.openedAt || 0).key !== now.key) state = { ...state, shift: { ...state.shift, openedAt: opening } };
  state = tick(state, Date.now());

  // Pendengar dan detaknya cukup dipasang sekali, juga setelah demo dimulai ulang.
  if (started) return;
  started = true;
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY) return;
    state = revive(event.newValue);
    emit();
  });
  window.setInterval(() => {
    if (document.visibilityState !== "visible") return;
    update((current) => tick(current, Date.now(), staffPages > 0));
  }, 1000);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  load();
  return () => {
    listeners.delete(listener);
  };
}

/** Mengubah data dengan fungsi murni dari store.ts, menyimpannya, lalu memberi tahu semua komponen. */
export function update(change: (current: State) => State): State {
  load();
  const next = change(state);
  if (next === state) return state;
  state = next;
  persist(next);
  emit();
  return next;
}

export function getState(): State {
  load();
  return state;
}

/** Seluruh data. `ready` bernilai false selama halaman masih versi server. */
export function useStore(): State {
  return useSyncExternalStore(subscribe, () => state, () => SERVER_STATE);
}

/** Dipasang di halaman kasir, dapur, dan dashboard: simulasi pesanan hanya jalan selagi salah satunya terbuka. */
export function useStaffPage() {
  useEffect(() => {
    staffPages += 1;
    return () => {
      staffPages -= 1;
    };
  }, []);
}

export function resetDemo() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem("adfa-cafe:chat");
  } catch {
    // diabaikan
  }
  loaded = false;
  state = SERVER_STATE;
  load();
  emit();
}
