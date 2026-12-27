"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import { useLang, useT } from "../Lang";
import { modeLabel } from "./Pos";
import { itemById } from "@/content/menu";
import type { Station } from "@/content/menu";
import { describeOpts } from "@/lib/pricing";
import { setAutoKitchen, setSimulate, setStatus, simulateOrder } from "@/lib/store";
import type { Order, Status } from "@/lib/store";
import { elapsed, wib } from "@/lib/time";
import { update, useStore } from "@/lib/useStore";

const COLUMNS: { status: Status; title: [string, string]; action: [string, string]; next: Status; back: Status | null }[] = [
  { status: "new", title: ["Baru", "New"], action: ["Mulai buat", "Start"], next: "making", back: null },
  { status: "making", title: ["Sedang dibuat", "Making"], action: ["Siap", "Ready"], next: "ready", back: "new" },
  { status: "ready", title: ["Siap diantar", "Ready to serve"], action: ["Sudah diserahkan", "Handed over"], next: "done", back: "making" },
];

const STATIONS: { id: Station | "semua"; label: [string, string] }[] = [
  { id: "semua", label: ["Semua", "All"] },
  { id: "bar", label: ["Bar", "Bar"] },
  { id: "dapur", label: ["Dapur", "Kitchen"] },
  { id: "pastry", label: ["Pastry", "Pastry"] },
];

function since(order: Order): number {
  return order.status === "ready" ? order.readyAt : order.status === "making" ? order.makingAt : order.at;
}

/** Tiket mulai kuning setelah 3 menit dan merah setelah 6 menit di tahap yang sama. */
function heat(ms: number): "ok" | "warm" | "late" {
  return ms > 6 * 60_000 ? "late" : ms > 3 * 60_000 ? "warm" : "ok";
}

export function Kds() {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const store = useStore();
  const [now, setNow] = useState(0);
  const [station, setStation] = useState<Station | "semua">("semua");
  const [sound, setSound] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const known = useRef<Set<string> | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const today = now ? wib(now).key : "";
  const open = store.orders.filter((order) => order.day === today && (order.status === "new" || order.status === "making" || order.status === "ready"));
  const done = store.orders.filter((order) => order.day === today && order.status === "done").slice(0, 6);
  const madeTimes = store.orders.filter((order) => order.day === today && order.readyAt && order.makingAt).map((order) => order.readyAt - order.makingAt);
  const average = madeTimes.length ? madeTimes.reduce((sum, value) => sum + value, 0) / madeTimes.length : 0;

  // Bunyi pendek saat tiket baru masuk, hanya kalau dinyalakan.
  useEffect(() => {
    if (!store.ready) return;
    const ids = new Set(store.orders.filter((order) => order.status === "new").map((order) => order.id));
    const before = known.current;
    known.current = ids;
    if (!before || !sound || !audio.current) return;
    if ([...ids].some((id) => !before.has(id))) {
      const context = audio.current;
      const tone = context.createOscillator();
      const gain = context.createGain();
      tone.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.35);
      tone.connect(gain).connect(context.destination);
      tone.start();
      tone.stop(context.currentTime + 0.4);
    }
  }, [store.orders, store.ready, sound]);

  const toggleSound = () => {
    if (!sound && !audio.current) {
      const Context = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Context) audio.current = new Context();
    }
    setSound((value) => !value);
  };

  const visible = (order: Order) => station === "semua" || order.lines.some((line) => itemById(line.itemId)?.station === station);

  return (
    <div className="kds">
      <div className="kds-top">
        <div className="kds-stations" role="group" aria-label={t("Stasiun", "Station")}>
          {STATIONS.map((entry) => (
            <button key={entry.id} type="button" aria-pressed={station === entry.id} onClick={() => setStation(entry.id)}>
              {entry.label[pick]}
            </button>
          ))}
        </div>
        <p className="kds-stat">
          <span>{t("Tiket terbuka", "Open tickets")}</span>
          <b className="mono">{open.length}</b>
        </p>
        <p className="kds-stat">
          <span>{t("Rata-rata waktu buat", "Average make time")}</span>
          <b className="mono">{average ? elapsed(average) : "--:--"}</b>
        </p>
        <div className="kds-switches">
          <button type="button" role="switch" aria-checked={store.autoKitchen} onClick={() => update((state) => setAutoKitchen(state, !state.autoKitchen))}>
            <i /> {t("Dapur otomatis", "Auto kitchen")}
          </button>
          <button type="button" role="switch" aria-checked={store.simulate} onClick={() => update((state) => setSimulate(state, !state.simulate))}>
            <i /> {t("Pesanan simulasi", "Simulated orders")}
          </button>
          <button type="button" role="switch" aria-checked={sound} onClick={toggleSound}>
            <i /> {t("Bunyi", "Sound")}
          </button>
          <button className="kds-add" type="button" onClick={() => update((state) => simulateOrder(state, Date.now()))}>
            <Icon name="plus" width={16} height={16} /> {t("Pesanan contoh", "Sample order")}
          </button>
        </div>
      </div>

      {!store.autoKitchen && <p className="kds-hint">{t("Dapur otomatis mati: tiket hanya bergerak kalau tombolnya ditekan.", "Auto kitchen is off: tickets only move when you press their button.")}</p>}

      <div className="kds-board">
        {COLUMNS.map((column) => {
          const tickets = open
            .filter((order) => order.status === column.status && visible(order))
            .sort((a, b) => since(a) - since(b));
          return (
            <section key={column.status} className="kds-col" data-status={column.status} aria-label={column.title[pick]}>
              <header>
                <h2>{column.title[pick]}</h2>
                <span className="mono">{tickets.length}</span>
              </header>
              <div className="kds-list">
                {tickets.length === 0 && <p className="kds-empty">{t("Kosong", "Nothing here")}</p>}
                {tickets.map((order) => {
                  const waited = now ? now - since(order) : 0;
                  const lines = order.lines.filter((line) => station === "semua" || itemById(line.itemId)?.station === station);
                  return (
                    <article key={order.id} className="ticket" data-heat={heat(waited)}>
                      <header>
                        <b className="mono">#{order.no}</b>
                        <span className="ticket-where">{modeLabel(order, pick)}</span>
                        <time className="mono">{elapsed(waited)}</time>
                      </header>
                      <p className="ticket-meta">
                        {order.channel === "web" ? "Web" : t("Kasir", "POS")}
                        {order.name ? ` · ${order.name}` : ""}
                        {!order.paid && <span className="ticket-unpaid">{t("belum bayar", "unpaid")}</span>}
                        {order.auto && <span className="ticket-auto">{t("otomatis", "auto")}</span>}
                      </p>
                      <ul>
                        {lines.map((line) => {
                          const item = itemById(line.itemId);
                          const extras = describeOpts(line, lang);
                          return (
                            <li key={line.key}>
                              <b className="mono">{line.qty}</b>
                              <span>
                                {item?.name[lang]}
                                {extras.length > 0 && <small>{extras.join(", ")}</small>}
                                {line.note && <em>{line.note}</em>}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                      {order.note && <p className="ticket-note">{order.note}</p>}
                      <footer>
                        {column.back && (
                          <button className="ticket-back" type="button" onClick={() => update((state) => setStatus(state, order.id, column.back!, Date.now()))} aria-label={t("Kembalikan satu tahap", "Move back one step")}>
                            <Icon name="arrow" width={18} height={18} style={{ transform: "scaleX(-1)" }} />
                          </button>
                        )}
                        <button className="ticket-go" type="button" onClick={() => update((state) => setStatus(state, order.id, column.next, Date.now()))}>
                          {column.action[pick]}
                        </button>
                      </footer>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {done.length > 0 && (
        <div className="kds-done">
          <span>{t("Baru selesai", "Just completed")}</span>
          {done.map((order) => (
            <button key={order.id} type="button" onClick={() => update((state) => setStatus(state, order.id, "ready", Date.now()))} title={t("Kembalikan ke Siap", "Send back to Ready")}>
              <b className="mono">#{order.no}</b> {modeLabel(order, pick)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
