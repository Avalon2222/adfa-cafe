"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { Icon } from "./Icon";
import { useLang, useT } from "./Lang";
import { plural, rupiah } from "@/lib/i18n";
import { openCart, useUi } from "@/lib/ui";
import { useStore } from "@/lib/useStore";

/** Bilah keranjang di bawah halaman menu, supaya di HP langkah berikutnya selalu terjangkau jempol. */
export function CartBar() {
  const lang = useLang();
  const t = useT();
  const ui = useUi();
  const pathname = usePathname();
  const { cart } = useStore();
  const count = cart.reduce((sum, line) => sum + line.qty, 0);
  const total = cart.reduce((sum, line) => sum + line.qty * line.unit, 0);
  const shown = count > 0 && pathname.endsWith("/menu") && !ui.cart && !ui.product && !ui.chat;

  // Tombol chat dan pesan singkat ikut naik supaya tidak tertimpa bilah ini.
  useEffect(() => {
    if (!shown) return;
    document.documentElement.dataset.cartbar = "true";
    return () => {
      delete document.documentElement.dataset.cartbar;
    };
  }, [shown]);

  if (!shown) return null;
  return (
    <button type="button" className="cartbar" onClick={() => openCart()}>
      <span className="cartbar-count" key={count}>
        {count}
      </span>
      <span className="cartbar-text">
        <b>{t("Lihat keranjang", "View cart")}</b>
        <small>{plural(lang, count, "item", "item", "items")}</small>
      </span>
      <span className="num">{rupiah(total)}</span>
      <Icon name="arrow" />
    </button>
  );
}
