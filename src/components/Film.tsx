"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Icon } from "./Icon";
import { useHref, useT } from "./Lang";
import { Film as Engine, sceneStart, TIMELINE, TOTAL } from "@/film/engine";
import type { FilmState } from "@/film/engine";
import { glideTo, registerFilm } from "@/lib/nav";
import "./film.css";

type Chapter = { id: string; label: [string, string]; title: [string, string]; body: [string, string]; facts: { k: [string, string]; v: [string, string]; live?: "dose" | "time" | "yield" }[] };

const CHAPTERS: Chapter[] = [
  {
    id: "biji",
    label: ["Biji", "Beans"],
    title: ["Mulai dari biji yang tepat.", "It starts with the right beans."],
    body: [
      "Arabika Gayo dan Flores Bajawa, disangrai medium di Jakarta, lalu diistirahatkan tujuh hari sebelum masuk ke penggiling.",
      "Arabica from Gayo and Flores Bajawa, roasted medium in Jakarta, then rested for seven days before it reaches the grinder.",
    ],
    facts: [
      { k: ["Asal", "Origin"], v: ["Aceh Tengah & Ngada", "Central Aceh & Ngada"] },
      { k: ["Ketinggian", "Altitude"], v: ["1.300–1.700 mdpl", "1,300–1,700 masl"] },
      { k: ["Sangrai", "Roast"], v: ["Medium", "Medium"] },
    ],
  },
  {
    id: "giling",
    label: ["Giling", "Grind"],
    title: ["Digiling saat Anda memesan.", "Ground the moment you order."],
    body: [
      "Aroma kopi menguap dalam hitungan menit setelah digiling. Jadi penggiling kami baru berputar ketika pesanan Anda masuk.",
      "Coffee loses its aroma within minutes of grinding. So our grinder only spins once your order comes in.",
    ],
    facts: [
      { k: ["Dosis", "Dose"], v: ["18,0 g", "18.0 g"], live: "dose" },
      { k: ["Gilingan", "Grind size"], v: ["Halus", "Fine"] },
    ],
  },
  {
    id: "padat",
    label: ["Padatkan", "Tamp"],
    title: ["Satu tekanan, rata.", "One press, dead level."],
    body: [
      "Bubuk diratakan lalu dipadatkan sekali dengan tekanan sekitar 15 kilogram, supaya air melewati kopi secara merata.",
      "The grounds are levelled, then tamped once with about 15 kilograms of force so water passes through the coffee evenly.",
    ],
    facts: [
      { k: ["Tekanan", "Force"], v: ["± 15 kg", "≈ 15 kg"] },
      { k: ["Permukaan", "Surface"], v: ["Rata, tanpa retak", "Level, no cracks"] },
    ],
  },
  {
    id: "seduh",
    label: ["Seduh", "Brew"],
    title: ["27 detik yang menentukan.", "The 27 seconds that matter."],
    body: [
      "Air 93 derajat didorong pompa 9 bar melewati 18 gram kopi. Hasilnya 36 gram espresso dengan crema keemasan.",
      "Water at 93 degrees is pushed at 9 bar through 18 grams of coffee. Out come 36 grams of espresso under golden crema.",
    ],
    facts: [
      { k: ["Waktu", "Time"], v: ["27 dtk", "27 s"], live: "time" },
      { k: ["Hasil", "Yield"], v: ["36 g", "36 g"], live: "yield" },
      { k: ["Tekanan", "Pressure"], v: ["9 bar", "9 bar"] },
      { k: ["Suhu air", "Water"], v: ["93°C", "93°C"] },
    ],
  },
  {
    id: "tuang",
    label: ["Tuang", "Pour"],
    title: ["Susu, lalu sedikit gambar.", "Milk, then a little drawing."],
    body: [
      "Susu segar dipanaskan sampai 60–65 derajat hingga teksturnya seperti cat basah, lalu dituang perlahan membentuk tulip.",
      "Fresh milk is steamed to 60–65 degrees until it moves like wet paint, then poured slowly into a tulip.",
    ],
    facts: [
      { k: ["Suhu susu", "Milk"], v: ["60–65°C", "60–65°C"] },
      { k: ["Pola", "Pattern"], v: ["Tulip", "Tulip"] },
    ],
  },
];

/**
 * Dijalankan saat HTML dibaca, sebelum hidrasi: pada kunjungan baru ke beranda, header langsung
 * transparan di atas foto pembuka. Saat muat ulang atau kembali, posisi scroll dipulihkan browser,
 * jadi keadaan header diserahkan ke mesin film.
 */
const HERO_BOOT = `try{var n=performance.getEntriesByType("navigation")[0];if((!n||n.type==="navigate")&&!matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.dataset.film="hero"}catch(e){}`;

export function Film() {
  const t = useT();
  const href = useHref();
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const live = useRef<Record<string, HTMLElement | null>>({});
  const en = t("id", "en") === "en";

  useEffect(() => {
    const root = document.documentElement;
    if (!section.current || !stage.current || !canvas.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const sectionEl = section.current;
    const stageEl = stage.current;
    let lastChapter = "";
    let lastHeader = "";

    const onState = (state: FilmState) => {
      const style = stageEl.style;
      style.setProperty("--m", state.morph.toFixed(3));
      style.setProperty("--wx", `${state.window.x.toFixed(1)}px`);
      style.setProperty("--wy", `${state.window.y.toFixed(1)}px`);
      style.setProperty("--ww", `${state.window.w.toFixed(1)}px`);
      style.setProperty("--wh", `${state.window.h.toFixed(1)}px`);
      style.setProperty("--p", (state.p / TOTAL).toFixed(4));
      style.setProperty("--hero", state.hero.toFixed(3));
      if (stageEl.dataset.layout !== state.layout) stageEl.dataset.layout = state.layout;

      let chapter: string;
      if (state.scene === 0) chapter = state.t < 0.3 ? "hero" : state.t > 0.8 ? "1" : "none";
      else if (state.scene === TIMELINE.length - 1 && state.t > 0.84) chapter = "end";
      else chapter = String(state.scene);
      if (chapter !== lastChapter) {
        lastChapter = chapter;
        stageEl.dataset.chapter = chapter;
      }

      const header = state.past ? "" : state.scene === 0 && state.morph < 0.55 ? "hero" : "story";
      if (header !== lastHeader) {
        lastHeader = header;
        if (header) root.dataset.film = header;
        else delete root.dataset.film;
      }

      const refs = live.current;
      if (state.scene === 2 && refs.dose) refs.dose.textContent = `${(Math.min(1, state.t / 0.86) * 18).toFixed(1).replace(".", en ? "." : ",")} g`;
      if (state.scene === 4) {
        const brew = Math.min(1, state.t / 0.9);
        if (refs.time) refs.time.textContent = `${Math.round(brew * 27)} ${en ? "s" : "dtk"}`;
        if (refs.yield) refs.yield.textContent = `${Math.round(brew * 36)} g`;
      }
    };

    const film = new Engine({
      canvas: canvas.current,
      stage: stageEl,
      section: sectionEl,
      onState,
      onFirstDraw: () => {
        sectionEl.dataset.drawn = "true";
      },
    });
    engine.current = film;
    const unregister = registerFilm(film);
    return () => {
      unregister();
      film.destroy();
      engine.current = null;
      delete root.dataset.film;
    };
  }, [en]);

  const jump = (index: number) => {
    const film = engine.current;
    if (!film) return;
    glideTo(film.scrollFor(sceneStart(index) + (index === 0 ? 0 : 0.12)));
  };

  const skip = () => {
    const next = document.getElementById("hari-ini");
    if (next) glideTo(next);
  };

  return (
    <section className="film" id="top" ref={section} aria-label={t("Dari biji sampai cangkir", "From bean to cup")}>
      {/* Header langsung dalam keadaan pembuka sejak cat pertama, sebelum mesin film menyala. */}
      <script dangerouslySetInnerHTML={{ __html: HERO_BOOT }} />
      <div className="film-stage" ref={stage} data-chapter="hero" data-layout="split">
        <picture>
          <source media="(orientation: portrait)" srcSet="/film/hero-sm.webp" />
          <img className="film-poster" src="/film/hero-lg.webp" alt="" fetchPriority="high" decoding="async" />
        </picture>
        <canvas className="film-canvas" ref={canvas} aria-hidden="true" />
        <div className="film-shade" aria-hidden="true" />

        <div className="film-ui" data-film-ui>
          <div className="hero-copy">
            <p className="hero-eyebrow mono">ADFA Cafe · Kebayoran Baru, Jakarta Selatan</p>
            <h1 className="display hero-title">{t("Diseduh pelan, disajikan cepat.", "Brewed slowly, served quickly.")}</h1>
            <p className="hero-sub">
              {t(
                "Espresso dari biji Nusantara, dapur yang memasak setelah dipesan, dan pesanan yang bisa Anda lacak dari meja.",
                "Espresso from Indonesian beans, a kitchen that cooks to order, and orders you can track from your table.",
              )}
            </p>
            <div className="hero-cta">
              <Link className="btn btn-light" href={href("/menu")}>
                {t("Lihat menu", "See the menu")} <Icon name="arrow" />
              </Link>
              <Link className="btn btn-glass" href={href("/reservasi")}>
                {t("Reservasi meja", "Book a table")}
              </Link>
            </div>
          </div>
          <button className="scroll-cue" type="button" onClick={() => jump(1)}>
            <span className="scroll-cue-line" aria-hidden="true" />
            {t("Gulir untuk melihat secangkir kopi dibuat", "Scroll to watch a cup being made")}
          </button>

          <div className="chapters">
            {CHAPTERS.map((chapter, index) => (
              <article className="chapter" key={chapter.id} data-index={index + 1}>
                <p className="chapter-no mono">
                  <span>0{index + 1}</span> {t(chapter.label[0], chapter.label[1])}
                </p>
                <h2 className="display chapter-title">{t(chapter.title[0], chapter.title[1])}</h2>
                <p className="chapter-body">{t(chapter.body[0], chapter.body[1])}</p>
                <dl className="facts">
                  {chapter.facts.map((fact) => (
                    <div key={fact.k[0]}>
                      <dt>{t(fact.k[0], fact.k[1])}</dt>
                      <dd
                        className="mono"
                        ref={
                          fact.live
                            ? (element) => {
                                live.current[fact.live!] = element;
                              }
                            : undefined
                        }
                      >
                        {t(fact.v[0], fact.v[1])}
                      </dd>
                    </div>
                  ))}
                </dl>
                <img className="chapter-still" src={`/film/${chapter.id}-lg.webp`} alt="" loading="lazy" decoding="async" width={1080} height={1080} />
              </article>
            ))}
            <article className="chapter chapter-end" data-index="end">
              <p className="chapter-no mono">
                <span>✓</span> {t("Siap disajikan", "Ready to serve")}
              </p>
              <h2 className="display chapter-title">{t("Cangkir Anda sudah siap.", "Your cup is ready.")}</h2>
              <p className="chapter-body">
                {t("Pesan dari meja lewat ponsel, atau pesan dulu dan ambil saat tiba. Dapur langsung menerimanya.", "Order from your table on your phone, or order ahead and pick it up when you arrive. The kitchen gets it straight away.")}
              </p>
              <div className="hero-cta">
                <Link className="btn btn-primary" href={href("/menu")}>
                  {t("Pesan sekarang", "Order now")} <Icon name="arrow" />
                </Link>
                <button className="btn btn-ghost" type="button" onClick={skip}>
                  {t("Lanjut ke bawah", "Keep scrolling")}
                </button>
              </div>
            </article>
          </div>

          <div className="film-rail" aria-hidden="true">
            {CHAPTERS.map((chapter, index) => (
              <button key={chapter.id} type="button" tabIndex={-1} data-index={index + 1} onClick={() => jump(index + 1)}>
                <i />
                <span className="mono">0{index + 1}</span>
              </button>
            ))}
          </div>
          <button className="film-skip" type="button" onClick={skip} aria-label={t("Lewati cerita", "Skip the story")}>
            <span>
              {t("Lewati", "Skip")}
              <span className="skip-more">{t(" cerita", " the story")}</span>
            </span>
            <Icon name="down" width={16} height={16} />
          </button>
        </div>
      </div>
      <noscript>
        <style>{`.film{height:auto!important}.film-stage{position:relative!important;height:auto!important}.film-ui{position:relative!important;height:auto!important}`}</style>
      </noscript>
    </section>
  );
}
