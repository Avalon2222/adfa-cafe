"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "./Icon";
import { useHref, useLang, useT } from "./Lang";
import { PayCard } from "./PayCard";
import { ReceiptPaper } from "./ReceiptPaper";
import { ServiceCalls } from "./TableBar";
import { itemById } from "@/content/menu";
import { rupiah } from "@/lib/i18n";
import { describeOpts } from "@/lib/pricing";
import { awaiting, makingSeconds, openPayment, randomCode, RATING_WORDS } from "@/lib/room";
import { addToCart, myOrders, runningOrders } from "@/lib/store";
import type { Order } from "@/lib/store";
import { clock, shortDate } from "@/lib/time";
import { openCart, toast } from "@/lib/ui";
import { deviceId, send, update, useClock, useLive, useStore } from "@/lib/useStore";

const PAID: Record<Order["pay"], [string, string]> = { qris: ["Lunas · QRIS", "Paid · QRIS"], tunai: ["Lunas · tunai", "Paid · cash"], debit: ["Lunas · debit", "Paid · debit"], nanti: ["Bayar di kasir", "Pay at the counter"] };

const STEPS: { status: Order["status"]; label: [string, string] }[] = [
  { status: "new", label: ["Diterima", "Received"] },
  { status: "making", label: ["Dibuat", "Being made"] },
  { status: "ready", label: ["Siap", "Ready"] },
  { status: "done", label: ["Selesai", "Done"] },
];

function headline(order: Order, t: (id: string, en: string) => string): [string, string] {
  if (order.status === "void") return [t("Pesanan dibatalkan", "Order cancelled"), order.paid || order.got > 0 ? t(`Pembayaran ${rupiah(order.paid ? order.total : order.got)} dikembalikan. Hubungi kasir kalau ini keliru.`, `Your payment of ${rupiah(order.paid ? order.total : order.got)} has been refunded. Talk to the cashier if this is a mistake.`) : t("Hubungi kasir kalau ini keliru.", "Talk to the cashier if this is a mistake.")];
  if (awaiting(order)) return [t("Tinggal bayar", "Just the payment left"), t("Begitu lunas, pesanan langsung masuk ke kasir dan dapur.", "Once it's paid, the order goes straight to the cashier and kitchen.")];
  if (order.status === "new") return [order.paid ? t("Lunas, pesanan dikonfirmasi", "Paid and confirmed") : t("Pesanan diterima", "Order received"), t("Sudah tampil di layar kasir dan dapur.", "It's on the cashier's and the kitchen's screens.")];
  if (order.status === "making") return [t("Sedang dibuat", "Being made"), t("Barista dan dapur sedang mengerjakan pesanan Anda.", "The barista and kitchen are working on your order.")];
  if (order.status === "ready") {
    if (!order.paid) return [t("Siap, tinggal bayar", "Ready, payment pending"), t(`Bayar ${rupiah(order.total)} di kasir, lalu pesanan diserahkan.`, `Pay ${rupiah(order.total)} at the counter and it's yours.`)];
    if (order.mode === "dinein") return [t("Siap, sedang diantar", "Ready, on its way"), t(`Pesanan dibawa ke meja ${order.table}.`, `It's being brought to table ${order.table}.`)];
    return [t("Siap diambil", "Ready for pick-up"), t(`Sebut nomor #${order.no} di konter.`, `Give number #${order.no} at the counter.`)];
  }
  return [t("Selesai. Selamat menikmati!", "Done. Enjoy!"), t("Terima kasih sudah memesan di ADFA Cafe.", "Thank you for ordering at ADFA Cafe.")];
}

const WORDS: Record<string, [string, string]> = { enak: ["Enak", "Tasty"], cepat: ["Cepat", "Quick"], ramah: ["Ramah", "Friendly"], bersih: ["Bersih", "Clean"], lama: ["Lama", "Slow"], "kurang-pas": ["Kurang pas", "Not quite right"] };

/** Penilaian setelah pesanan selesai. Hasilnya langsung tampil di dashboard pemilik. */
function Rate({ order }: { order: Order }) {
  const t = useT();
  const [stars, setStars] = useState(0);
  const [words, setWords] = useState<string[]>([]);
  if (order.rating) {
    return (
      <p className="rate-done">
        <Stars value={order.rating.stars} /> {t("Terima kasih, penilaian Anda sudah sampai ke pemilik kafe.", "Thank you, your rating has reached the owner.")}
      </p>
    );
  }
  return (
    <div className="rate">
      <b>{t("Bagaimana pesanannya?", "How was it?")}</b>
      <div className="rate-stars" role="radiogroup" aria-label={t("Nilai pesanan", "Rate the order")}>
        {[1, 2, 3, 4, 5].map((value) => (
          <button key={value} type="button" role="radio" aria-checked={stars === value} aria-label={t(`${value} bintang`, `${value} ${value === 1 ? "star" : "stars"}`)} data-on={value <= stars} onClick={() => setStars(value)}>
            <Icon name="star" width={28} height={28} />
          </button>
        ))}
      </div>
      {stars > 0 && (
        <>
          <div className="rate-words">
            {RATING_WORDS.map((word) => (
              <button key={word} type="button" className="chip" aria-pressed={words.includes(word)} onClick={() => setWords((now) => (now.includes(word) ? now.filter((entry) => entry !== word) : [...now, word].slice(-4)))}>
                {t(...WORDS[word]!)}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-dark btn-sm" onClick={() => void send({ k: "rate", order: order.id, stars, words })}>
            {t("Kirim penilaian", "Send rating")}
          </button>
        </>
      )}
    </div>
  );
}

export function Stars({ value }: { value: number }) {
  return (
    <span className="stars" role="img" aria-label={`${value} / 5`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Icon key={star} name="star" width={15} height={15} data-on={star <= Math.round(value)} />
      ))}
    </span>
  );
}

function Active({ order, now, onCancel }: { order: Order; now: number; onCancel: () => void }) {
  const lang = useLang();
  const t = useT();
  const href = useHref();
  const store = useStore();
  const { peers, session } = useLive();
  const [paper, setPaper] = useState(false);
  const index = STEPS.findIndex((step) => step.status === order.status);
  const [title, sub] = headline(order, t);
  const waiting = awaiting(order);
  const payment = openPayment(store, order.id) ?? (waiting ? store.payments.find((entry) => entry.orderId === order.id) : undefined);
  const total = makingSeconds(order);
  const spent = order.status === "making" ? Math.min(total, Math.max(0, now - order.makingAt) / 1000) : 0;
  const left = Math.max(0, Math.ceil(total - spent));
  // Garis kemajuan: tiap tahap sepertiga, tahap "dibuat" terisi mengikuti waktu.
  const progress = order.status === "done" ? 1 : order.status === "ready" ? 2 / 3 : order.status === "making" ? 1 / 3 + (spent / total) / 3 : 0.04;
  const times = [order.sentAt, order.makingAt, order.readyAt, order.doneAt];

  return (
    <article className="track card" data-status={waiting ? "waiting" : order.status}>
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

      {waiting ? (
        <PayCard order={order} payment={payment} now={now} onCancel={onCancel} />
      ) : order.status === "void" ? null : (
        <>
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
              {peers.hands ? t("Menunggu dapur menekan tombol Siap", "Waiting for the kitchen to mark it ready") : left > 0 ? t(`Perkiraan siap ${left} detik lagi`, `About ${left} ${left === 1 ? "second" : "seconds"} to go`) : t("Sebentar lagi siap", "Nearly ready")}
            </p>
          )}
          {order.status === "done" && <Rate order={order} />}
          {!order.paid && order.status !== "done" && (payment ? <PayCard order={order} payment={payment} now={now} /> : <PayLater order={order} />)}
        </>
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
        <span className={`pill ${order.status === "void" ? "pill-red" : order.paid ? "pill-green" : "pill-amber"}`}>{order.status === "void" ? t("Dibatalkan", "Cancelled") : order.paid ? t(...PAID[order.pay]) : waiting ? t("Menunggu bayar", "Awaiting payment") : t(...PAID.nanti)}</span>
        {order.stamps > 0 && order.paid && <span className="pill pill-accent">{t(`+${order.stamps} stempel`, `+${order.stamps} ${order.stamps === 1 ? "stamp" : "stamps"}`)}</span>}
        {order.paid && (
          <button type="button" className="link track-receipt" aria-expanded={paper} onClick={() => setPaper((value) => !value)}>
            <Icon name="receipt" width={16} height={16} /> {paper ? t("Tutup struk", "Hide receipt") : t("Struk digital", "Digital receipt")}
          </button>
        )}
        <span className="track-total num">{rupiah(order.total)}</span>
      </footer>
      {paper && order.paid && (
        <div className="track-paper">
          <ReceiptPaper order={order} />
        </div>
      )}
      {order.mode === "dinein" && order.table && !waiting && order.status !== "void" && (
        <div className="track-help">
          <b>{t("Butuh sesuatu di meja?", "Need anything at the table?")}</b>
          <ServiceCalls table={order.table} />
        </div>
      )}
      {order.status !== "done" && order.status !== "void" && !waiting && !session.guest && (
        <p className="track-demo">
          <Icon name="info" width={16} height={16} />
          <span>
            {peers.hands
              ? t("Layar kasir atau dapur sedang terbuka, jadi pesanan ini maju saat tombolnya ditekan di sana. ", "A cashier or kitchen screen is open, so this order moves when someone presses the button there. ")
              : t("Belum ada layar dapur yang terbuka, jadi pesanan ini maju sendiri dan dipercepat. ", "No kitchen screen is open, so this order moves along by itself, faster than real life. ")}
            <Link href={href("/demo")}>{t("Lihat semua layar sekaligus di panggung demo", "See every screen at once on the demo stage")}</Link>
          </span>
        </p>
      )}
    </article>
  );
}

/** Pesanan yang tadinya mau dibayar di kasir tetap bisa dilunasi dari meja. */
function PayLater({ order }: { order: Order }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const pay = async () => {
    setBusy(true);
    const ack = await send({ k: "qr", order: order.id, payment: randomCode(6), parts: 1 });
    setBusy(false);
    if (!ack.ok) toast(t("QR belum bisa dibuat. Coba lagi sebentar.", "Couldn't create the QR code. Try again in a moment."), "warn");
  };
  return (
    <div className="paylater">
      <p>
        <b>{t("Belum dibayar", "Not paid yet")}</b>
        <small>{t("Bayar di kasir, atau langsung dari sini pakai QR.", "Pay at the counter, or right here with a QR code.")}</small>
      </p>
      <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void pay()}>
        <Icon name="qr" width={17} height={17} /> {t("Bayar pakai QR", "Pay with QR")}
      </button>
    </div>
  );
}

export function OrderTracker() {
  const lang = useLang();
  const t = useT();
  const href = useHref();
  const store = useStore();
  const { link } = useLive();
  const now = useClock();
  const settled = link === "live" || link === "local" || link === "lost";

  const mine = myOrders(store, store.ready ? deviceId() : "");
  const active = runningOrders(store, store.ready ? deviceId() : "", settled, now || Date.now());
  // Pesanan yang baru selesai tetap ditampilkan besar selama sepuluh menit, supaya bisa dinilai. Yang dibatalkan kasir juga.
  const fresh = mine.filter((order) => (order.status === "done" || (order.status === "void" && order.sentAt > 0)) && now - order.doneAt < 10 * 60_000);
  const past = mine.filter((order) => !active.includes(order) && !fresh.includes(order) && !(order.status === "void" && !order.paid && order.got === 0));

  const refill = (order: Order) => update((state) => order.lines.reduce((next, line) => addToCart(next, line.itemId, line.qty, line.opts, line.note), state));
  const again = (order: Order) => {
    refill(order);
    toast(t("Isi pesanan itu masuk keranjang", "Those items are back in your cart"));
    openCart();
  };
  const cancel = async (order: Order) => {
    const ack = await send({ k: "void", order: order.id });
    if (!ack.ok) return toast(t("Pesanan ini sudah tidak bisa dibatalkan dari sini.", "This order can't be cancelled from here any more."), "warn");
    refill(order);
    toast(t("Pesanan dibatalkan, isinya kembali ke keranjang.", "Order cancelled. The items are back in your cart."), "info");
  };

  if (!store.ready) return <div className="track-skeleton card" aria-hidden="true" />;

  return (
    <div className="tracker">
      <LinkNote />
      {active.length + fresh.length === 0 ? (
        <div className="empty card">
          <Icon name="cup" width={34} height={34} />
          <p>{t("Belum ada pesanan yang sedang berjalan.", "No orders in progress.")}</p>
          <Link className="btn btn-primary" href={href("/menu")}>
            {t("Pesan dari menu", "Order from the menu")}
          </Link>
        </div>
      ) : (
        [...active, ...fresh].map((order) => <Active key={order.id} order={order} now={now} onCancel={() => void cancel(order)} />)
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
                    {order.status === "void" && ` · ${t("dibatalkan", "cancelled")}`}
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

/** Keadaan sambungan ke sesi demo, hanya saat perlu diketahui. */
export function LinkNote() {
  const t = useT();
  const { link } = useLive();
  if (link !== "lost" && link !== "local") return null;
  return (
    <p className="linknote" data-link={link} role="status">
      <Icon name="wifi" width={17} height={17} />
      {link === "lost" ? t("Sambungan terputus, sedang menyambung lagi…", "Connection lost, reconnecting…") : t("Server demo sedang tidak terjangkau. Semuanya tetap jalan, tapi hanya di peramban ini.", "The demo server can't be reached. Everything still works, but only in this browser.")}
    </p>
  );
}
