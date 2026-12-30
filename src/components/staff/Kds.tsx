"use client";

import { useState } from "react";
import { Icon } from "../Icon";
import { useLang, useT } from "../Lang";
import { modeLabel } from "../ReceiptPaper";
import { SoldOutModal, tell } from "./Calls";
import { itemById } from "@/content/menu";
import type { Station } from "@/content/menu";
import { describeOpts } from "@/lib/pricing";
import { awaiting, inKitchen, since } from "@/lib/room";
import type { Order, Status } from "@/lib/room";
import { elapsed, wib } from "@/lib/time";
import { useClock, useScreen, useStore } from "@/lib/useStore";

const COLUMNS: { status: Status; title: [string, string]; action: [string, string]; next: Status; back: Status | null; empty: [string, string] }[] = [
  { status: "new", title: ["Baru", "New"], action: ["Mulai buat", "Start"], next: "making", back: null, empty: ["Pesanan yang sudah lunas muncul di sini", "Paid orders show up here"] },
  { status: "making", title: ["Sedang dibuat", "Making"], action: ["Siap", "Ready"], next: "ready", back: "new", empty: ["Belum ada yang dibuat", "Nothing on the go"] },
  { status: "ready", title: ["Siap diantar", "Ready to serve"], action: ["Sudah diserahkan", "Handed over"], next: "done", back: "making", empty: ["Semua sudah diantar", "Everything is served"] },
];

const STATIONS: { id: Station | "semua"; label: [string, string] }[] = [
  { id: "semua", label: ["Semua", "All"] },
  { id: "bar", label: ["Bar", "Bar"] },
  { id: "dapur", label: ["Dapur", "Kitchen"] },
  { id: "pastry", label: ["Pastry", "Pastry"] },
];

/** Tiket mulai kuning setelah 3 menit dan merah setelah 6 menit di tahap yang sama. */
function heat(ms: number): "ok" | "warm" | "late" {
  return ms > 6 * 60_000 ? "late" : ms > 3 * 60_000 ? "warm" : "ok";
}

function Ticket({ order, station, now, column }: { order: Order; station: Station | "semua"; now: number; column: (typeof COLUMNS)[number] }) {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const waited = now ? Math.max(0, now - since(order)) : 0;
  const lines = order.lines.filter((line) => station === "semua" || itemById(line.itemId)?.station === station);
  const ticked = order.lines.filter((line) => order.checked.includes(line.key)).length;
  const ticking = order.status === "making";
  const blocked = column.next === "done" && !order.paid;

  return (
    <article className="ticket" data-heat={heat(waited)} data-new={order.status === "new" && !order.sim && waited < 15_000}>
      <header>
        <b className="mono">#{order.no}</b>
        <span className="ticket-where">{modeLabel(order, pick)}</span>
        <time className="mono">{elapsed(waited)}</time>
      </header>
      <p className="ticket-meta">
        <span className="ticket-from">{order.channel === "web" ? (order.mode === "dinein" ? t("QR meja", "Table QR") : "Web") : t("Kasir", "POS")}</span>
        {order.name && <b>{order.name}</b>}
        {order.paid ? (
          <span className="ticket-paid">
            <Icon name="check" width={11} height={11} /> {t("lunas", "paid")}
          </span>
        ) : (
          <span className="ticket-unpaid">{t("belum bayar", "unpaid")}</span>
        )}
      </p>
      <ul>
        {lines.map((line) => {
          const item = itemById(line.itemId);
          const extras = describeOpts(line, lang);
          const on = order.checked.includes(line.key);
          const body = (
            <>
              <b className="mono">{on && ticking ? <Icon name="check" width={14} height={14} /> : line.qty}</b>
              <span>
                {item?.name[lang]}
                {extras.length > 0 && <small>{extras.join(", ")}</small>}
                {line.note && <em>{line.note}</em>}
              </span>
            </>
          );
          return (
            <li key={line.key} data-on={on && ticking}>
              {ticking ? (
                <button type="button" role="checkbox" aria-checked={on} aria-label={`${line.qty}× ${item?.name[lang]}`} onClick={() => void tell({ k: "line", order: order.id, key: line.key, on: !on }, lang)}>
                  {body}
                </button>
              ) : (
                <div>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      {order.note && <p className="ticket-note">{order.note}</p>}
      {ticking && order.lines.length > 1 && (
        <p className="ticket-progress" role="img" aria-label={t(`${ticked} dari ${order.lines.length} selesai`, `${ticked} of ${order.lines.length} done`)}>
          <i style={{ width: `${(ticked / order.lines.length) * 100}%` }} />
        </p>
      )}
      <footer>
        {column.back && (
          <button className="ticket-back" type="button" onClick={() => void tell({ k: "status", order: order.id, to: column.back! }, lang)} aria-label={t("Kembalikan satu tahap", "Move back one step")}>
            <Icon name="arrow" width={18} height={18} style={{ transform: "scaleX(-1)" }} />
          </button>
        )}
        <button className="ticket-go" type="button" data-full={ticking && ticked === order.lines.length} disabled={blocked} onClick={() => void tell({ k: "status", order: order.id, to: column.next }, lang)}>
          {blocked ? t("Tunggu bayar di kasir", "Waiting for payment") : column.action[pick]}
        </button>
      </footer>
    </article>
  );
}

export function Kds() {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const store = useStore();
  const now = useClock(1000);
  useScreen("dapur");
  const [station, setStation] = useState<Station | "semua">("semua");
  const [managing, setManaging] = useState(false);

  const today = now ? wib(now).key : "";
  const mine = store.orders.filter((order) => order.day === today);
  const open = mine.filter(inKitchen);
  const paying = mine.filter((order) => awaiting(order)).length;
  const done = mine.filter((order) => order.status === "done").sort((a, b) => b.doneAt - a.doneAt);
  const madeTimes = mine.filter((order) => order.readyAt && order.makingAt).map((order) => order.readyAt - order.makingAt);
  const average = madeTimes.length ? madeTimes.reduce((sum, value) => sum + value, 0) / madeTimes.length : 0;
  const visible = (order: Order) => station === "semua" || order.lines.some((line) => itemById(line.itemId)?.station === station);

  // Rekap lintas tiket, supaya barista bisa menyeduh beberapa gelas yang sama sekaligus.
  const batch = new Map<string, number>();
  for (const order of open) {
    if (order.status === "ready") continue;
    for (const line of order.lines) {
      if (order.checked.includes(line.key) || (station !== "semua" && itemById(line.itemId)?.station !== station)) continue;
      batch.set(line.itemId, (batch.get(line.itemId) || 0) + line.qty);
    }
  }
  const toMake = [...batch].sort((a, b) => b[1] - a[1]);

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
          <span>{t("Rata-rata buat", "Average make time")}</span>
          <b className="mono">{average ? elapsed(average) : "--:--"}</b>
        </p>
        <p className="kds-stat">
          <span>{t("Sedang bayar", "Paying now")}</span>
          <b className="mono">{paying}</b>
        </p>
        <div className="kds-switches">
          <button type="button" role="switch" aria-checked={store.autoKitchen} onClick={() => void tell({ k: "auto", on: !store.autoKitchen }, lang)}>
            <i /> {t("Dapur otomatis", "Auto kitchen")}
          </button>
          <button type="button" role="switch" aria-checked={store.simulate} onClick={() => void tell({ k: "sim", on: !store.simulate }, lang)}>
            <i /> {t("Pesanan contoh", "Sample orders")}
          </button>
          <button className="kds-ghost" type="button" onClick={() => setManaging(true)}>
            {t("Menu habis", "Sold out")}
            {store.soldOut.length > 0 && <b className="mono">{store.soldOut.length}</b>}
          </button>
          <button className="kds-add" type="button" onClick={() => void tell({ k: "sample" }, lang)}>
            <Icon name="plus" width={16} height={16} /> {t("Tambah contoh", "Add a sample")}
          </button>
        </div>
      </div>

      <div className="kds-batch" aria-label={t("Total yang harus dibuat", "Totals to make")}>
        <span>{t("Harus dibuat", "To make")}</span>
        {toMake.length === 0 ? (
          <p>{t("Tidak ada antrean", "Nothing in the queue")}</p>
        ) : (
          <ul>
            {toMake.map(([id, qty]) => (
              <li key={id}>
                <b className="mono">{qty}</b> {itemById(id)?.name[lang]}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="kds-board">
        {COLUMNS.map((column) => {
          const tickets = open.filter((order) => order.status === column.status && visible(order)).sort((a, b) => since(a) - since(b));
          return (
            <section key={column.status} className="kds-col" data-status={column.status} aria-label={column.title[pick]}>
              <header>
                <h2>{column.title[pick]}</h2>
                <span className="mono">{tickets.length}</span>
              </header>
              <div className="kds-list">
                {tickets.length === 0 && (
                  <p className="kds-empty">
                    <Icon name={column.status === "ready" ? "check" : column.status === "making" ? "flame" : "bag"} width={26} height={26} />
                    {column.empty[pick]}
                  </p>
                )}
                {tickets.map((order) => (
                  <Ticket key={order.id} order={order} station={station} now={now} column={column} />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {done.length > 0 && (
        <div className="kds-done">
          <span>{t(`${done.length} selesai hari ini`, `${done.length} done today`)}</span>
          {done.slice(0, 8).map((order) => (
            <button key={order.id} type="button" onClick={() => void tell({ k: "status", order: order.id, to: "ready" }, lang)} title={t("Kembalikan ke Siap", "Send back to Ready")}>
              <b className="mono">#{order.no}</b> {modeLabel(order, pick)}
            </button>
          ))}
        </div>
      )}
      {managing && <SoldOutModal onClose={() => setManaging(false)} />}
    </div>
  );
}
