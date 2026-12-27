import type { ReactNode } from "react";

/** Tiap pindah halaman, isi baru muncul dengan halus. */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="page">{children}</div>;
}
