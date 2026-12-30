"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./Icon";
import { useHref, useLang, useT } from "./Lang";
import { Qr } from "./Qr";
import { Reveal } from "./Reveal";
import { TABLES } from "@/content/floor";
import { BEANS, MENU, itemById } from "@/content/menu";
import type { Item, Profile } from "@/content/menu";
import { site } from "@/content/site";
import { ringkas, rupiah } from "@/lib/i18n";
import { glideTo } from "@/lib/nav";
import { dayOrdersUntil } from "@/lib/seed";
import { tableLink } from "@/lib/session";
import { salesOn, summarize, topItems } from "@/lib/stats";
import { addToCart, busyTables, tableFree } from "@/lib/store";
import { dayName, hm, hoursFor, openState, pad, wib } from "@/lib/time";
import { openProduct, toast } from "@/lib/ui";
import { update, useLive, useStore } from "@/lib/useStore";
import { useOrigin } from "@/lib/useOrigin";

/** Waktu sekarang, baru terisi setelah halaman hidup di browser. */
function useNow(every = 30_000): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), every);
    return () => window.clearInterval(timer);
  }, [every]);
  return now;
}

// ---------- Hari ini ----------

export function Today() {
  const lang = useLang();
  const t = useT();
  const href = useHref();
  const store = useStore();
  const now = useNow();
  const clockNow = now ? wib(now) : null;
  const state = now ? openState(now) : null;

  const figures = useMemo(() => {
    if (!now || !clockNow || !state) return null;
    // Antrean: pesanan contoh delapan menit terakhir ditambah pesanan yang masih berjalan di sesi demo ini.
    const seeded = state.open ? dayOrdersUntil(clockNow.key, now).filter((order) => now - order.at < 8 * 60_000).length : 0;
    const queue = seeded + store.open;
    const slot = `${pad(clockNow.hour)}:${clockNow.minute < 30 ? "00" : "30"}`;
    const busy = busyTables(store, clockNow.key);
    const free = state.open ? TABLES.filter((table) => tableFree(busy, table.id, slot)).length : 0;
    return { queue, wait: Math.min(25, 4 + queue * 2), free };
  }, [now, clockNow?.key, clockNow?.minute, state?.open, store.open, store.reservations]); // eslint-disable-line react-hooks/exhaustive-deps

  const status = !state
    ? ""
    : state.open
      ? state.closingSoon
        ? t(`Segera tutup pukul ${hm(state.closesAt, "id")}`, `Closing soon, at ${hm(state.closesAt, "en")}`)
        : t(`Buka sampai ${hm(state.closesAt, "id")}`, `Open until ${hm(state.closesAt, "en")}`)
      : t(`Buka lagi ${state.opensToday ? "hari ini" : "besok"} pukul ${hm(state.opensAt, "id")}`, `Opens ${state.opensToday ? "today" : "tomorrow"} at ${hm(state.opensAt, "en")}`);

  return (
    <section id="hari-ini" className="today">
      <div className="wrap">
        <Reveal className="today-head">
          <p className="eyebrow">{clockNow ? t(`${dayName(clockNow.weekday, "id")}, pukul ${hm(clockNow.minutes, "id")} WIB`, `${dayName(clockNow.weekday, "en")}, ${hm(clockNow.minutes, "en")} Jakarta time`) : t("Hari ini", "Today")}</p>
          <h2 className="h2">{t("Sekarang di ADFA Cafe", "Right now at ADFA Cafe")}</h2>
        </Reveal>
        <Reveal className="today-grid" delay={0.08}>
          <div className="today-cell today-status" data-open={state ? state.open : undefined}>
            <span className="today-k">
              <i className={`dot ${state?.open ? "dot-live" : ""}`} /> {state ? (state.open ? t("Buka", "Open") : t("Tutup", "Closed")) : "…"}
            </span>
            <b>{status || "…"}</b>
            <small>{t("Sen–Jum 07.00–22.00 · Sab–Min 08.00–23.00", "Mon–Fri 07:00–22:00 · Sat–Sun 08:00–23:00")}</small>
          </div>
          <div className="today-cell">
            <span className="today-k">{t("Antrean bar & dapur", "Bar & kitchen queue")}</span>
            <b className="num">{figures ? (state?.open ? t(`${figures.queue} pesanan`, `${figures.queue} ${figures.queue === 1 ? "order" : "orders"}`) : "–") : "…"}</b>
            <small>{figures && state?.open ? t(`Pesanan baru siap ± ${figures.wait} menit`, `A new order takes about ${figures.wait} min`) : t("Dihitung saat kafe buka", "Counted while we're open")}</small>
          </div>
          <div className="today-cell">
            <span className="today-k">{t("Meja kosong", "Free tables")}</span>
            <b className="num">{figures ? (state?.open ? t(`${figures.free} dari ${TABLES.length}`, `${figures.free} of ${TABLES.length}`) : "–") : "…"}</b>
            <small>
              <Link className="link" href={href("/reservasi")}>
                {t("Lihat denah dan pesan meja", "See the plan and book")}
              </Link>
            </small>
          </div>
          <div className="today-cell">
            <span className="today-k">{t("Di penggiling hari ini", "In the grinder today")}</span>
            <b>Gayo × Flores Bajawa</b>
            <small>{t("Cokelat hitam, gula aren, sedikit vanila", "Dark chocolate, palm sugar, a hint of vanilla")}</small>
          </div>
        </Reveal>
        <Reveal className="today-cta" delay={0.14}>
          <Link className="btn btn-primary" href={href("/menu")}>
            <Icon name="cup" /> {t("Pesan dari meja", "Order from your table")}
          </Link>
          <Link className="btn btn-ghost" href={href("/menu")}>
            <Icon name="bag" /> {t("Pesan, ambil sendiri", "Order for pick-up")}
          </Link>
          <Link className="btn btn-ghost" href={href("/reservasi")}>
            <Icon name="calendar" /> {t("Reservasi meja", "Book a table")}
          </Link>
        </Reveal>
      </div>
    </section>
  );
}

// ---------- Paling sering dipesan ----------

const PICKS = ["kopi-susu-aren", "v60", "cappuccino", "matcha-latte", "nasi-goreng", "croissant", "basque-cheesecake", "affogato"];

export function Signatures() {
  const lang = useLang();
  const t = useT();
  const href = useHref();
  const store = useStore();
  const rail = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState<"start" | "middle" | "end">("start");
  const items = PICKS.map((id) => itemById(id)!).filter(Boolean);

  useEffect(() => {
    const element = rail.current;
    if (!element) return;
    const onScroll = () => {
      const max = element.scrollWidth - element.clientWidth;
      setEdge(element.scrollLeft < 8 ? "start" : element.scrollLeft > max - 8 ? "end" : "middle");
    };
    onScroll();
    element.addEventListener("scroll", onScroll, { passive: true });
    return () => element.removeEventListener("scroll", onScroll);
  }, []);

  const move = (direction: 1 | -1) => {
    const element = rail.current;
    if (!element) return;
    const card = element.querySelector<HTMLElement>(".sig-card");
    element.scrollBy({ left: direction * ((card?.offsetWidth || 300) + 20) * (window.innerWidth > 900 ? 2 : 1), behavior: "smooth" });
  };

  const quickAdd = (item: Item) => {
    if (item.groups.length) return openProduct(item.id);
    update((state) => addToCart(state, item.id, 1));
    toast(t(`${item.name.id} masuk keranjang`, `${item.name.en} added to your cart`));
  };

  return (
    <section className="section sig">
      <div className="wrap sig-head">
        <Reveal className="section-head">
          <p className="eyebrow">{t("Paling sering dipesan", "Most ordered")}</p>
          <h2 className="h2">{t("Delapan nama yang paling sering disebut di kasir.", "Eight names the counter hears most.")}</h2>
        </Reveal>
        <div className="sig-arrows">
          <button className="icon-btn" type="button" onClick={() => move(-1)} disabled={edge === "start"} aria-label={t("Sebelumnya", "Previous")}>
            <Icon name="arrow" style={{ transform: "scaleX(-1)" }} />
          </button>
          <button className="icon-btn" type="button" onClick={() => move(1)} disabled={edge === "end"} aria-label={t("Berikutnya", "Next")}>
            <Icon name="arrow" />
          </button>
        </div>
      </div>
      <div className="sig-rail" ref={rail}>
        {items.map((item, index) => {
          const sold = store.soldOut.includes(item.id);
          return (
            <article className="sig-card" key={item.id} data-sold={sold}>
              <button className="sig-open" type="button" onClick={() => openProduct(item.id)} aria-label={t(`Lihat ${item.name.id}`, `View ${item.name.en}`)}>
                <img src={`/menu/${item.id}.webp`} alt="" width={720} height={720} loading="lazy" decoding="async" />
                <span className="sig-no mono">{pad(index + 1)}</span>
              </button>
              <div className="sig-body">
                <div>
                  <h3>{item.name[lang]}</h3>
                  <p>{item.desc[lang]}</p>
                </div>
                <div className="sig-foot">
                  <span className="num">{rupiah(item.price)}</span>
                  <button className="btn btn-dark btn-sm" type="button" onClick={() => quickAdd(item)} disabled={sold}>
                    {sold ? t("Habis", "Sold out") : t("Tambah", "Add")}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
        <Link className="sig-card sig-more" href={href("/menu")}>
          <span className="display">{t("Lihat 35 menu lengkap", "See all 35 items")}</span>
          <Icon name="arrow" width={26} height={26} />
        </Link>
      </div>
    </section>
  );
}

// ---------- Bantu pilih ----------

const TASTES: { id: Profile; label: [string, string] }[] = [
  { id: "manis", label: ["Manis", "Sweet"] },
  { id: "creamy", label: ["Creamy", "Creamy"] },
  { id: "kuat", label: ["Kuat", "Strong"] },
  { id: "segar", label: ["Segar", "Fresh"] },
];

export function Finder() {
  const lang = useLang();
  const t = useT();
  const [temp, setTemp] = useState<"panas" | "dingin">("dingin");
  const [coffee, setCoffee] = useState(true);
  const [taste, setTaste] = useState<Profile>("manis");

  const results = useMemo(() => {
    return MENU.filter((item) => item.station === "bar")
      .map((item) => {
        const score = (item.temp === temp ? 4 : 0) + (item.coffee === coffee ? 4 : 0) + (item.profile === taste ? 3 : 0) + item.pop.reduce((sum, value) => sum + value, 0) / 40;
        return { item, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((entry) => entry.item);
  }, [temp, coffee, taste]);

  return (
    <section className="section finder">
      <div className="wrap finder-grid">
        <Reveal className="finder-ask">
          <p className="eyebrow">{t("Bantu pilih", "Help me choose")}</p>
          <h2 className="h2">{t("Bingung pesan apa? Jawab tiga hal.", "Not sure what to order? Answer three things.")}</h2>
          <div className="finder-q">
            <span>{t("Sedang ingin yang", "I feel like something")}</span>
            <div className="seg" role="group" aria-label={t("Suhu", "Temperature")}>
              <button type="button" aria-pressed={temp === "dingin"} onClick={() => setTemp("dingin")}>
                {t("Dingin", "Cold")}
              </button>
              <button type="button" aria-pressed={temp === "panas"} onClick={() => setTemp("panas")}>
                {t("Panas", "Hot")}
              </button>
            </div>
          </div>
          <div className="finder-q">
            <span>{t("Dengan atau tanpa kopi", "With or without coffee")}</span>
            <div className="seg" role="group" aria-label={t("Kopi", "Coffee")}>
              <button type="button" aria-pressed={coffee} onClick={() => setCoffee(true)}>
                {t("Kopi", "Coffee")}
              </button>
              <button type="button" aria-pressed={!coffee} onClick={() => setCoffee(false)}>
                {t("Tanpa kopi", "No coffee")}
              </button>
            </div>
          </div>
          <div className="finder-q">
            <span>{t("Rasanya", "The taste")}</span>
            <div className="seg" role="group" aria-label={t("Rasa", "Taste")}>
              {TASTES.map((entry) => (
                <button key={entry.id} type="button" aria-pressed={taste === entry.id} onClick={() => setTaste(entry.id)}>
                  {entry.label[lang === "en" ? 1 : 0]}
                </button>
              ))}
            </div>
          </div>
        </Reveal>
        <Reveal className="finder-out" delay={0.1}>
          <p className="label" aria-live="polite">
            {t("Tiga yang paling cocok", "Your three best matches")}
          </p>
          <ol>
            {results.map((item, index) => (
              <li key={`${item.id}-${index}`} style={{ ["--i" as string]: index }}>
                <button type="button" onClick={() => openProduct(item.id)}>
                  <img src={`/menu/${item.id}.webp`} alt="" width={720} height={720} loading="lazy" decoding="async" />
                  <span className="finder-rank mono">{index + 1}</span>
                  <span className="finder-name">
                    <b>{item.name[lang]}</b>
                    <small className="num">{rupiah(item.price)}</small>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </Reveal>
      </div>
    </section>
  );
}

// ---------- Ruang: satu tempat, empat waktu ----------

const SCENES: { img: string; hour: number; title: [string, string]; body: [string, string]; facts: [string, string][] }[] = [
  {
    img: "window",
    hour: 7,
    title: ["Pagi yang pelan di sisi jendela", "A slow morning by the window"],
    body: ["Croissant keluar oven pukul 06.45, cahaya pertama jatuh di bangku jendela.", "Croissants leave the oven at 06:45 as the first light lands on the window seats."],
    facts: [["Buka pukul 07.00", "Doors open at 07:00"], ["Bangku jendela dengan stopkontak", "Window seats with outlets"]],
  },
  {
    img: "int-c",
    hour: 12,
    title: ["Siang: dapur memasak setelah dipesan", "Noon: the kitchen cooks to order"],
    body: ["Pesan dari meja lewat kode QR, lalu lihat pesanan bergerak dari bar ke meja Anda.", "Order from your table by QR code, then watch it move from the bar to you."],
    facts: [["Wi-Fi 100 Mbps", "100 Mbps Wi-Fi"], ["Makan siang siap ± 12 menit", "Lunch ready in about 12 min"]],
  },
  {
    img: "friends2",
    hour: 16,
    title: ["Sore untuk beramai-ramai", "Afternoons are for company"],
    body: ["Meja untuk empat sampai delapan orang, dan ruang rapat dengan layar bila perlu serius sebentar.", "Tables for four to eight, and a meeting room with a screen when things get serious."],
    facts: [["58 kursi, 17 meja", "58 seats, 17 tables"], ["Ruang rapat sampai 8 orang", "Meeting room for up to 8"]],
  },
  {
    img: "night",
    hour: 20,
    title: ["Malam di teras, di bawah lampu", "Evenings on the terrace, under the lights"],
    body: ["Kopi tanpa kafein, cokelat panas, dan cheesecake yang dipanggang sore tadi.", "Decaf, hot chocolate and the cheesecake that was baked this afternoon."],
    facts: [["Sampai 22.00, akhir pekan 23.00", "Until 22:00, weekends 23:00"], ["Teras di bawah pohon ketapang", "Terrace under the ketapang tree"]],
  },
];

export function Space() {
  const t = useT();
  const lang = useLang();
  const section = useRef<HTMLElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const [scene, setScene] = useState(0);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const element = section.current;
    if (!element || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setLive(true);
    let frame = 0;
    let last = -1;
    const read = () => {
      frame = 0;
      const rect = element.getBoundingClientRect();
      const run = rect.height - window.innerHeight;
      const p = run > 0 ? Math.min(1, Math.max(0, -rect.top / run)) : 0;
      const position = p * SCENES.length;
      const index = Math.min(SCENES.length - 1, Math.floor(position));
      element.style.setProperty("--local", (position - index).toFixed(3));
      element.style.setProperty("--p", p.toFixed(4));
      // Jam berjalan dari 07.00 sampai 21.00 mengikuti scroll.
      const minutes = Math.round((7 * 60 + p * 14 * 60) / 5) * 5;
      if (clock.current) clock.current.textContent = `${pad(Math.floor(minutes / 60))}${document.documentElement.lang === "en" ? ":" : "."}${pad(minutes % 60)}`;
      if (index !== last) {
        last = index;
        setScene(index);
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const jump = (index: number) => {
    const element = section.current;
    if (!element) return;
    const run = element.offsetHeight - window.innerHeight;
    glideTo(element.offsetTop + ((index + 0.5) / SCENES.length) * run);
  };

  return (
    <section id="ruang" className="space" data-full data-live={live} data-scene={scene} ref={section}>
      <div className="space-stage">
        <div className="space-photos" aria-hidden="true">
          {SCENES.map((entry, index) => (
            <img key={entry.img} src={`/img/${entry.img}.webp`} alt="" data-on={index === scene} loading="lazy" decoding="async" />
          ))}
        </div>
        <div className="space-shade" aria-hidden="true" />
        <div className="space-ui wrap">
          <header className="space-top">
            <p className="eyebrow">{t("Ruang", "The space")}</p>
            <p className="space-clock display" aria-hidden="true">
              <span ref={clock}>{lang === "en" ? "07:00" : "07.00"}</span>
            </p>
          </header>
          <div className="space-copy">
            {SCENES.map((entry, index) => (
              <article key={entry.img} data-on={index === scene} aria-hidden={live && index !== scene}>
                <h2 className="display">{entry.title[lang === "en" ? 1 : 0]}</h2>
                <p>{entry.body[lang === "en" ? 1 : 0]}</p>
                <ul>
                  {entry.facts.map((fact) => (
                    <li key={fact[0]}>{fact[lang === "en" ? 1 : 0]}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
          <nav className="space-rail" aria-label={t("Waktu", "Time of day")}>
            {SCENES.map((entry, index) => (
              <button key={entry.img} type="button" aria-current={index === scene} onClick={() => jump(index)}>
                <span className="mono">
                  {pad(entry.hour)}
                  {lang === "en" ? ":00" : ".00"}
                </span>
                {[t("Pagi", "Morning"), t("Siang", "Noon"), t("Sore", "Afternoon"), t("Malam", "Evening")][index]}
              </button>
            ))}
          </nav>
        </div>
      </div>
    </section>
  );
}

// ---------- Reservasi dan member ----------

export function Invites() {
  const t = useT();
  const href = useHref();
  return (
    <section className="section invites">
      <div className="wrap invites-grid">
        <Reveal as="article" className="invite">
          <img src="/img/int-g.webp" alt={t("Meja-meja bundar di ruang tengah ADFA Cafe", "Round tables in the main room of ADFA Cafe")} loading="lazy" decoding="async" />
          <div>
            <p className="eyebrow">{t("Reservasi", "Reservations")}</p>
            <h3 className="display">{t("Pilih mejanya sendiri, langsung di denah.", "Choose your own table, right on the plan.")}</h3>
            <p>{t("Jendela, sofa, teras, atau ruang rapat. Meja yang sudah dipesan di jam itu langsung terlihat.", "Window, sofa, terrace or the meeting room. Tables already booked for that time show up at once.")}</p>
            <Link className="btn btn-dark" href={href("/reservasi")}>
              {t("Buka denah meja", "Open the floor plan")} <Icon name="arrow" />
            </Link>
          </div>
        </Reveal>
        <Reveal as="article" className="invite" delay={0.1}>
          <img src="/img/takeaway.webp" alt={t("Gelas kopi untuk dibawa pulang", "A takeaway coffee cup")} loading="lazy" decoding="async" />
          <div>
            <p className="eyebrow">Member</p>
            <h3 className="display">{t("Sembilan stempel, satu minuman gratis.", "Nine stamps, one free drink.")}</h3>
            <p>{t("Kartu stempel digital tanpa aplikasi. Stempel pertama langsung terisi begitu kartu dibuat.", "A digital stamp card with no app to install. Your first stamp is on the card the moment you join.")}</p>
            <Link className="btn btn-dark" href={href("/member")}>
              {t("Buat kartu member", "Get a member card")} <Icon name="arrow" />
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

// ---------- Biji dan takaran seduh ----------

const METHODS = [
  { id: "v60", name: ["V60", "V60"], ratio: 15, temp: "92°C", grind: ["Sedang-halus, seperti gula pasir", "Medium-fine, like table sugar"], time: ["2 menit 45 detik", "2 min 45 s"] },
  { id: "press", name: ["French press", "French press"], ratio: 14, temp: "94°C", grind: ["Kasar, seperti garam kasar", "Coarse, like sea salt"], time: ["4 menit", "4 minutes"] },
  { id: "tubruk", name: ["Tubruk", "Tubruk"], ratio: 12, temp: "96°C", grind: ["Halus-sedang", "Medium-fine to fine"], time: ["4 menit, lalu tunggu ampas turun", "4 minutes, then let the grounds settle"] },
  { id: "cold", name: ["Cold brew", "Cold brew"], ratio: 8, temp: ["Air dingin", "Cold water"], grind: ["Kasar", "Coarse"], time: ["12 sampai 16 jam di kulkas", "12 to 16 hours in the fridge"] },
] as const;

const TASTE_LABEL: Record<"asam" | "manis" | "body", [string, string]> = { asam: ["Asam", "Acidity"], manis: ["Manis", "Sweetness"], body: ["Kekentalan", "Body"] };

export function Beans() {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const [beanId, setBeanId] = useState(BEANS[0]!.id);
  const [methodId, setMethodId] = useState<(typeof METHODS)[number]["id"]>("v60");
  const [cups, setCups] = useState(2);
  const bean = BEANS.find((entry) => entry.id === beanId)!;
  const method = METHODS.find((entry) => entry.id === methodId)!;
  const water = cups * 180;
  const dose = Math.round(water / method.ratio);

  return (
    <section id="biji" className="section beans">
      <div className="wrap">
        <Reveal className="section-head">
          <p className="eyebrow">{t("Biji & seduhan", "Beans & brewing")}</p>
          <h2 className="h2">{t("Empat biji Nusantara, dan takaran untuk menyeduhnya di rumah.", "Four Indonesian beans, and the recipe to brew them at home.")}</h2>
        </Reveal>
        <div className="beans-grid">
          <Reveal className="beans-bag">
            <img src="/img/bag.webp" alt={t("Kantong biji kopi ADFA Cafe", "A bag of ADFA Cafe coffee beans")} loading="lazy" decoding="async" />
            <div className="beans-label" key={bean.id}>
              <span className="mono">ADFA CAFE</span>
              <b className="display">{bean.name}</b>
              <span>{bean.notes[lang]}</span>
              <span className="mono">200 g</span>
            </div>
          </Reveal>
          <Reveal className="beans-info" delay={0.08}>
            <div className="seg beans-tabs" role="tablist" aria-label={t("Pilih biji", "Choose a bean")}>
              {BEANS.map((entry) => (
                <button key={entry.id} type="button" role="tab" aria-selected={entry.id === beanId} onClick={() => setBeanId(entry.id)}>
                  {entry.name.replace("Flores ", "")}
                </button>
              ))}
            </div>
            <dl className="beans-facts" key={bean.id}>
              <div>
                <dt>{t("Asal", "Origin")}</dt>
                <dd>{bean.region[lang]}</dd>
              </div>
              <div>
                <dt>{t("Ketinggian", "Altitude")}</dt>
                <dd>{lang === "en" ? bean.altitude.replace(/\./g, ",").replace("mdpl", "masl") : bean.altitude}</dd>
              </div>
              <div>
                <dt>{t("Proses", "Process")}</dt>
                <dd>{bean.process[lang]}</dd>
              </div>
              <div>
                <dt>{t("Sangrai", "Roast")}</dt>
                <dd>{bean.roast[lang]}</dd>
              </div>
            </dl>
            <ul className="beans-taste" key={`${bean.id}-taste`}>
              {(Object.keys(TASTE_LABEL) as (keyof typeof TASTE_LABEL)[]).map((key) => (
                <li key={key}>
                  <span>{TASTE_LABEL[key][pick]}</span>
                  <i role="img" aria-label={`${bean.taste[key]} / 5`}>
                    <b style={{ width: `${bean.taste[key] * 20}%` }} />
                  </i>
                </li>
              ))}
            </ul>
            <p className="beans-price">
              <b className="num">{rupiah(bean.price)}</b> {t("per 200 g, tersedia di konter. Digiling gratis sesuai alat seduh Anda.", "per 200 g at the counter. Ground free for your brewer.")}
            </p>
          </Reveal>
        </div>

        <Reveal className="brew card">
          <div className="brew-set">
            <p className="eyebrow">{t("Takaran seduh", "Brew recipe")}</p>
            <div className="seg" role="group" aria-label={t("Alat seduh", "Brewer")}>
              {METHODS.map((entry) => (
                <button key={entry.id} type="button" aria-pressed={entry.id === methodId} onClick={() => setMethodId(entry.id)}>
                  {entry.name[pick]}
                </button>
              ))}
            </div>
            <label className="brew-cups">
              <span>{t(`${cups} cangkir (${water} ml)`, `${cups} ${cups === 1 ? "cup" : "cups"} (${water} ml)`)}</span>
              <input type="range" min={1} max={6} step={1} value={cups} onChange={(event) => setCups(Number(event.target.value))} aria-label={t("Jumlah cangkir", "Number of cups")} />
            </label>
          </div>
          <dl className="brew-out">
            <div>
              <dt>{t("Kopi", "Coffee")}</dt>
              <dd className="mono">
                {dose}
                <small>g</small>
              </dd>
            </div>
            <div>
              <dt>{t("Air", "Water")}</dt>
              <dd className="mono">
                {water}
                <small>ml</small>
              </dd>
            </div>
            <div>
              <dt>{t("Rasio", "Ratio")}</dt>
              <dd className="mono">1:{method.ratio}</dd>
            </div>
            <div className="brew-text">
              <dt>{t("Suhu air", "Water")}</dt>
              <dd>{typeof method.temp === "string" ? method.temp : method.temp[pick]}</dd>
            </div>
            <div className="brew-text">
              <dt>{t("Gilingan", "Grind")}</dt>
              <dd>{method.grind[pick]}</dd>
            </div>
            <div className="brew-text">
              <dt>{t("Waktu", "Time")}</dt>
              <dd>{method.time[pick]}</dd>
            </div>
          </dl>
        </Reveal>
      </div>
    </section>
  );
}

// ---------- Sistem di balik konter ----------

export function SystemSection() {
  const lang = useLang();
  const t = useT();
  const href = useHref();
  const store = useStore();
  const { session } = useLive();
  const origin = useOrigin();
  const now = useNow();

  const live = useMemo(() => {
    if (!now) return null;
    const key = wib(now).key;
    const summary = summarize(salesOn(store, key, now));
    const best = topItems(summary, 1)[0];
    return {
      orders: summary.orders,
      revenue: summary.revenue,
      best: best ? itemById(best.id) : undefined,
      making: store.open || dayOrdersUntil(key, now).filter((order) => now - order.at < 8 * 60_000).length,
    };
  }, [now, store]);

  // QR contoh ini membawa kode sesi peramban ini, jadi pesanan dari HP yang memindainya muncul di kasir di sini.
  const tableUrl = store.ready ? tableLink(origin, lang, session.code, "T3") : `${site.url}${lang === "en" ? "/en" : ""}/menu?meja=T3`;
  const cards = [
    {
      icon: "pos",
      to: "/kasir",
      title: t("Kasir", "Point of sale"),
      body: t("Pesanan dari HP berbunyi begitu lunas. Ada denah meja langsung, panggilan pelayan, QR yang mengonfirmasi sendiri, dan struk.", "Phone orders chime the moment they are paid. Live table map, waiter calls, QR payments that confirm themselves, and receipts."),
      figure: live ? t(`${live.orders} transaksi hari ini`, `${live.orders} sales today`) : "…",
      cta: t("Buka kasir", "Open the POS"),
    },
    {
      icon: "kitchen",
      to: "/dapur",
      title: t("Layar dapur", "Kitchen display"),
      body: t("Tiket yang sudah dibayar muncul sendiri, tiap item bisa dicentang, dan HP pembeli ikut berbunyi saat tombol Siap ditekan.", "Paid tickets show up by themselves, each item can be ticked off, and the guest's phone chimes when you press Ready."),
      figure: live ? t(`${live.making} tiket sedang berjalan`, `${live.making} ${live.making === 1 ? "ticket" : "tickets"} in progress`) : "…",
      cta: t("Buka layar dapur", "Open the kitchen display"),
    },
    {
      icon: "chart",
      to: "/dashboard",
      title: t("Dashboard pemilik", "Owner dashboard"),
      body: t("Omzet bergerak tiap ada pembayaran. Ada kabar langsung, penilaian pembeli, menu terlaris, stok menipis, dan reservasi.", "Revenue moves with every payment. Live activity, guest ratings, best sellers, low stock and bookings."),
      figure: live ? t(`Omzet hari ini ${ringkas(live.revenue, "id")}`, `Today's revenue ${ringkas(live.revenue, "en")}`) : "…",
      cta: t("Buka dashboard", "Open the dashboard"),
    },
  ];

  return (
    <section id="sistem" className="section system" data-staff-only>
      <div className="wrap">
        <Reveal className="section-head">
          <p className="eyebrow">{t("Sistem · bisa dicoba", "The system · try it")}</p>
          <h2 className="h2">{t("Yang dilihat tamu baru separuhnya.", "What guests see is only half of it.")}</h2>
          <p className="lede">{t("Tamu memindai QR di meja, memilih, lalu membayar dari HP. Detik itu juga kasir berbunyi, tiketnya tampil di dapur, dan omzetnya tercatat di dashboard. Semuanya tersambung langsung antarperangkat.", "Guests scan the QR code on the table, choose, and pay from their phone. That very second the till chimes, the ticket appears in the kitchen, and the sale lands in the dashboard. Every device stays in sync.")}</p>
          <div className="system-cta">
            <Link className="btn btn-primary" href={href("/demo")}>
              <Icon name="monitor" /> {t("Buka panggung demo", "Open the demo stage")}
            </Link>
            <span>{t("HP pembeli, kasir, dapur, dan dashboard di satu layar.", "The guest's phone, till, kitchen and dashboard on one screen.")}</span>
          </div>
        </Reveal>

        <Reveal className="flow" aria-hidden="true">
          {[t("Scan QR meja", "Scan the table"), t("Bayar di HP", "Pay by phone"), t("Kasir", "Till"), t("Dapur", "Kitchen"), t("Dashboard", "Dashboard")].map((label, index) => (
            <span key={label} style={{ ["--i" as string]: index }}>
              <i className="mono">{index + 1}</i>
              {label}
            </span>
          ))}
        </Reveal>

        <div className="system-grid">
          {cards.map((card, index) => (
            <Reveal as="article" className="system-card" key={card.to} delay={index * 0.07}>
              <span className="system-icon">
                <Icon name={card.icon} width={24} height={24} />
              </span>
              <h3 className="display">{card.title}</h3>
              <p>{card.body}</p>
              <p className="system-figure">
                <i className="dot dot-live" /> {card.figure}
              </p>
              <Link className="btn btn-light" href={href(card.to)}>
                {card.cta} <Icon name="arrow" />
              </Link>
            </Reveal>
          ))}
        </div>

        <Reveal className="tent">
          <div className="tent-card">
            <span className="mono">{t("MEJA", "TABLE")} T3</span>
            <Qr value={tableUrl} size={132} label={t("Kode QR meja T3", "QR code for table T3")} />
            <b>{t("Pindai untuk memesan", "Scan to order")}</b>
          </div>
          <div className="tent-copy">
            <h3 className="display">{t("Kode QR di tiap meja, asli dan bisa dipindai.", "A QR code on every table, real and scannable.")}</h3>
            <p>{t("Arahkan kamera HP ke kode ini: menu terbuka dengan meja T3 sudah terisi. Bayar dari HP, lalu buka kasir di layar ini: pesanannya sudah masuk.", "Point your phone camera at this code: the menu opens with table T3 already set. Pay on the phone, then open the till on this screen: the order is already there.")}</p>
            <Link className="link" href={href("/menu?meja=T3")}>
              {t("Coba tanpa memindai", "Try it without scanning")}
            </Link>
            {live?.best && <p className="tent-note">{t(`Terlaris hari ini sejauh ini: ${live.best.name.id}.`, `Today's best seller so far: ${live.best.name.en}.`)}</p>}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

// ---------- Kunjungi ----------

export function Visit() {
  const lang = useLang();
  const t = useT();
  const href = useHref();
  const now = useNow();
  const today = now ? wib(now).weekday : -1;
  const order = [1, 2, 3, 4, 5, 6, 0];
  const pick = lang === "en" ? 1 : 0;

  return (
    <section id="kunjungi" className="section visit">
      <div className="wrap visit-grid">
        <Reveal className="visit-photo">
          <img src="/img/terrace2.webp" alt={t("Teras ADFA Cafe dengan payung dan tanaman", "The ADFA Cafe terrace with parasols and plants")} loading="lazy" decoding="async" />
        </Reveal>
        <Reveal className="visit-info" delay={0.08}>
          <p className="eyebrow">{t("Kunjungi", "Visit")}</p>
          <h2 className="h2">{site.address.street}</h2>
          <p className="lede">
            {site.address.area}, {site.address.city} {site.address.postal}
          </p>
          <table className="hours">
            <caption className="sr">{t("Jam buka", "Opening hours")}</caption>
            <tbody>
              {order.map((weekday) => {
                const hours = hoursFor(weekday);
                return (
                  <tr key={weekday} data-today={weekday === today}>
                    <th scope="row">
                      {dayName(weekday, lang)}
                      {weekday === today && <span className="pill pill-accent">{t("Hari ini", "Today")}</span>}
                    </th>
                    <td className="mono">
                      {hm(hours.open, lang)} – {hm(hours.close, lang)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <ul className="visit-list">
            {site.transit[lang].map((line, index) => (
              <li key={line}>
                <Icon name={["pin", "table", "user"][index] || "pin"} width={18} height={18} /> {line}
              </li>
            ))}
            <li>
              <Icon name="wifi" width={18} height={18} /> {site.wifi[lang]}
            </li>
          </ul>
          <div className="visit-cta">
            <Link className="btn btn-primary" href={href("/reservasi")}>
              {t("Reservasi meja", "Book a table")}
            </Link>
            <a className="btn btn-ghost" href={`${site.whatsapp}${encodeURIComponent(["Halo ADFA Cafe, saya ingin bertanya.", "Hello ADFA Cafe, I have a question."][pick]!)}`} target="_blank" rel="noopener noreferrer">
              WhatsApp
            </a>
          </div>
          <p className="note visit-note">{t(`Telepon ${site.phone} · ${site.email}. ADFA Cafe adalah proyek konsep: alamat dan nomor ini contoh.`, `Phone ${site.phone} · ${site.email}. ADFA Cafe is a concept project: this address and number are examples.`)}</p>
        </Reveal>
      </div>
    </section>
  );
}
