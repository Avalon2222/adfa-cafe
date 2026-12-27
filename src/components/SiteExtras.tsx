"use client";

import { useEffect } from "react";
import { CartDrawer } from "./CartDrawer";
import { Chat } from "./Chat";
import { useT } from "./Lang";
import { ProductView } from "./ProductView";
import { tableById } from "@/content/floor";
import { setMeta } from "@/lib/store";
import { toast, useUi } from "@/lib/ui";
import { update } from "@/lib/useStore";
import "./shop.css";

/** Hal-hal yang menempel di semua halaman situs: produk, keranjang, chat, pesan singkat, dan nomor meja dari QR. */
export function SiteExtras() {
  const ui = useUi();
  const t = useT();

  useEffect(() => {
    // QR di meja membawa ?meja=T3: nomor meja langsung terpasang di pesanan.
    const url = new URL(location.href);
    const table = (url.searchParams.get("meja") || "").toUpperCase();
    if (!table) return;
    if (tableById(table)) {
      update((state) => setMeta(state, { mode: "dinein", table }));
      toast(t(`Meja ${table} terpasang. Pesanan diantar ke meja ini.`, `Table ${table} set. Your order will be brought here.`), "info");
    }
    url.searchParams.delete("meja");
    history.replaceState(history.state, "", url.pathname + url.search + url.hash);
  }, [t]);

  return (
    <>
      <ProductView />
      <CartDrawer />
      <Chat />
      {ui.toast && (
        <div className="toast" role="status" data-tone={ui.toast.tone} key={ui.toast.id}>
          {ui.toast.text}
        </div>
      )}
    </>
  );
}
