"use client";

import { useEffect, useRef } from "react";
import type { CSSProperties, ElementType, ReactNode } from "react";

/** Memunculkan isi dengan halus saat masuk layar. Tanpa JavaScript isinya tetap terlihat. */
export function Reveal({ as, delay = 0, className = "", children, ...rest }: { as?: ElementType; delay?: number; className?: string; children: ReactNode; id?: string; style?: CSSProperties }) {
  const Tag: ElementType = as || "div";
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          element.dataset.in = "true";
          observer.disconnect();
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <Tag ref={ref} className={`reveal ${className}`} {...rest} style={{ ...(rest.style || {}), ["--d" as string]: `${delay}s` }}>
      {children}
    </Tag>
  );
}
