"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon } from "../Icon";
import { useLang, useT } from "../Lang";
import { modeLabel, PAY_LABEL } from "../ReceiptPaper";
import { tell } from "./Calls";
import { itemById } from "@/content/menu";
import { rupiah } from "@/lib/i18n";
import { awaiting, nextStatus, openPayment, since } from "@/lib/room";
import type { Order } from "@/lib/room";
import { clock, elapsed, wib } from "@/lib/time";
import { useClock, useStore } from "@/lib/useStore";

export const STATUS_LABEL: Record<Order["status"], [string, string]> = {
  new: ["Baru", "New"],
  making: ["Dibuat", "Making"],
  ready: ["Siap", "Ready"],
  done: ["Selesai", "Done"],
  void: ["Batal", "Void"],
};

const NEXT_LABEL: Record<string, [string, string]> = { making: ["Mulai buat", "Start"], ready: ["Tandai siap", "Mark ready"], done: ["Selesai", "Complete"] };

export function StatusPill({ order }: { order: Order }) {
  const pick = useLang() === "en" ? 1 : 0;
  if (awaiting(order)) return <span className="pill pill-amber">{["Menunggu bayar", "Awaiting payment"][pick]}</span>;
  return <span className={`pill ${order.status === "done" ? "pill-line" : order.status === "void" ? "pill-red" : order.status === "ready" ? "pill-green" : "pill-ink"}`}>{STATUS_LABEL[order.status][pick]}</span>;
}

/** Tombol lanjutan untuk satu pesanan: terima bayar, maju satu tahap, batalkan, dan struk. */
export function OrderActions({ order, onPay, onReceipt }: { order: Order; onPay: (id: string) => void; onReceipt: (order: Order) => void }) {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const [asking, setAsking] = useState(false);
  const next = nextStatus(order.status);
  const money = order.paid ? order.total : order.got;

  useEffect(() => {
    if (!asking) return;
    const timer = window.setTimeout(() => setAsking(false), 5000);
    return () => window.clearTimeout(timer);
  }, [asking]);

  if (order.status === "void") return null;
  return (
    <>
      {!order.paid && (
        <button className="btn btn-primary btn-sm" type="button" onClick={() => onPay(order.id)}>
          {t("Terima bayar", "Take payment")}
        </button>
      )}
      {next && !awaiting(order) && (next !== "done" || order.paid) && (
        <button className="btn btn-ghost btn-sm" type="button" onClick={() => void tell({ k: "status", order: order.id, to: next }, lang)}>
          {NEXT_LABEL[next]![pick]}
        </button>
      )}
      {(order.status === "new" || (order.status !== "done" && asking)) && (
        <button
          className="btn btn-ghost btn-sm"
          data-danger={asking}
          type="button"
          onClick={() => {
            if (!asking) return setAsking(true);
            setAsking(false);
            void tell({ k: "void", order: order.id }, lang);
          }}
        >
          {asking ? (money ? t(`Kembalikan ${rupiah(money)}?`, `Refund ${rupiah(money)}?`) : t("Yakin batal?", "Sure?")) : t("Batalkan", "Void")}
        </button>
      )}
      {order.paid && (
        <button className="icon-btn" type="button" onClick={() => onReceipt(order)} aria-label={t(`Struk pesanan ${order.no}`, `Receipt for order ${order.no}`)}>
          <Icon name="print" width={18} height={18} />
        </button>
      )}
    </>
  );
}

type Filter = "semua" | "jalan" | "belum" | "selesai";

/** Daftar pesanan hari ini dari semua jalur: QR meja, web, dan kasir. */
export function PosOrders({ onPay, onReceipt }: { onPay: (id: string) => void; onReceipt: (order: Order) => void }) {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const store = useStore();
  const now = useClock(1000);
  const [filter, setFilter] = useState<Filter>("semua");
  const today = now ? wib(now).key : "";
  const orders = useMemo(() => (store.orders.filter((order) => order.day === today)), [store, today]);
  const match = (order: Order, by: Filter) => (by === "semua" ? true : by === "jalan" ? order.status !== "done" && order.status !== "void" : by === "belum" ? !order.paid && order.status !== "void" : order.status === "done");
  const shown = orders.filter((order) => match(order, filter));
  const filters: { id: Filter; label: string }[] = [
    { id: "semua", label: t("Semua", "All") },
    { id: "jalan", label: t("Berjalan", "In progress") },
    { id: "belum", label: t("Belum bayar", "Unpaid") },
    { id: "selesai", label: t("Selesai", "Done") },
  ];

  return (
    <section className="pos-orders" aria-label={t("Pesanan hari ini", "Today's orders")}>
      <header className="pos-orders-head">
        <h2>{t("Pesanan hari ini", "Today's orders")}</h2>
        <div className="pos-cats" role="group" aria-label={t("Saring pesanan", "Filter orders")}>
          {filters.map((entry) => (
            <button key={entry.id} type="button" aria-pressed={filter === entry.id} onClick={() => setFilter(entry.id)}>
              {entry.label} <small className="num">{orders.filter((order) => match(order, entry.id)).length}</small>
            </button>
          ))}
        </div>
      </header>
      {shown.length === 0 ? (
        <div className="empty card">
          <Icon name="bell" width={30} height={30} />
          <p>{filter === "semua" ? t("Belum ada pesanan. Pesanan dari QR meja, web, dan kasir muncul di sini.", "No orders yet. Orders from table QR codes, the web and the POS show up here.") : t("Tidak ada pesanan di saringan ini.", "Nothing matches this filter.")}</p>
        </div>
      ) : (
        <div className="pos-table-wrap">
          <table className="pos-table">
            <thead>
              <tr>
                <th>No.</th>
                <th>{t("Jam", "Time")}</th>
                <th>{t("Asal", "Source")}</th>
                <th>{t("Isi", "Items")}</th>
                <th className="right">Total</th>
                <th>{t("Bayar", "Payment")}</th>
                <th>Status</th>
                <th>
                  <span className="sr">{t("Aksi", "Actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((order) => {
                const payment = openPayment(store, order.id);
                const active = order.status !== "done" && order.status !== "void";
                return (
                  <tr key={order.id} data-status={order.status} data-new={!order.sim && now > 0 && now - order.at < 12_000}>
                    <td className="mono">#{order.no}</td>
                    <td className="mono">{clock(order.at, lang)}</td>
                    <td>
                      <span className={`pill ${order.channel === "web" ? "pill-accent" : "pill-line"}`}>{order.channel === "web" ? (order.mode === "dinein" ? t("QR meja", "Table QR") : "Web") : t("Kasir", "POS")}</span>
                      <small>
                        {modeLabel(order, pick)}
                        {order.name ? ` · ${order.name}` : ""}
                      </small>
                    </td>
                    <td className="pos-table-items">
                      {order.lines.map((line) => `${line.qty}× ${itemById(line.itemId)?.name[lang]}`).join(", ")}
                      {order.note && <small className="pos-table-note">{order.note}</small>}
                    </td>
                    <td className="num right">{rupiah(order.total)}</td>
                    <td>
                      <span className={`pill ${order.paid ? "pill-green" : "pill-amber"}`}>
                        {order.paid && <Icon name="check" width={12} height={12} />}
                        {order.paid ? PAY_LABEL[order.pay][pick] : payment && payment.expiresAt > now ? `QR ${elapsed(payment.expiresAt - now)}` : payment || order.pay === "qris" ? t("QR kedaluwarsa", "QR expired") : PAY_LABEL.nanti[pick]}
                      </span>
                      {!order.paid && order.got > 0 && <small>{t(`${rupiah(order.got)} masuk`, `${rupiah(order.got)} received`)}</small>}
                    </td>
                    <td>
                      <StatusPill order={order} />
                      {active && !awaiting(order) && now > 0 && <small className="mono">{elapsed(now - since(order))}</small>}
                      {order.rating && <small>{"★".repeat(order.rating.stars)}</small>}
                    </td>
                    <td className="pos-actions">
                      <OrderActions order={order} onPay={onPay} onReceipt={onReceipt} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
