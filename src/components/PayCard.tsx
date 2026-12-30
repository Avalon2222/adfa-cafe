"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "./Icon";
import { useHref, useLang, useT } from "./Lang";
import { Qr } from "./Qr";
import { rupiah } from "@/lib/i18n";
import { due, MAX_PARTS, PAY_MS, randomCode, splitParts } from "@/lib/room";
import type { Order, Payment } from "@/lib/room";
import { payLink } from "@/lib/session";
import { elapsed } from "@/lib/time";
import { toast } from "@/lib/ui";
import { useOrigin } from "@/lib/useOrigin";
import { send, useLive } from "@/lib/useStore";

/** Kode QR pembayaran yang menunggu: berlaku sepuluh menit, bisa dipecah, dan memperbarui dirinya sendiri. */
export function PayCard({ order, payment, now, onCancel }: { order: Order; payment: Payment | undefined; now: number; onCancel?: () => void }) {
  const lang = useLang();
  const t = useT();
  const href = useHref();
  const origin = useOrigin();
  const { link, session } = useLive();
  const [busy, setBusy] = useState(false);
  const left = payment ? payment.expiresAt - now : 0;
  const open = payment?.status === "open" && (now === 0 || left > 0);
  const paidParts = payment?.paid.length ?? 0;
  const people = payment?.parts.length ?? 1;
  const amount = due(order);
  const share = payment && open ? (payment.parts[paidParts] ?? 0) : amount;
  const url = payment && origin ? payLink(origin, lang, session.code, payment.id) : "";

  const renew = async (parts: number) => {
    setBusy(true);
    const ack = await send({ k: "qr", order: order.id, payment: randomCode(6), parts });
    setBusy(false);
    if (!ack.ok) toast(t("QR baru belum bisa dibuat. Coba lagi sebentar.", "Couldn't create a new QR code. Try again in a moment."), "warn");
  };

  const pass = async () => {
    const text = t(`Bayar pesanan ADFA Cafe (demo): ${rupiah(share)}`, `Pay for the ADFA Cafe order (demo): ${rupiah(share)}`);
    try {
      if (navigator.share) return await navigator.share({ title: "ADFA Cafe", text, url });
      await navigator.clipboard.writeText(url);
      toast(t("Tautan pembayaran disalin", "Payment link copied"));
    } catch {
      // Dibatalkan pengguna, atau papan klip tidak diizinkan.
    }
  };

  return (
    <div className="paycard" data-open={open}>
      <div className="paycard-qr">
        <div className="paycard-code">
          {url ? <Qr value={url} size={232} label={t("Kode QR pembayaran demo", "Demo payment QR code")} /> : <span className="paycard-blank" />}
          {!open && (
            <div className="paycard-over">
              <p>{t("QR kedaluwarsa", "This QR code has expired")}</p>
              <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void renew(1)}>
                <Icon name="refresh" width={16} height={16} /> {t("Buat QR baru", "Get a new one")}
              </button>
            </div>
          )}
        </div>
        <p className="paycard-scan">
          <Icon name="phone" width={16} height={16} /> {t("Scan pakai kamera HP", "Scan it with a phone camera")}
        </p>
      </div>

      <div className="paycard-side">
        <p className="paycard-label">
          <span className="pill pill-amber">{t("Simulasi", "Simulation")}</span>
          {open && (
            <span className="paycard-time num" data-late={left < 60_000}>
              <Icon name="clock" width={15} height={15} /> {elapsed(now ? left : PAY_MS)}
            </span>
          )}
        </p>
        <p className="paycard-amount num">{rupiah(share)}</p>
        {people > 1 ? (
          <div className="parts">
            <p>
              {t(`Bagian ${Math.min(people, paidParts + 1)} dari ${people}, total ${rupiah(order.total)}`, `Share ${Math.min(people, paidParts + 1)} of ${people}, ${rupiah(order.total)} in total`)}
            </p>
            <ol>
              {payment!.parts.map((part, index) => {
                const paid = payment!.paid[index];
                return (
                  <li key={index} data-paid={Boolean(paid)}>
                    {paid ? <Icon name="check" width={14} height={14} /> : null}
                    {paid ? paid.name || t(`Orang ${index + 1}`, `Person ${index + 1}`) : rupiah(part)}
                  </li>
                );
              })}
            </ol>
          </div>
        ) : order.got > 0 ? (
          <p className="paycard-note">{t(`${rupiah(order.got)} sudah masuk, tinggal sisanya.`, `${rupiah(order.got)} received, this is what's left.`)}</p>
        ) : null}

        <p className="paycard-state" data-on={Boolean(payment?.seenAt)}>
          <span className="dot dot-live" />
          {payment && now - payment.seenAt < 90_000 && payment.seenAt ? t("Halaman bayar terbuka di HP, menunggu konfirmasi…", "The payment page is open on a phone, waiting for confirmation…") : t("Menunggu pembayaran. Halaman ini berubah sendiri begitu lunas.", "Waiting for payment. This page updates by itself once it's paid.")}
        </p>

        <div className="paycard-actions">
          {payment && open && (
            <Link className="btn btn-primary" href={href(`/bayar?kode=${payment.id}`)}>
              <Icon name="wallet" /> {t("Bayar dari perangkat ini", "Pay on this device")}
            </Link>
          )}
          {open && (
            <button type="button" className="btn btn-ghost" onClick={() => void pass()}>
              <Icon name="copy" width={17} height={17} /> {t("Bagikan tautan", "Share the link")}
            </button>
          )}
        </div>

        {paidParts === 0 && open && (
          <div className="paycard-split">
            <span>
              {t("Patungan", "Split")}
              <small>{people > 1 ? t(`${people} orang`, `${people} people`) : t("Bayar sendiri", "Paying alone")}</small>
            </span>
            <div className="stepper stepper-sm" role="group" aria-label={t("Dibagi untuk berapa orang", "Split between how many people")}>
              <button type="button" disabled={busy || people <= 1} onClick={() => void renew(people - 1)} aria-label={t("Kurangi", "Decrease")}>
                −
              </button>
              <span>{people}</span>
              <button type="button" disabled={busy || people >= MAX_PARTS || splitParts(amount, people + 1).length === people} onClick={() => void renew(people + 1)} aria-label={t("Tambah", "Increase")}>
                +
              </button>
            </div>
          </div>
        )}

        <p className="paycard-note">
          {order.sentAt ? t("Bisa juga dibayar tunai atau debit di kasir.", "You can also pay by cash or debit at the counter.") : t(`Mau tunai atau debit? Sebut nomor #${order.no} di kasir.`, `Prefer cash or debit? Give number #${order.no} at the counter.`)}
          {link === "local" && ` ${t("Server demo sedang tidak terjangkau, jadi QR ini hanya berlaku di peramban ini.", "The demo server can't be reached, so this code only works in this browser.")}`}
        </p>
        {onCancel && order.got === 0 && !order.sentAt && (
          <button type="button" className="link paycard-cancel" onClick={onCancel}>
            {t("Batalkan pesanan", "Cancel the order")}
          </button>
        )}
      </div>
    </div>
  );
}
