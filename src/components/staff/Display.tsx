"use client";

import { useEffect, useState } from "react";
import { Icon, Mark } from "../Icon";
import { useLang, useT } from "../Lang";
import { Qr } from "../Qr";
import { modeLabel } from "../ReceiptPaper";
import { Alerts, SoundButton } from "./Feed";
import { itemById } from "@/content/menu";
import { rupiah } from "@/lib/i18n";
import { describeOpts, totals } from "@/lib/pricing";
import { due, openPayment } from "@/lib/room";
import type { Order } from "@/lib/room";
import { payLink, pickupLink } from "@/lib/session";
import { clock, elapsed, wib } from "@/lib/time";
import { useOrigin } from "@/lib/useOrigin";
import { useClock, useLive, useScreen, useStore } from "@/lib/useStore";

const SLIDES = ["kopi-susu-aren", "croissant", "nasi-goreng", "matcha-latte", "basque-cheesecake", "cold-brew"];

/** Foto menu yang bergantian selama kasir tidak melayani siapa pun. */
function Slides() {
  const lang = useLang();
  const [index, setIndex] = useState(0);
  const slides = SLIDES.map((id) => itemById(id)).filter((item) => item !== undefined);
  useEffect(() => {
    const timer = window.setInterval(() => setIndex((value) => (value + 1) % slides.length), 6500);
    return () => window.clearInterval(timer);
  }, [slides.length]);
  return (
    <div className="cd-slides">
      {slides.map((item, at) => (
        <figure key={item.id} data-on={at === index} aria-hidden={at !== index}>
          <img src={`/menu/${item.id}-l.webp`} alt="" loading={at < 2 ? "eager" : "lazy"} />
          <figcaption>
            <b>{item.name[lang]}</b>
            <span className="num">{rupiah(item.price)}</span>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

/** Nomor antrean: yang sedang dibuat dan yang sudah boleh diambil. */
function Board({ orders, now }: { orders: Order[]; now: number }) {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const making = orders.filter((order) => order.sentAt > 0 && (order.status === "new" || order.status === "making")).sort((a, b) => a.sentAt - b.sentAt);
  const ready = orders.filter((order) => order.status === "ready").sort((a, b) => b.readyAt - a.readyAt);
  const cell = (order: Order) => (
    <li key={order.id} data-new={order.status === "ready" && now - order.readyAt < 20_000}>
      <b className="mono">{order.no}</b>
      <small>{order.mode === "dinein" ? modeLabel(order, pick) : order.name || modeLabel(order, pick)}</small>
    </li>
  );
  return (
    <div className="cd-board">
      <section data-side="making">
        <h2>{t("Sedang dibuat", "Being made")}</h2>
        <ul>{making.slice(0, 8).map(cell)}</ul>
        {making.length === 0 && <p>{t("Tidak ada antrean", "No queue right now")}</p>}
      </section>
      <section data-side="ready">
        <h2>{t("Siap", "Ready")}</h2>
        <ul>{ready.slice(0, 8).map(cell)}</ul>
        {ready.length === 0 && <p>{t("Nomor Anda muncul di sini", "Your number shows up here")}</p>}
      </section>
    </div>
  );
}

/** Layar pelanggan di depan kasir: isi tiket, QR bayar, lalu ucapan terima kasih. Saat sepi menjadi papan antrean. */
export function CustomerDisplay() {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const store = useStore();
  const { session, link } = useLive();
  const origin = useOrigin();
  const now = useClock(1000);
  useScreen("layar");

  const { display } = store;
  const today = now ? wib(now).key : "";
  const orders = store.orders.filter((order) => order.day === today);
  const order = display?.orderId ? store.orders.find((entry) => entry.id === display.orderId) : undefined;
  const payment = order && openPayment(store, order.id);
  const thanks = Boolean(order?.paid && now - order.paidAt < 45_000);
  const charging = Boolean(order && !order.paid && order.status !== "void");
  const ticking = Boolean(display && display.lines.length > 0 && !order && now - display.at < 10 * 60_000);
  const lines = order ? order.lines : (display?.lines ?? []);
  const sum = totals(lines, { manualPercent: display?.percent ?? 0 });
  const total = order ? order.total : sum.total;
  const discount = order ? order.discount : sum.discount;
  const serving = charging || ticking || thanks;
  const share = payment ? (payment.parts[payment.paid.length] ?? 0) : order ? due(order) : 0;
  const url = payment && origin && payment.expiresAt > now ? payLink(origin, lang, session.code, payment.id) : "";

  return (
    <div className="cd" data-serving={serving}>
      <header>
        <span className="cd-brand">
          <Mark width={30} height={30} /> ADFA Cafe
        </span>
        <span className="cd-tools">
          <i className="link-dot" data-link={link} />
          <SoundButton />
          <time className="mono">{now ? clock(now, lang) : "--.--"}</time>
        </span>
      </header>

      {serving ? (
        <main className="cd-ticket">
          <section className="cd-lines">
            <h1>{order ? t(`Pesanan #${order.no}`, `Order #${order.no}`) : t("Pesanan Anda", "Your order")}</h1>
            <p>{order ? modeLabel(order, pick) : display?.mode === "dinein" ? (display.table ? t(`Meja ${display.table}`, `Table ${display.table}`) : t("Makan di sini", "Dine in")) : t("Dibawa pulang", "Takeaway")}</p>
            <ul>
              {lines.map((line) => {
                const item = itemById(line.itemId);
                const extras = describeOpts(line, lang);
                return (
                  <li key={line.key}>
                    <img src={`/menu/${line.itemId}.webp`} alt="" width={56} height={56} />
                    <span>
                      <b>
                        {line.qty} × {item?.name[lang]}
                      </b>
                      {extras.length > 0 && <small>{extras.join(", ")}</small>}
                    </span>
                    <span className="num">{(line.unit * line.qty).toLocaleString("id-ID")}</span>
                  </li>
                );
              })}
            </ul>
            {discount > 0 && (
              <p className="cd-row">
                <span>{t("Diskon", "Discount")}</span>
                <span className="num">−{rupiah(discount)}</span>
              </p>
            )}
            <p className="cd-row cd-total">
              <span>Total</span>
              <span className="num">{rupiah(total)}</span>
            </p>
          </section>

          <section className="cd-pay" data-state={thanks ? "paid" : url ? "qr" : "idle"} aria-live="polite">
            {thanks && order ? (
              <>
                <span className="cd-check">
                  <Icon name="check" width={56} height={56} />
                </span>
                <h2>{t("Pembayaran diterima", "Payment received")}</h2>
                <p>{order.name ? t(`Terima kasih, ${order.name}.`, `Thank you, ${order.name}.`) : t("Terima kasih.", "Thank you.")}</p>
                {order.pay === "tunai" && order.cash > order.total - order.got && <p className="cd-change num">{t(`Kembalian ${rupiah(order.cash - (order.total - order.got))}`, `Change ${rupiah(order.cash - (order.total - order.got))}`)}</p>}
                <p className="cd-number">
                  {t("Nomor Anda", "Your number")} <b className="mono">{order.no}</b>
                </p>
              </>
            ) : url ? (
              <>
                <h2>{t("Scan untuk bayar", "Scan to pay")}</h2>
                <div className="cd-code">
                  <Qr value={url} size={320} label={t("Kode QR pembayaran demo", "Demo payment QR code")} />
                </div>
                <p className="cd-amount num">{rupiah(share)}</p>
                <p className="cd-wait">
                  <Icon name="clock" width={18} height={18} /> <span className="num">{elapsed(payment!.expiresAt - now)}</span>
                  <span className="pill pill-amber">{t("Simulasi", "Simulation")}</span>
                </p>
              </>
            ) : (
              <>
                <img className="cd-photo" src={`/menu/${lines[lines.length - 1]?.itemId ?? "latte"}-l.webp`} alt="" />
                <h2>{t("Ada lagi?", "Anything else?")}</h2>
                <p>{t("Bisa bayar dengan QRIS, tunai, atau debit.", "You can pay by QRIS, cash or debit.")}</p>
              </>
            )}
          </section>
        </main>
      ) : (
        <main className="cd-idle">
          <section className="cd-promo">
            <Slides />
            <div className="cd-order">
              {origin && session.code ? <Qr value={pickupLink(origin, lang, session.code)} size={118} label={t("Kode QR untuk memesan dari HP", "QR code to order from a phone")} /> : <i />}
              <p>
                <b>{t("Malas antre? Pesan dari HP", "Skip the queue, order by phone")}</b>
                <small>{t("Scan, pilih, bayar, lalu ambil saat nomornya muncul.", "Scan, pick, pay, then collect when your number shows.")}</small>
              </p>
            </div>
          </section>
          <Board orders={orders} now={now} />
        </main>
      )}
      <Alerts role="layar" />
    </div>
  );
}
