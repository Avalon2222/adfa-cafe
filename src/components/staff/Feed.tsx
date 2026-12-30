"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import { useLang, useT } from "../Lang";
import { play, setSound, speak, useSound } from "@/lib/alerts";
import { alertFor, describeFeed } from "@/lib/news";
import type { Role } from "@/lib/news";
import type { Feed } from "@/lib/room";
import { clock } from "@/lib/time";
import { getState, onReset, useClock, useStore } from "@/lib/useStore";
import "./live.css";

/** "baru saja", "3 mnt", lalu jamnya. */
export function ago(at: number, now: number, lang: "id" | "en"): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (!now || seconds < 8) return lang === "en" ? "now" : "baru saja";
  if (seconds < 60) return lang === "en" ? `${seconds}s` : `${seconds} dtk`;
  if (seconds < 3600) return lang === "en" ? `${Math.floor(seconds / 60)} min` : `${Math.floor(seconds / 60)} mnt`;
  return clock(at, lang);
}

/** Daftar aktivitas: tiap kejadian di sesi demo ini, dari semua perangkat. */
export function FeedList({ limit = 12, dark = false }: { limit?: number; dark?: boolean }) {
  const lang = useLang();
  const t = useT();
  const { feed } = useStore();
  const now = useClock(5000);
  const first = useRef(0);
  if (!first.current && feed.length) first.current = feed[0]!.id;

  if (!feed.length) return <p className="feed-empty">{t("Belum ada aktivitas.", "Nothing has happened yet.")}</p>;
  return (
    <ol className="feed" data-dark={dark}>
      {feed.slice(0, limit).map((entry) => {
        const news = describeFeed(entry, lang);
        return (
          <li key={entry.id} data-tone={news.tone} data-fresh={entry.id > first.current}>
            <span className="feed-icon">
              <Icon name={news.icon} width={16} height={16} />
            </span>
            <p>
              <b>{news.title}</b>
              <small>{news.text}</small>
            </p>
            <time>{ago(entry.at, now, lang)}</time>
          </li>
        );
      })}
    </ol>
  );
}

type Card = { entry: Feed; until: number };
const SHOW_MS = 9000;

/** Menjalankan `tell` untuk tiap kabar baru sejak layar ini dibuka, dari yang paling lama. */
export function useNews(tell: (entry: Feed) => void) {
  const { feed, ready } = useStore();
  const last = useRef(-1);
  const latest = useRef(tell);
  useEffect(() => {
    latest.current = tell;
  });
  useEffect(() => {
    if (!ready || !feed.length) return;
    const newest = feed[0]!.id;
    const before = last.current;
    last.current = newest;
    // Potret pertama hanya jadi titik awal, supaya riwayat lama tidak berbunyi beruntun.
    if (before < 0 || newest <= before) return;
    const now = Date.now();
    for (const entry of feed.filter((item) => item.id > before && now - item.at < 60_000).reverse()) latest.current(entry);
  }, [feed, ready]);
  useEffect(
    () =>
      onReset(() => {
        last.current = -1;
      }),
    [],
  );
}

/** Kartu pemberitahuan di pojok layar staf, lengkap dengan bunyi dan suara. */
export function Alerts({ role }: { role: Role }) {
  const lang = useLang();
  const t = useT();
  const [cards, setCards] = useState<Card[]>([]);
  const { calls } = useStore();
  useSound();

  useNews((entry) => {
    const alert = alertFor(entry, role, lang);
    if (!alert) return;
    if (alert.tune) play(alert.tune);
    if (alert.say) speak(alert.say, lang);
    const news = describeFeed(entry, lang);
    if (alert.tune && alert.tune !== "tap" && document.hidden && notifying()) {
      try {
        new Notification(news.title, { body: news.text, tag: `adfa-${entry.id}`, icon: "/icon.svg" });
      } catch {
        // Sebagian HP hanya mengizinkannya dari aplikasi yang dipasang.
      }
    }
    if (alert.card) setCards((current) => [{ entry, until: Date.now() + SHOW_MS }, ...current.filter((card) => !(entry.ref && card.entry.ref === entry.ref))].slice(0, 3));
  });

  useEffect(() => {
    if (!cards.length) return;
    const next = Math.min(...cards.map((card) => card.until)) - Date.now();
    const timer = window.setTimeout(() => setCards((current) => current.filter((card) => card.until > Date.now() + 20)), Math.max(50, next + 30));
    return () => window.clearTimeout(timer);
  }, [cards]);

  return (
    <div className="alerts" role="status" aria-live="polite">
      {cards.map(({ entry }) => {
        // Panggilan yang sudah dilayani dari layar lain tidak perlu terus ditampilkan.
        if (entry.kind === "call" && calls.some((call) => call.id === entry.ref && call.doneAt)) return null;
        const news = describeFeed(entry, lang);
        return (
          <article key={entry.id} className="alert" data-tone={news.tone}>
            <span className="alert-icon">
              <Icon name={news.icon} />
            </span>
            <p>
              <b>{news.title}</b>
              <small>{news.text}</small>
            </p>
            <button type="button" onClick={() => setCards((current) => current.filter((card) => card.entry.id !== entry.id))} aria-label={t("Tutup pemberitahuan", "Dismiss")}>
              <Icon name="close" width={16} height={16} />
            </button>
          </article>
        );
      })}
    </div>
  );
}

const NOTIFY_KEY = "adfa-cafe:notifikasi";

function notifying(): boolean {
  try {
    return typeof Notification !== "undefined" && Notification.permission === "granted" && localStorage.getItem(NOTIFY_KEY) === "1";
  } catch {
    return false;
  }
}

/** Tombol bunyi. Peramban baru mengizinkan suara setelah halaman disentuh, jadi selama belum, tombolnya mengajak. */
export function SoundButton() {
  const t = useT();
  const sound = useSound();
  const asleep = sound.on && !sound.awake;
  return (
    <button type="button" className="soundbtn" data-on={sound.on} data-asleep={asleep} aria-pressed={sound.on && sound.awake} onClick={() => setSound({ on: asleep ? true : !sound.on })} title={asleep ? t("Ketuk untuk menyalakan bunyi", "Tap to turn on sound") : sound.on ? t("Matikan bunyi", "Mute") : t("Nyalakan bunyi", "Unmute")}>
      <Icon name={sound.on ? "sound" : "mute"} width={18} height={18} />
      <span>{asleep ? t("Nyalakan bunyi", "Turn on sound") : sound.on ? t("Bunyi", "Sound") : t("Senyap", "Muted")}</span>
    </button>
  );
}

/** Lonceng dengan riwayat kabar dan pengaturan suara. */
export function Bell() {
  const t = useT();
  const { feed, ready } = useStore();
  const sound = useSound();
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(-1);
  const [notify, setNotify] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const real = feed.filter((entry) => !entry.sim && entry.kind !== "making" && entry.kind !== "done" && entry.kind !== "scan");
  const unread = seen < 0 ? 0 : real.filter((entry) => entry.id > seen).length;

  useEffect(() => {
    if (ready && seen < 0 && feed.length) setSeen(feed[0]!.id);
  }, [ready, seen, feed]);
  useEffect(() => setNotify(notifying()), []);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const toggleNotify = async () => {
    let on = !notify;
    if (on && Notification.permission !== "granted") on = (await Notification.requestPermission()) === "granted";
    try {
      localStorage.setItem(NOTIFY_KEY, on ? "1" : "0");
    } catch {
      // Berlaku sampai halaman ditutup.
    }
    setNotify(on);
  };

  return (
    <div className="bell" ref={box}>
      <button
        type="button"
        className="staffbar-reset"
        aria-expanded={open}
        aria-label={t(`Pemberitahuan, ${unread} belum dilihat`, `Notifications, ${unread} unseen`)}
        onClick={() => {
          setOpen((value) => !value);
          setSeen(getState().feed[0]?.id ?? 0);
        }}
      >
        <Icon name="bell" width={19} height={19} />
        {unread > 0 && <b className="mono">{unread > 9 ? "9+" : unread}</b>}
      </button>
      {open && (
        <div className="bell-box">
          <header>
            <b>{t("Aktivitas", "Activity")}</b>
            <label>
              <input type="checkbox" checked={sound.voice} onChange={(event) => setSound({ voice: event.target.checked })} />
              {t("Suara pengumuman", "Spoken alerts")}
            </label>
            {typeof Notification !== "undefined" && (
              <label>
                <input type="checkbox" checked={notify} onChange={() => void toggleNotify()} />
                {t("Notifikasi browser", "Browser alerts")}
              </label>
            )}
          </header>
          <FeedList limit={30} />
        </div>
      )}
    </div>
  );
}
