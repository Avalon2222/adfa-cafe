"use client";

import { Icon } from "./Icon";
import { useLang, useT } from "./Lang";
import type { Item } from "@/content/menu";
import { rupiah } from "@/lib/i18n";
import { addToCart } from "@/lib/store";
import { openProduct, toast } from "@/lib/ui";
import { update } from "@/lib/useStore";

const TAG: Record<string, [string, string]> = { signature: ["Signature", "Signature"], favorit: ["Favorit", "Favourite"], baru: ["Baru", "New"] };

export function MenuCard({ item, soldOut, eager = false }: { item: Item; soldOut: boolean; eager?: boolean }) {
  const lang = useLang();
  const t = useT();
  const tag = item.tags.find((entry) => TAG[entry]);
  const add = () => {
    if (soldOut) return;
    // Menu dengan pilihan dibuka dulu supaya ukuran, susu, atau tingkat pedas bisa diatur.
    if (item.groups.length) {
      openProduct(item.id);
      return;
    }
    update((state) => addToCart(state, item.id, 1));
    toast(t(`${item.name.id} masuk keranjang`, `${item.name.en} added to your cart`));
  };
  return (
    <article className="mcard" id={`menu-${item.id}`} data-sold={soldOut}>
      <button className="mcard-open" type="button" onClick={() => openProduct(item.id)} aria-label={t(`Lihat ${item.name.id}`, `View ${item.name.en}`)}>
        <span className="mcard-img">
          <img src={`/menu/${item.id}.webp`} alt="" width={720} height={720} loading={eager ? "eager" : "lazy"} decoding="async" />
          {soldOut ? <span className="mcard-flag pill pill-ink">{t("Habis", "Sold out")}</span> : tag ? <span className="mcard-flag pill pill-accent">{TAG[tag]![lang === "en" ? 1 : 0]}</span> : null}
        </span>
        <span className="mcard-name">{item.name[lang]}</span>
        <span className="mcard-desc">{item.desc[lang]}</span>
      </button>
      <div className="mcard-foot">
        <span className="mcard-price num">{rupiah(item.price)}</span>
        <button className="mcard-add" type="button" onClick={add} disabled={soldOut} aria-label={t(`Tambah ${item.name.id} ke keranjang`, `Add ${item.name.en} to cart`)}>
          <Icon name="plus" />
        </button>
      </div>
    </article>
  );
}
