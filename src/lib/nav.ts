"use client";

/**
 * Pindah ke bagian lain di halaman yang sama. Jarak dekat digulir halus seperti biasa;
 * jarak jauh (misalnya melewati film pembuka) memakai tirai sekejap lalu langsung tiba,
 * supaya pengunjung tidak menunggu film berputar hanya untuk membuka menu.
 */
export function glideTo(target: Element | number) {
  const header = document.querySelector<HTMLElement>("[data-site-header]");
  const offset = (header?.offsetHeight || 64) + 12;
  const top = typeof target === "number" ? target : Math.max(0, target.getBoundingClientRect().top + window.scrollY - offset);
  const distance = Math.abs(top - window.scrollY);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (distance < window.innerHeight * 1.4 && !reduced) {
    window.scrollTo({ top, behavior: "smooth" });
    return;
  }
  const veil = document.getElementById("veil");
  if (!veil || reduced) {
    window.scrollTo({ top, behavior: "instant" as ScrollBehavior });
    return;
  }
  veil.classList.add("on");
  window.setTimeout(() => {
    window.scrollTo({ top, behavior: "instant" as ScrollBehavior });
    requestAnimationFrame(() => requestAnimationFrame(() => veil.classList.remove("on")));
  }, 210);
}

/** Menangani klik pada tautan "#bagian" atau "/#bagian" di halaman yang sedang dibuka. */
export function handleAnchorClick(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!link || link.target === "_blank") return;
  const url = new URL(link.href, location.href);
  if (url.origin !== location.origin || url.pathname.replace(/\/$/, "") !== location.pathname.replace(/\/$/, "") || !url.hash) return;
  const id = decodeURIComponent(url.hash.slice(1));
  event.preventDefault();
  if (id === "top") {
    glideTo(0);
    history.replaceState(history.state, "", url.pathname);
    return;
  }
  const element = document.getElementById(id);
  if (!element) return;
  glideTo(element);
  history.replaceState(history.state, "", url.hash);
}
