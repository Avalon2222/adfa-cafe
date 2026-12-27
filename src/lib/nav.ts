"use client";

/**
 * Pindah ke bagian lain di halaman yang sama dengan guliran halus yang singkat. Bagian yang jauh
 * tidak dilewati satu per satu: hanya awal dan akhir perjalanannya yang digulir. Film pembuka tidak
 * pernah diputar ulang: klik logo dari bawah menggulir naik lalu langsung tiba di layar pembuka.
 */

/** Kendali atas film pembuka, didaftarkan oleh komponennya selama beranda terbuka. */
export type FilmPilot = {
  range(): { start: number; end: number };
  hold(scroll?: number): void;
  release(): void;
};

let film: FilmPilot | null = null;
let stop: (() => void) | null = null;

export function registerFilm(pilot: FilmPilot): () => void {
  film = pilot;
  return () => {
    stop?.();
    if (film === pilot) film = null;
  };
}

const jump = (top: number) => window.scrollTo({ top, behavior: "instant" as ScrollBehavior });

/** Mulai dan berhenti pelan, tanpa hentakan di kedua ujungnya. */
const ease = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);

function limit(top: number): number {
  return Math.min(Math.max(0, top), Math.max(0, document.documentElement.scrollHeight - window.innerHeight));
}

/** Tujuan dalam piksel halaman. Bagian yang memenuhi layar rata dengan tepi atas, yang lain di bawah header. */
function topOf(target: Element | number): number {
  if (typeof target === "number") return limit(target);
  const header = document.querySelector<HTMLElement>("[data-site-header]");
  const offset = target.hasAttribute("data-full") ? 0 : (header?.offsetHeight || 64) + 12;
  return limit(target.getBoundingClientRect().top + window.scrollY - offset);
}

/** Menggulir dari satu titik ke titik lain. Berhenti kalau pengunjung ikut menggulir. */
function travel(from: number, aim: () => number, done: (finished: boolean) => void) {
  const screen = window.innerHeight;
  let to = aim();
  const direction = Math.sign(to - from) || 1;
  const distance = Math.abs(to - from);
  // Paling jauh 2,6 layar yang benar-benar digulir. Sisanya dilompati saat lajunya paling cepat.
  const head = 1.1 * screen;
  const tail = 1.5 * screen;
  const cut = distance > (head + tail) * 1.2;
  const length = cut ? head + tail : distance;
  const duration = Math.min(1000, 420 + 230 * (length / screen));
  let start = 0;
  let raf = 0;

  const events = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
  const finish = (finished: boolean) => {
    cancelAnimationFrame(raf);
    for (const name of events) window.removeEventListener(name, interrupt, true);
    stop = null;
    done(finished);
  };
  const interrupt = () => finish(false);
  const step = (now: number) => {
    if (!start) start = now;
    const x = Math.min(1, (now - start) / duration);
    // Gambar yang baru dimuat bisa menggeser tujuan, jadi letaknya dibaca ulang di bagian akhir.
    if (x > 0.5) to = aim();
    const gone = ease(x) * length;
    if (x >= 1) jump(to);
    else if (!cut) jump(from + (to - from) * ease(x));
    else jump(gone < head ? from + direction * gone : to - direction * (length - gone));
    if (x >= 1) finish(true);
    else raf = requestAnimationFrame(step);
  };

  for (const name of events) window.addEventListener(name, interrupt, { capture: true, passive: true });
  stop = () => finish(false);
  raf = requestAnimationFrame(step);
}

export function glideTo(target: Element | number) {
  stop?.();
  const aim = () => topOf(target);
  const from = window.scrollY;
  const to = aim();
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    jump(to);
    return;
  }
  if (Math.abs(to - from) < 2) return;

  const pilot = film;
  const { start, end } = pilot?.range() ?? { start: 0, end: 0 };
  const fromFilm = Boolean(pilot) && from < end - 1;
  const toFilm = Boolean(pilot) && to < end - 1;
  if (!pilot || (!fromFilm && !toFilm)) {
    travel(from, aim, () => {});
    return;
  }

  if (fromFilm && toFilm) {
    // Satu bab ke bab sebelahnya tetap diputar. Lebih jauh dari itu, gambarnya langsung melebur ke tujuan.
    if (Math.abs(to - from) <= window.innerHeight * (to > start + 1 ? 1.6 : 0.9)) {
      travel(from, aim, () => {});
      return;
    }
    pilot.hold(to);
    jump(to);
    pilot.release();
    return;
  }

  if (toFilm) {
    // Naik dari bawah film: panggung yang masuk layar sudah berisi gambar tujuan, lalu disambung diam-diam.
    pilot.hold(to);
    travel(
      from,
      () => end,
      (finished) => {
        if (finished) jump(to);
        pilot.release();
      },
    );
    return;
  }

  // Turun dari dalam film: gambarnya ditahan, dan panggungnya langsung digulir keluar layar.
  pilot.hold();
  jump(end);
  travel(end, aim, () => pilot.release());
}

/** Fokus ikut pindah ke tujuan, supaya tombol Tab dan pembaca layar melanjutkan dari sana. */
function focusOn(element: HTMLElement) {
  if (!element.hasAttribute("tabindex")) element.setAttribute("tabindex", "-1");
  element.focus({ preventScroll: true });
}

/**
 * Menangani klik pada tautan ke halaman yang sedang dibuka: "/#ruang" menggulir ke bagiannya, dan
 * tautan ke halaman ini sendiri (logo di beranda, "Menu" di halaman menu) menggulir ke paling atas.
 * Dipasang di fase capture, karena tautan Next lebih dulu membatalkan klik di fase bubble.
 */
export function handleAnchorClick(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
  const url = new URL(link.href, location.href);
  const plain = (path: string) => path.replace(/\/$/, "");
  if (url.origin !== location.origin || plain(url.pathname) !== plain(location.pathname) || url.search) return;
  const id = decodeURIComponent(url.hash.slice(1));
  if (!id || id === "top") {
    event.preventDefault();
    glideTo(0);
    if (location.hash) history.replaceState(history.state, "", url.pathname + location.search);
    return;
  }
  const element = document.getElementById(id);
  if (!element) return;
  event.preventDefault();
  glideTo(element);
  focusOn(element);
  history.replaceState(history.state, "", location.search + url.hash);
}
