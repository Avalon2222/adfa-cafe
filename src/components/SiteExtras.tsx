"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { CartDrawer } from "./CartDrawer";
import { Chat } from "./Chat";
import { useT } from "./Lang";
import { ProductView } from "./ProductView";
import { tableById } from "@/content/floor";
import { setMeta } from "@/lib/store";
import { toast, useUi } from "@/lib/ui";
import { update, useStore } from "@/lib/useStore";
import "./shop.css";

/** Hal-hal yang menempel di semua halaman situs: produk, keranjang, chat, pesan singkat, dan nomor meja dari QR. */
export function SiteExtras() {
  const ui = useUi();
  const t = useT();
  const pathname = usePathname();
  const orders = useStore().orders;
  const cooking = useRef(new Set<string>());

  // Kabar begitu pesanan pengunjung siap, di halaman mana pun. Halaman pesanan sudah menampilkannya sendiri.
  useEffect(() => {
    for (const order of orders) {
      if (order.sim || order.channel !== "web") continue;
      if (order.status === "new" || order.status === "making") cooking.current.add(order.id);
      else if (cooking.current.delete(order.id) && order.status === "ready" && !pathname.endsWith("/pesanan")) {
        toast(order.mode === "dinein" ? t(`Pesanan #${order.no} siap dan sedang diantar ke meja ${order.table}.`, `Order #${order.no} is ready and on its way to table ${order.table}.`) : t(`Pesanan #${order.no} siap diambil di konter.`, `Order #${order.no} is ready at the counter.`));
      }
    }
  }, [orders, pathname, t]);

  useEffect(() => {
    // Dibaca ulang tiap pindah halaman, karena tautan di situs ini juga bisa membawanya.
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
  }, [t, pathname]);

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
