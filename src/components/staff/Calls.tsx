"use client";

import { useState } from "react";
import { Icon } from "../Icon";
import { useLang, useT } from "../Lang";
import { CALL_LABEL } from "../TableBar";
import { ago } from "./Feed";
import { Modal } from "./Modal";
import { CATEGORIES, MENU } from "@/content/menu";
import { toast } from "@/lib/ui";
import { send, useClock, useStore } from "@/lib/useStore";

/** Pesan singkat untuk aksi yang ditolak atau tidak sampai ke server. */
export async function tell(action: Parameters<typeof send>[0], lang: "id" | "en"): Promise<boolean> {
  const ack = await send(action);
  if (!ack.ok) {
    const offline = ack.error === "offline" || ack.error === "busy";
    toast(offline ? (lang === "en" ? "It didn't go through. Try again in a moment." : "Belum terkirim. Coba lagi sebentar.") : lang === "en" ? "This was already changed on another screen." : "Sudah berubah dari layar lain.", "warn");
  }
  return ack.ok;
}

/** Panggilan dari meja yang belum didatangi. */
export function CallStrip() {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const { calls } = useStore();
  const now = useClock(5000);
  const open = calls.filter((call) => !call.doneAt).sort((a, b) => a.at - b.at);
  if (!open.length) return null;
  return (
    <ul className="callstrip" aria-label={t("Panggilan dari meja", "Table calls")}>
      {open.map((call) => (
        <li key={call.id}>
          <span className="callstrip-icon">
            <Icon name={CALL_LABEL[call.kind].icon} width={18} height={18} />
          </span>
          <p>
            <b>{t(`Meja ${call.table}`, `Table ${call.table}`)}</b>
            <small>
              {CALL_LABEL[call.kind].ask[pick]} · {ago(call.at, now, lang)}
            </small>
          </p>
          <button className="btn btn-dark btn-sm" type="button" onClick={() => void tell({ k: "answer", call: call.id }, lang)}>
            <Icon name="check" width={15} height={15} /> {t("Selesai", "Done")}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Menandai menu habis atau tersedia lagi. Berlaku seketika di web, kasir, dan HP tamu. */
export function SoldOutModal({ onClose }: { onClose: () => void }) {
  const lang = useLang();
  const t = useT();
  const { soldOut } = useStore();
  return (
    <Modal label={t("Menu habis", "Sold-out items")} onClose={onClose} className="modal-soldout">
      <header className="modal-head">
        <div>
          <h2>{t("Menu habis", "Sold-out items")}</h2>
          <p>{t("Ketuk menu untuk menandai. HP tamu langsung ikut berubah.", "Tap an item to mark it. Guests' phones change right away.")}</p>
        </div>
        <button className="icon-btn" type="button" onClick={onClose} aria-label={t("Tutup", "Close")}>
          <Icon name="close" />
        </button>
      </header>
      <div className="modal-body">
        {CATEGORIES.map((category) => (
          <section key={category.id} className="soldout-group">
            <h3>{category.name[lang]}</h3>
            <div>
              {MENU.filter((item) => item.cat === category.id).map((item) => {
                const out = soldOut.includes(item.id);
                return (
                  <button key={item.id} type="button" role="switch" aria-checked={!out} data-out={out} onClick={() => void tell({ k: "soldout", item: item.id, on: !out }, lang)}>
                    <img src={`/menu/${item.id}.webp`} alt="" width={36} height={36} loading="lazy" decoding="async" />
                    <span>{item.name[lang]}</span>
                    <small>{out ? t("Habis", "Sold out") : t("Ada", "In stock")}</small>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      <footer className="modal-foot">
        <button className="btn btn-primary" type="button" onClick={onClose}>
          {t("Beres", "Done")}
        </button>
      </footer>
    </Modal>
  );
}
