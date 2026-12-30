"use client";

import { useLang, useT } from "./Lang";
import { itemById } from "@/content/menu";
import { CASHIER, site } from "@/content/site";
import { describeOpts } from "@/lib/pricing";
import type { Order } from "@/lib/room";
import { clock, longDate } from "@/lib/time";
import "./receipt.css";

export const PAY_LABEL: Record<Order["pay"], [string, string]> = { qris: ["QRIS", "QRIS"], tunai: ["Tunai", "Cash"], debit: ["Debit", "Debit"], nanti: ["Belum bayar", "Unpaid"] };

export function modeLabel(order: Pick<Order, "mode" | "table" | "pickupAt" | "pickupNext">, pick: 0 | 1): string {
  if (order.mode === "dinein") return [`Meja ${order.table}`, `Table ${order.table}`][pick]!;
  if (order.mode === "pickup") return [`Ambil ${order.pickupNext ? "besok " : ""}${order.pickupAt.replace(":", ".")}`, `Pick-up ${order.pickupNext ? "tomorrow " : ""}${order.pickupAt}`][pick]!;
  return ["Dibawa pulang", "Takeaway"][pick]!;
}

const angka = (value: number) => value.toLocaleString("id-ID");

/** Struk satu pesanan. Bentuknya sama di kasir, di HP pembeli, dan di halaman bayar. */
export function ReceiptPaper({ order }: { order: Order }) {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const tax = Math.round(order.total - order.total / 1.1);
  // Uang tunai dihitung dari sisa tagihan, karena sebagian bisa sudah dibayar lewat QR.
  const rest = order.total - order.got;
  const row = (left: string, right: string, className = "") => (
    <p className={`receipt-row ${className}`}>
      <span>{left}</span>
      <span>{right}</span>
    </p>
  );
  return (
    <div className="receipt">
      <p className="receipt-brand">ADFA CAFE</p>
      <p>
        {site.address.street}, {site.address.area}
      </p>
      <p>{t("DEMO KONSEP · BUKAN STRUK RESMI", "CONCEPT DEMO · NOT AN OFFICIAL RECEIPT")}</p>
      <hr />
      {row(`#${order.no}`, `${longDate(order.day, lang, false)} ${clock(order.at, lang)}`)}
      {row(modeLabel(order, pick), order.channel === "kasir" ? `${t("Kasir", "Cashier")}: ${CASHIER}` : t("Pesan lewat HP", "Ordered by phone"))}
      {order.name && <p>{t(`Atas nama ${order.name}`, `Name: ${order.name}`)}</p>}
      <hr />
      {order.lines.map((line) => {
        const extras = describeOpts(line, lang);
        return (
          <div key={line.key} className="receipt-line">
            {row(`${line.qty} × ${itemById(line.itemId)?.name[lang]}`, angka(line.unit * line.qty))}
            {extras.length > 0 && <p className="receipt-sub">{extras.join(", ")}</p>}
          </div>
        );
      })}
      <hr />
      {row("Subtotal", angka(order.subtotal))}
      {order.discount > 0 && row(order.promo ? `${t("Diskon", "Discount")} ${order.promo}` : t("Diskon", "Discount"), `-${angka(order.discount)}`)}
      {row("TOTAL", `Rp ${angka(order.total)}`, "receipt-total")}
      {row(t("Termasuk PB1 10%", "Incl. 10% tax"), angka(tax))}
      {order.got > 0 && order.pay !== "qris" && row("QRIS", angka(order.got))}
      {row(PAY_LABEL[order.pay][pick], order.pay === "tunai" ? angka(order.cash) : order.paid ? angka(order.pay === "qris" ? order.total : rest) : "-")}
      {order.pay === "tunai" && row(t("Kembalian", "Change"), angka(Math.max(0, order.cash - rest)))}
      {order.stamps > 0 && <p>{t(`Member: +${order.stamps} stempel`, `Member: +${order.stamps} ${order.stamps === 1 ? "stamp" : "stamps"}`)}</p>}
      <hr />
      <p>{order.status === "void" ? t("PESANAN DIBATALKAN", "ORDER CANCELLED") : t("Terima kasih, sampai jumpa lagi.", "Thank you, see you again.")}</p>
    </div>
  );
}
