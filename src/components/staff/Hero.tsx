"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "../Lang";
import { rupiah } from "@/lib/i18n";

/** Angka yang bergerak ke nilai barunya, supaya uang yang baru masuk terlihat. */
function useRolling(value: number): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    if (!start || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      from.current = value;
      setShown(value);
      return;
    }
    const began = performance.now();
    let frame = 0;
    const step = (at: number) => {
      const part = Math.min(1, (at - began) / 900);
      from.current = Math.round(start + (value - start) * (1 - (1 - part) ** 3));
      setShown(from.current);
      if (part < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return shown;
}

/** Omzet besar di atas dashboard dan di panggung demo. */
export function Hero({ revenue, live }: { revenue: number; live: boolean }) {
  const t = useT();
  const shown = useRolling(revenue);
  const [bump, setBump] = useState(0);
  const last = useRef(revenue);
  const ready = useRef(false);
  // Hanya kenaikan kecil dari pesanan baru yang diumumkan, bukan pergantian rentang tanggal.
  useEffect(() => {
    const gain = revenue - last.current;
    last.current = revenue;
    const first = !ready.current;
    ready.current = live;
    if (first || !live || gain <= 0 || gain > 2_000_000 || gain === revenue) return;
    setBump(gain);
    const timer = window.setTimeout(() => setBump(0), 3200);
    return () => window.clearTimeout(timer);
  }, [revenue, live]);
  return (
    <p className="kpi-value">
      {rupiah(shown)}
      {bump > 0 && (
        <span className="kpi-bump num" key={revenue} aria-label={t(`Bertambah ${rupiah(bump)}`, `Up ${rupiah(bump)}`)}>
          +{rupiah(bump)}
        </span>
      )}
    </p>
  );
}
