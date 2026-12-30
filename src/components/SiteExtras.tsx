"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { CartBar } from "./CartBar";
import { CartDrawer } from "./CartDrawer";
import { Chat } from "./Chat";
import { useT } from "./Lang";
import { ProductView } from "./ProductView";
import { tableById } from "@/content/floor";
import { buzz, play, useSound } from "@/lib/alerts";
import { barePath, rupiah } from "@/lib/i18n";
import { awaiting } from "@/lib/room";
import type { Order } from "@/lib/room";
import { isMine, runningOrders, setMeta } from "@/lib/store";
import { toast, useUi } from "@/lib/ui";
import { deviceId, onReset, send, update, useLive, useScreen, useStore } from "@/lib/useStore";
import "./shop.css";

/** Hal-hal yang menempel di semua halaman situs: produk, keranjang, chat, pesan singkat, nomor meja, dan kabar pesanan. */
export function SiteExtras() {
  const ui = useUi();
  const t = useT();
  const pathname = usePathname();
  const store = useStore();
  const { orders } = store;
  const { session, link } = useLive();
  const stages = useRef(new Map<string, string>());
  useSound();

  // Tersambung ke sesi demo hanya saat ada gunanya, supaya beranda tetap ringan.
  const page = barePath(pathname);
  const running = store.ready && runningOrders(store, deviceId(), link === "live" || link === "local", Date.now()).length > 0;
  useScreen("situs", store.ready && (session.guest || running || ui.cart || page === "/menu" || page === "/pesanan"));

  // Kabar tiap pesanan maju, di halaman mana pun. Halaman pesanan sudah menampilkannya, jadi cukup bunyinya.
  useEffect(() => {
    const quiet = page === "/pesanan";
    const tell = (order: Order) => {
      const where = order.mode === "dinein" ? t(`sedang diantar ke meja ${order.table}`, `on its way to table ${order.table}`) : t("siap diambil di konter", "ready at the counter");
      return { ready: t(`Pesanan #${order.no} siap, ${where}.`, `Order #${order.no} is ready, ${where}.`), paid: t(`${rupiah(order.total)} diterima. Pesanan #${order.no} masuk ke dapur.`, `${rupiah(order.total)} received. Order #${order.no} is with the kitchen.`) };
    };
    for (const order of orders) {
      if (order.channel !== "web" || !isMine(order, deviceId())) continue;
      const stage = awaiting(order) ? "waiting" : order.status;
      const before = stages.current.get(order.id);
      stages.current.set(order.id, stage);
      if (!before || before === stage) continue;
      if (before === "waiting" && stage !== "void") {
        play("paid");
        buzz(120);
        toast(tell(order).paid);
      } else if (stage === "ready") {
        play("ready");
        buzz([160, 90, 160, 90, 260]);
        if (!quiet) toast(tell(order).ready);
      } else if (stage === "void" && before !== "waiting" && !quiet) toast(t(`Pesanan #${order.no} dibatalkan kasir.`, `Order #${order.no} was cancelled by the cashier.`), "warn");
    }
  }, [orders, page, t]);

  useEffect(() => {
    // HP di panggung demo juga berperan sebagai tamu, jadi tautan staf tidak ditampilkan di sana.
    if (session.guest || window.self !== window.top) document.documentElement.dataset.guest = "true";
    else delete document.documentElement.dataset.guest;
  }, [session.guest]);

  useEffect(
    () =>
      onReset(() => {
        stages.current.clear();
        toast(t("Demo dimulai ulang dari awal.", "The demo has started over."), "info");
      }),
    [t],
  );

  useEffect(() => {
    // Dibaca ulang tiap pindah halaman, karena tautan di situs ini juga bisa membawanya.
    // QR di meja membawa ?meja=T3: nomor meja langsung terpasang, dan kasir tahu mejanya terisi.
    const url = new URL(location.href);
    const table = (url.searchParams.get("meja") || "").toUpperCase();
    const pickup = url.searchParams.has("ambil");
    if (!table && !pickup) return;
    if (pickup) {
      update((state) => setMeta(state, { mode: "pickup", table: "" }));
      toast(t("Silakan pilih menunya. Pesanan diambil di konter.", "Pick anything you like. You'll collect it at the counter."), "info");
    } else if (tableById(table)) {
      update((state) => setMeta(state, { mode: "dinein", table }));
      void send({ k: "seat", table });
      toast(t(`Selamat datang di meja ${table}. Silakan pilih menunya.`, `Welcome to table ${table}. Pick anything you like.`), "info");
    }
    url.searchParams.delete("meja");
    url.searchParams.delete("ambil");
    history.replaceState(history.state, "", url.pathname + url.search + url.hash);
  }, [t, pathname]);

  return (
    <>
      <ProductView />
      <CartDrawer />
      <CartBar />
      <Chat />
      {ui.toast && (
        <div className="toast" role="status" data-tone={ui.toast.tone} key={ui.toast.id}>
          {ui.toast.text}
        </div>
      )}
    </>
  );
}
