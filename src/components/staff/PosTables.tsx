"use client";

import { useMemo, useState } from "react";
import { FloorPlan } from "../FloorPlan";
import { Icon } from "../Icon";
import { useLang, useT } from "../Lang";
import { Qr } from "../Qr";
import { CALL_LABEL } from "../TableBar";
import { tell } from "./Calls";
import { ago } from "./Feed";
import { OrderActions, StatusPill } from "./PosOrders";
import { TABLES, tableById, ZONES } from "@/content/floor";
import { itemById } from "@/content/menu";
import { rupiah } from "@/lib/i18n";
import { DEMO_TABLE, due, tableState } from "@/lib/room";
import type { Order, TableState } from "@/lib/room";
import { tableLink } from "@/lib/session";
import { elapsed } from "@/lib/time";
import { useOrigin } from "@/lib/useOrigin";
import { useClock, useLive, useStore } from "@/lib/useStore";

export const TABLE_LABEL: Record<TableState, [string, string]> = {
  free: ["Kosong", "Free"],
  browsing: ["Lihat menu", "Browsing"],
  waiting: ["Bayar QR", "Paying"],
  unpaid: ["Belum bayar", "Unpaid"],
  cooking: ["Dibuat", "Making"],
  ready: ["Antar", "Serve"],
  eating: ["Makan", "Dining"],
  call: ["Panggil", "Calling"],
};

/** Denah langsung: warna meja berubah saat tamu memindai, memesan, membayar, atau memanggil. */
const URGENT = ["call", "ready", "waiting", "unpaid", "cooking"] as const;

export function PosTables({ onPay, onReceipt, onSell }: { onPay: (id: string) => void; onReceipt: (order: Order) => void; onSell: (table: string) => void }) {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const store = useStore();
  const { peers, session } = useLive();
  const origin = useOrigin();
  const now = useClock(1000);
  const [picked, setId] = useState("");
  const minute = Math.floor(now / 5000);
  const seated = useMemo(() => [...peers.guests.map((guest) => guest.table).filter(Boolean), ...store.feed.filter((entry) => entry.kind === "seat" && minute * 5000 - entry.at < 5 * 60_000).map((entry) => entry.table || "")], [peers.guests, store.feed, minute]);
  const states = useMemo(() => new Map(TABLES.map((table) => [table.id, tableState(store, table.id, minute * 5000, seated)])), [store, minute, seated]);
  // Sebelum ada yang dipilih, yang dibuka meja yang paling butuh perhatian.
  const id = picked || URGENT.map((state) => TABLES.find((table) => states.get(table.id)!.state === state)?.id).find(Boolean) || DEMO_TABLE;
  const table = tableById(id)!;
  const chosen = states.get(id)!;
  const phones = peers.guests.filter((guest) => guest.table === id).length;
  const url = origin && session.code ? tableLink(origin, lang, session.code, id) : "";
  const used = [...states.values()].filter((entry) => entry.state !== "free").length;

  return (
    <section className="tables" aria-label={t("Meja", "Tables")}>
      <div className="tables-plan card">
        <header>
          <h2>{t("Denah langsung", "Live floor plan")}</h2>
          <p>{t(`${used} dari ${TABLES.length} meja terpakai`, `${used} of ${TABLES.length} tables in use`)}</p>
        </header>
        <FloorPlan
          pressed={id}
          stateOf={(entry) => `live-${states.get(entry.id)!.state}`}
          labelOf={(entry) => `${t("Meja", "Table")} ${entry.id}, ${TABLE_LABEL[states.get(entry.id)!.state][pick]}`}
          noteOf={(entry) => {
            const state = states.get(entry.id)!.state;
            return state === "free" ? "" : TABLE_LABEL[state][pick];
          }}
          onPick={(entry) => setId(entry.id)}
        >
          {(entry, top) => (
            <>
              {entry.id === id && <rect className="plan-ring" x={top.x - 5} y={top.y - 5} width={top.width + 10} height={top.height + 10} rx={entry.round ? top.width / 2 + 5 : 14} />}
              {peers.guests.some((guest) => guest.table === entry.id) && <circle className="plan-phone" cx={top.x + top.width - 3} cy={top.y + 3} r="8" />}
            </>
          )}
        </FloorPlan>
        <ul className="plan-legend tables-legend" aria-hidden="true">
          {(["browsing", "waiting", "cooking", "ready", "eating", "unpaid", "call"] as TableState[]).map((state) => (
            <li key={state} data-state={`live-${state}`}>
              {TABLE_LABEL[state][pick]}
            </li>
          ))}
        </ul>
      </div>

      <aside className="tables-side card" aria-live="polite">
        <header>
          <span className="tables-no" data-state={`live-${chosen.state}`}>
            {table.id}
          </span>
          <p>
            <b>{TABLE_LABEL[chosen.state][pick]}</b>
            <small>
              {ZONES[table.zone].name[lang]} · {t(`${table.seats} kursi`, `${table.seats} seats`)}
              {chosen.since > 0 && now > 0 && ` · ${elapsed(now - chosen.since)}`}
            </small>
          </p>
          {phones > 0 && (
            <span className="pill pill-green">
              <Icon name="phone" width={13} height={13} /> {t("HP terhubung", "Phone connected")}
            </span>
          )}
        </header>

        {chosen.calls.map((call) => (
          <div key={call.id} className="tables-call">
            <Icon name={CALL_LABEL[call.kind].icon} width={18} height={18} />
            <p>
              <b>{CALL_LABEL[call.kind].ask[pick]}</b>
              <small>{ago(call.at, now, lang)}</small>
            </p>
            <button className="btn btn-dark btn-sm" type="button" onClick={() => void tell({ k: "answer", call: call.id }, lang)}>
              {t("Selesai", "Done")}
            </button>
          </div>
        ))}

        {chosen.orders.map((order) => (
          <article key={order.id} className="tables-order">
            <header>
              <b className="mono">#{order.no}</b>
              <StatusPill order={order} />
              <span className="num">{rupiah(order.total)}</span>
            </header>
            <p>{order.lines.map((line) => `${line.qty}× ${itemById(line.itemId)?.name[lang]}`).join(", ")}</p>
            {!order.paid && <p className="tables-due">{t(`Belum bayar ${rupiah(due(order))}`, `${rupiah(due(order))} unpaid`)}</p>}
            <div>
              <OrderActions order={order} onPay={onPay} onReceipt={onReceipt} />
            </div>
          </article>
        ))}

        {chosen.orders.length === 0 && chosen.calls.length === 0 && <p className="tables-none">{chosen.state === "browsing" ? t("Tamu sedang melihat menu di HP-nya.", "The guest is browsing the menu on their phone.") : t("Belum ada pesanan di meja ini.", "No order at this table yet.")}</p>}

        <button className="btn btn-ghost btn-block" type="button" onClick={() => onSell(id)}>
          <Icon name="plus" width={17} height={17} /> {t(`Pesankan untuk meja ${id}`, `Order for table ${id}`)}
        </button>

        <div className="tables-qr">
          {url ? <Qr value={url} size={104} label={t(`Kode QR meja ${id}`, `QR code for table ${id}`)} /> : <span className="screenqr-blank" style={{ width: 104, height: 104 }} />}
          <p>
            <b>{t(`QR meja ${id}`, `Table ${id} QR code`)}</b>
            <small>{t("Scan pakai HP: menu terbuka dengan nomor meja ini, dan pesanannya masuk ke layar ini.", "Scan it with a phone: the menu opens with this table set, and the order lands on this screen.")}</small>
          </p>
        </div>
      </aside>
    </section>
  );
}
