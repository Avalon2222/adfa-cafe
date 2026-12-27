"use client";

import { useRef } from "react";
import type { ReactNode } from "react";
import { useT } from "../Lang";
import { useLayer } from "@/lib/layer";

/** Kerangka jendela di layar staf: latar gelap, tombol Esc, dan fokusnya diurus di satu tempat. */
export function Modal({ label, onClose, className = "", children }: { label: string; onClose: () => void; className?: string; children: ReactNode }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  useLayer(ref, onClose);
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={label} ref={ref}>
      <button className="modal-scrim" type="button" tabIndex={-1} aria-label={t("Tutup", "Close")} onClick={onClose} />
      <div className={`modal-box ${className}`}>{children}</div>
    </div>
  );
}
