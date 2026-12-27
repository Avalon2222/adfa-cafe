"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { useHref, useLang, useT } from "./Lang";
import { itemById } from "@/content/menu";
import { rupiah } from "@/lib/i18n";
import { describeOpts } from "@/lib/pricing";
import { addToCart, makingSeconds } from "@/lib/store";
import type { Order } from "@/lib/store";
import { clock, shortDate } from "@/lib/time";
import { openCart, toast } from "@/lib/ui";
import { update, useStore } from "@/lib/useStore";

const PAID: Record<Order["pay"], [string, string]> = { qris: ["Lunas · QRIS", "Paid · QRIS"], tunai: ["Lunas · tunai", "Paid · cash"], debit: ["Lunas · debit", "Paid · debit"], nanti: ["Bayar di kasir", "Pay at the counter"] };

const STEPS: { status: Order["status"]; label: [string, string] }[] = [
  { status: "new", label: ["Diterima", "Received"] },
  { status: "making", label: ["Dibuat", "Being made"] },
  { status: "ready", label: ["Siap", "Ready"] },
  { status: "done", label: ["Selesai", "Done"] },
];

function headline(order: Order, t: (id: string, en: string) => string): [string, string] {
  if (order.status === "void") return [t("Pesanan dibatalkan", "Order cancelled"), t("Hubungi kasir kalau ini keliru.", "Talk to the cashier if this is a mistake.")];
  if (order.status === "new") return [t("Pesanan diterima", "Order received"), t("Kasir sedang meneruskannya ke bar dan dapur.", "The cashier is passing it to the bar and kitchen.")];
  if (order.status === "making") return [t("Sedang dibuat", "Being made"), t("Barista dan dapur sedang mengerjakan pesanan Anda.", "The barista and kitchen are working on your order.")];
  if (order.status === "ready") {
    if (!order.paid) return [t("Siap, tinggal bayar", "Ready, payment pending"), t(`Bayar ${rupiah(order.total)} di kasir, lalu pesanan diserahkan.`, `Pay ${rupiah(order.total)} at the counter and it's yours.`)];
    if (order.mode === "dinein") return [t("Siap, sedang diantar", "Ready, on its way"), t(`Pesanan dibawa ke meja ${order.table}.`, `It's being brought to table ${order.table}.`)];
    return [t("Siap diambil", "Ready for pick-up"), t(`Sebut nomor #${order.no} di konter.`, `Give number #${order.no} at the counter.`)];
  }
  return [t("Selesai. Selamat menikmati!", "Done. Enjoy!"), t("Terima kasih sudah memesan di ADFA Cafe.", "Thank you for ordering at ADFA Cafe.")];
}

function Active({ order, now }: { order: Order; now: number }) {
  const lang = useLang();
  const t = useT();
  const href = useHref();
  const index = STEPS.findIndex((step) => step.status === order.status);
  const [title, sub] = headline(order, t);
  const total = makingSeconds(order);
  const spent = order.status === "making" ? Math.min(total, (now - order.makingAt) / 1000) : 0;
  const left = Math.max(0, Math.ceil(total - spent));
  // Garis kemajuan: tiap tahap sepertiga, tahap "dibuat" terisi mengikuti waktu.
  const progress = order.status === "done" ? 1 : order.status === "ready" ? 2 / 3 : order.status === "making" ? 1 / 3 + (spent / total) / 3 : 0.04;
  const times = [order.at, order.makingAt, order.readyAt, order.doneAt];

  return (
    <article className="track card" data-status={order.status}>
      <header className="track-head">
        <div>
          <p className="eyebrow">
            {order.mode === "dinein" ? t(`Makan di sini · meja ${order.table}`, `Dine in · table ${order.table}`) : t(`Ambil sendiri · ${order.pickupNext ? "besok " : ""}${order.pickupAt.replace(":", ".")}`, `Pick-up · ${order.pickupNext ? "tomorrow " : ""}${order.pickupAt}`)}
          </p>
          <h2 className="display track-title">{title}</h2>
          <p className="track-sub">{sub}</p>
        </div>
        <p className="track-no mono">
          <small>{t("Nomor", "Number")}</small>#{order.no}
        </p>
      </header>

      <ol className="track-steps" style={{ ["--progress" as string]: progress.toFixed(3) }}>
        {STEPS.map((step, position) => (
          <li key={step.status} data-state={position < index ? "done" : position === index ? "now" : "todo"}>
            <span className="track-node">{position < index || order.status === "done" ? <Icon name="check" width={14} height={14} /> : null}</span>
            <span className="track-label">{t(step.label[0], step.label[1])}</span>
            <span className="track-time mono">{times[position] ? clock(times[position]!, lang) : "–"}</span>
          </li>
        ))}
      </ol>

      {order.status === "making" && (
        <p className="track-eta">
          <Icon name="clock" width={16} height={16} />
          {left > 0 ? t(`Perkiraan siap ${left} detik lagi`, `About ${left} ${left === 1 ? "second" : "seconds"} to go`) : t("Sebentar lagi siap", "Nearly ready")}
        </p>
      )}

      <ul className="track-lines">
        {order.lines.map((line) => {
          const item = itemById(line.itemId);
          if (!item) return null;
          const extras = describeOpts(line, lang);
          return (
            <li key={line.key}>
              <span className="mono">{line.qty}×</span>
              <span>
                {item.name[lang]}
                {(extras.length > 0 || line.note) && <small>{[...extras, line.note && `“${line.note}”`].filter(Boolean).join(" · ")}</small>}
              </span>
              <span className="num">{rupiah(line.unit * line.qty)}</span>
            </li>
          );
        })}
      </ul>
      <footer className="track-foot">
        <span className={`pill ${order.paid ? "pill-green" : "pill-amber"}`}>{t(...PAID[order.paid ? order.pay : "nanti"])}</span>
        {order.stamps > 0 && order.paid && <span className="pill pill-accent">{t(`+${order.stamps} stempel`, `+${order.stamps} ${order.stamps === 1 ? "stamp" : "stamps"}`)}</span>}
        <span className="track-total num">{rupiah(order.total)}</span>
      </footer>
      {order.status !== "done" && (
        <p className="track-demo">
          <Icon name="info" width={16} height={16} />
          <span>
            {t("Di demo ini dapur berjalan otomatis dan dipercepat. Ingin menggerakkannya sendiri? Buka ", "In this demo the kitchen runs by itself and faster than real life. Want to drive it yourself? Open the ")}
            <Link href={href("/dapur")} target="_blank">
              {t("layar dapur", "kitchen display")}
            </Link>
            {t(" atau ", " or the ")}
            <Link href={href("/kasir")} target="_blank">
              {t("kasir", "point of sale")}
            </Link>
            {t(" di tab lain, pesanan ini muncul di sana.", " in another tab: this order shows up there.")}
          </span>
        </p>
      )}
    </article>
  );
}

export function OrderTracker() {
  const lang = useLang();
  const t = useT();
  const href = useHref();
  const store = useStore();
  const [now, setNow] = useState(0);

  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const mine = store.orders.filter((order) => !order.sim && order.channel === "web");
  const active = mine.filter((order) => order.status !== "done" && order.status !== "void");
  // Pesanan yang baru saja selesai tetap ditampilkan besar selama lima menit.
  const fresh = mine.filter((order) => order.status === "done" && now - order.doneAt < 5 * 60_000);
  const past = mine.filter((order) => !active.includes(order) && !fresh.includes(order));

  const again = (order: Order) => {
    update((state) => order.lines.reduce((next, line) => addToCart(next, line.itemId, line.qty, line.opts, line.note), state));
    toast(t("Isi pesanan itu masuk keranjang", "Those items are back in your cart"));
    openCart();
  };

  if (!store.ready) return <div className="track-skeleton card" aria-hidden="true" />;

  return (
    <div className="tracker">
      {active.length + fresh.length === 0 ? (
        <div className="empty card">
          <Icon name="cup" width={34} height={34} />
          <p>{t("Belum ada pesanan yang sedang berjalan.", "No orders in progress.")}</p>
          <Link className="btn btn-primary" href={href("/menu")}>
            {t("Pesan dari menu", "Order from the menu")}
          </Link>
        </div>
      ) : (
        [...active, ...fresh].map((order) => <Active key={order.id} order={order} now={now} />)
      )}

      {past.length > 0 && (
        <section className="history">
          <h2 className="display">{t("Riwayat pesanan", "Order history")}</h2>
          <ul>
            {past.map((order) => (
              <li key={order.id} className="card">
                <div>
                  <p className="mono history-when">
                    #{order.no} · {shortDate(order.day, lang)} · {clock(order.at, lang)}
                  </p>
                  <p className="history-items">
                    {order.lines
                      .map((line) => `${line.qty}× ${itemById(line.itemId)?.name[lang] || ""}`)
                      .join(", ")}
                  </p>
                </div>
                <div className="history-side">
                  <span className="num">{rupiah(order.total)}</span>
                  <button className="btn btn-ghost btn-sm" type="button" onClick={() => again(order)}>
                    <Icon name="refresh" width={15} height={15} /> {t("Pesan lagi", "Order again")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
