"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};

/** Alamat dasar situs ini, untuk isi kode QR. Kosong selama halaman masih versi server. */
export function useOrigin(): string {
  return useSyncExternalStore(
    never,
    () => location.origin,
    () => "",
  );
}
