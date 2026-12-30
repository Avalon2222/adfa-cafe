"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import { useLang, useT } from "../Lang";
import { Qr } from "../Qr";
import { modeLabel, PAY_LABEL, ReceiptPaper } from "../ReceiptPaper";
import { Modal } from "./Modal";
import { rupiah } from "@/lib/i18n";
import { cashSuggestions } from "@/lib/pricing";
import { due, openPayment, PAY_MS, randomCode } from "@/lib/room";
import type { Action, Order } from "@/lib/room";
import { payLink } from "@/lib/session";
import { elapsed } from "@/lib/time";
import { toast } from "@/lib/ui";
import { useOrigin } from "@/lib/useOrigin";
import { send, useClock, useLive, useStore } from "@/lib/useStore";

type Method = "qris" | "tunai" | "debit";
export type Ticket = Omit<Extract<Action, { k: "till" }>, "k" | "pay" | "cash" | "payment">;
/** Yang sedang dibayar: tiket baru dari kasir, atau pesanan yang sudah ada. */
export type Paying = { ticket: Ticket; total: number } | { orderId: string };

const METHODS: { id: Method; icon: string }[] = [
  { id: "qris", icon: "qr" },
  { id: "tunai", icon: "wallet" },
  { id: "debit", icon: "receipt" },
];

/** Kode QR di kasir: berubah sendiri menjadi lunas begitu pembeli membayar dari HP-nya. */
function QrWait({ order }: { order: Order }) {
  const lang = useLang();
  const t = useT();
  const origin = useOrigin();
  const now = useClock(1000);
  const { session, link } = useLive();
  const store = useStore();
  const [busy, setBusy] = useState(false);
  const payment = openPayment(store, order.id);
  const left = payment ? payment.expiresAt - now : 0;
  const open = Boolean(payment) && (now === 0 || left > 0);
  const url = payment && origin ? payLink(origin, lang, session.code, payment.id) : "";
  const share = payment && open ? (payment.parts[payment.paid.length] ?? 0) : due(order);

  const act = async (action: Action) => {
    setBusy(true);
    const ack = await send(action);
    setBusy(false);
    if (!ack.ok) toast(t("Belum terkirim. Coba lagi sebentar.", "It didn't go through. Try again in a moment."), "warn");
  };

  return (
    <div className="qrwait" data-open={open}>
      <div className="qrwait-code">
        {url ? <Qr value={url} size={216} label={t("Kode QR pembayaran demo", "Demo payment QR code")} /> : <span className="qrwait-blank" />}
        {!open && (
          <button className="btn btn-primary btn-sm" type="button" disabled={busy} onClick={() => void act({ k: "qr", order: order.id, payment: randomCode(6) })}>
            <Icon name="refresh" width={16} height={16} /> {t("Buat QR baru", "Get a new one")}
          </button>
        )}
      </div>
      <p className="qrwait-state" data-on={Boolean(payment?.seenAt)}>
        <span className="dot dot-live" />
        {payment && payment.seenAt && now - payment.seenAt < 90_000 ? t("Sudah discan, menunggu konfirmasi di HP pembeli", "Scanned, waiting for the guest to confirm") : t("Menunggu pembeli scan", "Waiting for the guest to scan")}
        {open && (
          <b className="num" data-late={left < 60_000}>
            {elapsed(now ? left : PAY_MS)}
          </b>
        )}
      </p>
      {payment && payment.parts.length > 1 && (
        <p className="qrwait-parts">{t(`Patungan: ${payment.paid.length} dari ${payment.parts.length} bagian masuk, berikutnya ${rupiah(share)}`, `Split bill: ${payment.paid.length} of ${payment.parts.length} shares in, next ${rupiah(share)}`)}</p>
      )}
      {payment && open && (
        <button className="qrwait-sim" type="button" disabled={busy} onClick={() => void act({ k: "pay", payment: payment.id, name: "" })}>
          <Icon name="zap" width={16} height={16} /> {t("Simulasikan pembayaran masuk", "Simulate the payment")}
        </button>
      )}
      <p className="note">
        {link === "local"
          ? t("Server demo belum terjangkau, jadi QR ini hanya bisa dibuka di peramban ini.", "The demo server can't be reached, so this code only opens in this browser.")
          : t("Ini simulasi. QR-nya bisa discan kamera HP dan membuka halaman bayar demo, tanpa uang sungguhan.", "This is a simulation. Any phone camera can scan it and it opens a demo payment page. No real money moves.")}
      </p>
    </div>
  );
}

/** Pembayaran di kasir: QRIS simulasi yang terkonfirmasi sendiri, tunai dengan kembalian, atau debit. */
export function Payment({ paying, onOrder, onPaid, onClose }: { paying: Paying; onOrder: (order: string) => void; onPaid: (order: string) => void; onClose: () => void }) {
  const t = useT();
  const store = useStore();
  const existing = "orderId" in paying ? store.orders.find((order) => order.id === paying.orderId) : undefined;
  const known = existing ? (existing.paid ? undefined : due(existing)) : "total" in paying ? paying.total : undefined;
  // Di antara "terkirim" dan "tercatat" ada jeda sesaat; angkanya tidak perlu berkedip jadi nol.
  const lastTotal = useRef(0);
  if (known !== undefined) lastTotal.current = known;
  const total = lastTotal.current;
  const showing = existing ? openPayment(store, existing.id) : undefined;
  const [method, setMethod] = useState<Method>("qris");
  const [cash, setCash] = useState(total);
  const [busy, setBusy] = useState(false);
  const told = useRef(false);
  const amount = existing?.total ?? total;

  useEffect(() => setCash(total), [total]);

  // Lunas dari HP pembeli, dari layar lain, atau dari tombol di sini: semuanya bermuara ke struk.
  useEffect(() => {
    if (existing?.paid && !told.current) {
      told.current = true;
      onPaid(existing.id);
    }
  }, [existing, onPaid]);

  const problem = (error?: string, items: string[] = []) => {
    if (error === "soldout") toast(t(`${items.length} menu di tiket ini baru saja habis`, `${items.length} item(s) on this ticket just sold out`), "warn");
    else if (error === "closed") toast(t("Pesanan ini sudah dibayar atau dibatalkan.", "This order is already paid or cancelled."), "warn");
    else toast(t("Belum terkirim. Coba lagi sebentar.", "It didn't go through. Try again in a moment."), "warn");
  };

  const confirm = async () => {
    setBusy(true);
    if ("orderId" in paying) {
      const ack = await send(method === "qris" ? { k: "qr", order: paying.orderId, payment: randomCode(6) } : { k: "cash", order: paying.orderId, pay: method, cash });
      if (!ack.ok) problem(ack.error);
    } else {
      const ack = await send({ k: "till", ...paying.ticket, pay: method, cash, payment: randomCode(6) });
      if (ack.ok && ack.order) onOrder(ack.order);
      else problem(ack.error, ack.items);
    }
    setBusy(false);
  };

  const change = cash - total;
  const ok = !busy && (method !== "tunai" || cash >= total) && !(existing && existing.paid);
  const waiting = method === "qris" && showing;

  return (
    <Modal label={t("Pembayaran", "Payment")} onClose={onClose} className="modal-pay">
      <header className="modal-head">
        <div>
          <h2>{existing ? t(`Pesanan #${existing.no}`, `Order #${existing.no}`) : t("Pembayaran", "Payment")}</h2>
          <p className="pay-total num">{rupiah(total)}</p>
          {existing && existing.got > 0 && <p>{t(`${rupiah(existing.got)} dari ${rupiah(amount)} sudah masuk`, `${rupiah(existing.got)} of ${rupiah(amount)} received`)}</p>}
        </div>
        <button className="icon-btn" type="button" onClick={onClose} aria-label={t("Tutup", "Close")}>
          <Icon name="close" />
        </button>
      </header>
      <div className="modal-body">
        <div className="paymethods" role="group" aria-label={t("Cara bayar", "Payment method")}>
          {METHODS.map((entry) => (
            <button key={entry.id} type="button" aria-pressed={method === entry.id} onClick={() => setMethod(entry.id)}>
              <Icon name={entry.icon} width={20} height={20} />
              {t(PAY_LABEL[entry.id][0], PAY_LABEL[entry.id][1])}
            </button>
          ))}
        </div>
        {method === "qris" && existing && showing && <QrWait order={existing} />}
        {method === "qris" && !showing && <p className="pos-hint">{t("QR muncul di sini dan di layar pelanggan. Begitu pembeli membayar dari HP, layar ini berubah lunas sendiri dan pesanannya masuk ke dapur.", "The code appears here and on the customer display. Once the guest pays on their phone, this screen turns to paid by itself and the order goes to the kitchen.")}</p>}
        {method === "tunai" && (
          <>
            <label className="field">
              <span>{t("Uang diterima", "Cash received")}</span>
              <input className="input pos-cash num" inputMode="numeric" value={cash ? cash.toLocaleString("id-ID") : ""} onChange={(event) => setCash(Math.min(99_999_999, Number(event.target.value.replace(/\D/g, "")) || 0))} />
            </label>
            <div className="pos-quick">
              {cashSuggestions(total).map((value) => (
                <button key={value} type="button" aria-pressed={cash === value} onClick={() => setCash(value)}>
                  {value === total ? t("Uang pas", "Exact") : rupiah(value).replace("Rp ", "")}
                </button>
              ))}
            </div>
            <p className="pos-change" data-short={change < 0}>
              <span>{change < 0 ? t("Kurang", "Short by") : t("Kembalian", "Change")}</span>
              <b className="num">{rupiah(Math.abs(change))}</b>
            </p>
          </>
        )}
        {method === "debit" && <p className="pos-hint">{t("Masukkan nominal di mesin EDC, minta pembeli menempelkan kartu, lalu tekan tombol di bawah setelah struk EDC keluar.", "Key the amount into the card terminal, have the guest tap their card, then confirm below once the terminal slip prints.")}</p>}
      </div>
      {!waiting && (
        <footer className="modal-foot">
          <button className="btn btn-primary btn-block" type="button" disabled={!ok} onClick={() => void confirm()}>
            {busy ? <span className="spinner" /> : <Icon name={method === "qris" ? "qr" : "check"} width={18} height={18} />}
            {method === "tunai" ? t("Terima tunai", "Take cash") : method === "qris" ? t("Tampilkan QR", "Show the QR code") : t("Kartu berhasil", "Card approved")}
          </button>
        </footer>
      )}
    </Modal>
  );
}

export function ReceiptModal({ order, onClose }: { order: Order; onClose: () => void }) {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const fresh = Date.now() - order.paidAt < 60_000;
  const change = order.pay === "tunai" ? order.cash - (order.total - order.got) : 0;
  return (
    <Modal label={t("Struk", "Receipt")} onClose={onClose} className="modal-receipt">
      {fresh && order.paid && (
        <div className="paidhead">
          <span className="paidhead-check">
            <Icon name="check" width={24} height={24} />
          </span>
          <p>
            <b>{change > 0 ? t(`Kembalian ${rupiah(change)}`, `Change ${rupiah(change)}`) : t(`Lunas ${rupiah(order.total)}`, `Paid ${rupiah(order.total)}`)}</b>
            <small>
              #{order.no} · {modeLabel(order, pick)} · {PAY_LABEL[order.pay][pick]}
            </small>
          </p>
        </div>
      )}
      <div className="modal-body">
        <ReceiptPaper order={order} />
      </div>
      <footer className="modal-foot">
        <button className="btn btn-ghost" type="button" onClick={() => window.print()}>
          <Icon name="print" width={18} height={18} /> {t("Cetak", "Print")}
        </button>
        <button className="btn btn-primary" type="button" onClick={onClose}>
          {t("Pesanan berikutnya", "Next order")}
        </button>
      </footer>
    </Modal>
  );
}
