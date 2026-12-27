"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./Icon";
import { useHref, useLang, useT } from "./Lang";
import { Qr } from "./Qr";
import { TABLES, ZONES } from "@/content/floor";
import { itemById } from "@/content/menu";
import { plural, rupiah } from "@/lib/i18n";
import { useLayer } from "@/lib/layer";
import { describeOpts, PROMOS, totals } from "@/lib/pricing";
import { checkout, setCartQty, setMeta, usedPromo, waitMinutes } from "@/lib/store";
import { openState, pickupSlots } from "@/lib/time";
import { closeCart, dismissCart, openLine, setCartStep, toast, useUi } from "@/lib/ui";
import { update, useStore } from "@/lib/useStore";

export function CartDrawer() {
  const ui = useUi();
  return ui.cart ? <Drawer /> : null;
}

function Drawer() {
  const ui = useUi();
  const lang = useLang();
  const t = useT();
  const href = useHref();
  const router = useRouter();
  const pathname = usePathname();
  const store = useStore();
  const [now, setNow] = useState(0);
  const [promoInput, setPromoInput] = useState(store.meta.promo);
  const [method, setMethod] = useState<"qris" | "nanti">("qris");
  const [checking, setChecking] = useState(false);
  const [people, setPeople] = useState(1);
  const layerRef = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const step = store.cart.length === 0 ? "cart" : ui.cartStep;
  const promoUsed = usedPromo(store, store.meta.promo);
  const sum = totals(store.cart, { promo: promoUsed ? "" : store.meta.promo, redeem: store.meta.redeem && Boolean(store.member?.rewards) });
  const member = store.member;

  useLayer(layerRef, closeCart);

  useEffect(() => {
    setNow(Date.now());
    return () => window.clearTimeout(timer.current);
  }, []);

  const pickup = useMemo(() => (now ? pickupSlots(now) : { next: false, times: [] }), [now]);
  const pickupLabel = (time: string) => `${pickup.next ? t("Besok, ", "Tomorrow, ") : ""}${lang === "en" ? time : time.replace(":", ".")}`;

  useEffect(() => {
    const { next, times } = pickup;
    if (store.meta.mode !== "pickup" || !times.length) return;
    if (!times.includes(store.meta.pickupAt) || store.meta.pickupNext !== next) update((state) => setMeta(state, { pickupAt: times.includes(state.meta.pickupAt) ? state.meta.pickupAt : times[0]!, pickupNext: next }));
  }, [pickup, store.meta.mode, store.meta.pickupAt, store.meta.pickupNext]);

  const closed = now ? !openState(now).open : false;
  const wait = waitMinutes(store, store.cart);
  const detailsOk = store.meta.name.trim().length > 0 && (store.meta.mode === "dinein" ? Boolean(store.meta.table) : Boolean(store.meta.pickupAt));

  const applyPromo = () => {
    const code = promoInput.trim().toUpperCase();
    setPromoInput(code);
    update((state) => setMeta(state, { promo: code }));
  };

  const place = (pay: "qris" | "nanti") => {
    const result = { order: null as ReturnType<typeof checkout>["order"] };
    update((state) => {
      const out = checkout(state, pay, Date.now());
      result.order = out.order;
      return out.state;
    });
    if (!result.order) return;
    dismissCart();
    toast(t(`Pesanan #${result.order.no} diterima`, `Order #${result.order.no} received`));
    router.replace(href("/pesanan"));
  };

  const payQris = () => {
    setChecking(true);
    timer.current = window.setTimeout(() => place("qris"), 1500);
  };

  // Di halaman yang sama cukup ditutup, supaya entri riwayat milik keranjang ikut terhapus.
  const leaveTo = (path: string) => () => {
    if (pathname.replace(/^\/en(?=\/|$)/, "") === path) closeCart();
    else dismissCart();
  };

  const steps: [string, string][] = [
    ["Keranjang", "Cart"],
    ["Detail", "Details"],
    ["Bayar", "Pay"],
  ];
  const stepIndex = step === "cart" ? 0 : step === "details" ? 1 : 2;

  return (
    <div className="drawer-wrap" role="dialog" aria-modal="true" aria-label={t("Keranjang", "Cart")} ref={layerRef}>
      <button className="drawer-scrim" tabIndex={-1} type="button" aria-label={t("Tutup keranjang", "Close cart")} onClick={closeCart} />
      <aside className="drawer">
        <header className="drawer-head">
          <div>
            <h2 className="display">{t(steps[stepIndex]![0], steps[stepIndex]![1])}</h2>
            <ol className="drawer-steps" aria-hidden="true">
              {steps.map((entry, index) => (
                <li key={entry[0]} data-on={index <= stepIndex}>
                  <span className="mono">{index + 1}</span> {t(entry[0], entry[1])}
                </li>
              ))}
            </ol>
          </div>
          <button className="icon-btn" type="button" onClick={closeCart} aria-label={t("Tutup", "Close")}>
            <Icon name="close" />
          </button>
        </header>

        {store.cart.length === 0 ? (
          <div className="drawer-body">
            <div className="empty">
              <Icon name="bag" width={34} height={34} />
              <p>{t("Keranjang masih kosong.", "Your cart is empty.")}</p>
              <Link className="btn btn-primary" href={href("/menu")} replace onClick={leaveTo("/menu")}>
                {t("Lihat menu", "See the menu")}
              </Link>
            </div>
          </div>
        ) : step === "cart" ? (
          <>
            <div className="drawer-body">
              <ul className="lines">
                {store.cart.map((line) => {
                  const item = itemById(line.itemId)!;
                  const extras = describeOpts(line, lang);
                  return (
                    <li key={line.key}>
                      <button type="button" className="line-img" onClick={() => openLine(item.id, line.key)} aria-label={t(`Ubah ${item.name.id}`, `Edit ${item.name.en}`)}>
                        <img src={`/menu/${item.id}.webp`} alt="" width={72} height={72} />
                      </button>
                      <div className="line-main">
                        <p className="line-name">{item.name[lang]}</p>
                        {(extras.length > 0 || line.note) && <p className="line-opts">{[...extras, line.note && `“${line.note}”`].filter(Boolean).join(" · ")}</p>}
                        <div className="line-foot">
                          <div className="stepper stepper-sm">
                            <button type="button" onClick={() => update((state) => setCartQty(state, line.key, line.qty - 1))} aria-label={t("Kurangi", "Decrease")}>
                              −
                            </button>
                            <span>{line.qty}</span>
                            <button type="button" onClick={() => update((state) => setCartQty(state, line.key, line.qty + 1))} aria-label={t("Tambah", "Increase")}>
                              +
                            </button>
                          </div>
                          <button type="button" className="line-edit" onClick={() => openLine(item.id, line.key)}>
                            {t("Ubah", "Edit")}
                          </button>
                          <span className="num">{rupiah(line.unit * line.qty)}</span>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <p className="drawer-hint">
                <Icon name="clock" width={16} height={16} /> {t(`Perkiraan siap ± ${wait} menit setelah dipesan.`, `Ready in about ${wait} minutes after ordering.`)}
              </p>
            </div>
            <footer className="drawer-foot">
              <div className="sum-row sum-total">
                <span>{t("Subtotal", "Subtotal")}</span>
                <span className="num">{rupiah(sum.subtotal)}</span>
              </div>
              <button className="btn btn-primary btn-block" type="button" onClick={() => setCartStep("details")}>
                {t("Lanjut", "Continue")} <Icon name="arrow" />
              </button>
            </footer>
          </>
        ) : step === "details" ? (
          <>
            <div className="drawer-body">
              <div className="seg seg-block" role="group" aria-label={t("Cara pesan", "How to order")}>
                <button type="button" aria-pressed={store.meta.mode === "dinein"} onClick={() => update((state) => setMeta(state, { mode: "dinein" }))}>
                  {t("Makan di sini", "Dine in")}
                </button>
                <button type="button" aria-pressed={store.meta.mode === "pickup"} onClick={() => update((state) => setMeta(state, { mode: "pickup" }))}>
                  {t("Ambil sendiri", "Pick up")}
                </button>
              </div>

              {store.meta.mode === "dinein" ? (
                <label className="field">
                  <span>{t("Nomor meja", "Table number")}</span>
                  <select className="select" value={store.meta.table} onChange={(event) => update((state) => setMeta(state, { table: event.target.value }))}>
                    <option value="">{t("Pilih meja (lihat nomor di meja)", "Choose a table (see the number on it)")}</option>
                    {(Object.keys(ZONES) as (keyof typeof ZONES)[]).map((zone) => (
                      <optgroup key={zone} label={ZONES[zone].name[lang]}>
                        {TABLES.filter((table) => table.zone === zone).map((table) => (
                          <option key={table.id} value={table.id}>
                            {table.id} · {t(`${table.seats} kursi`, `${table.seats} seats`)}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="field">
                  <span>{t("Jam ambil", "Pick-up time")}</span>
                  <select className="select" value={store.meta.pickupAt} onChange={(event) => update((state) => setMeta(state, { pickupAt: event.target.value }))}>
                    {pickup.times.map((time) => (
                      <option key={time} value={time}>
                        {pickupLabel(time)}
                      </option>
                    ))}
                  </select>
                  {pickup.next && <small className="note">{t("Jam ambil hari ini sudah lewat, jadi pesanan disiapkan besok.", "Pick-up is over for today, so we'll have it ready tomorrow.")}</small>}
                </label>
              )}

              <label className="field">
                <span>{t("Nama pemesan", "Name for the order")}</span>
                <input className="input" value={store.meta.name} maxLength={40} autoComplete="given-name" onChange={(event) => update((state) => setMeta(state, { name: event.target.value }))} placeholder={t("Dipanggil saat pesanan siap", "Called out when it's ready")} />
              </label>
              <label className="field">
                <span>{t("Catatan pesanan (opsional)", "Order note (optional)")}</span>
                <input className="input" value={store.meta.note} maxLength={120} onChange={(event) => update((state) => setMeta(state, { note: event.target.value }))} placeholder={t("Contoh: minuman diantar setelah makanan", "E.g. bring the drinks after the food")} />
              </label>

              <div className="field">
                <span>{t("Kode promo", "Promo code")}</span>
                <div className="promo-row">
                  <input className="input" value={promoInput} onChange={(event) => setPromoInput(event.target.value)} placeholder="KENALAN" autoCapitalize="characters" />
                  <button className="btn btn-ghost" type="button" onClick={applyPromo}>
                    {t("Pakai", "Apply")}
                  </button>
                </div>
                {store.meta.promo && sum.promoDiscount > 0 && <p className="note note-ok">{PROMOS.find((promo) => promo.code === store.meta.promo)?.label[lang]}</p>}
                {promoUsed && <p className="note note-bad">{t("Kode ini hanya untuk pesanan pertama dan sudah dipakai.", "This code is for a first order only and has already been used.")}</p>}
                {store.meta.promo && sum.promoError === "unknown" && <p className="note note-bad">{t("Kode ini tidak dikenal.", "This code isn't recognised.")}</p>}
                {store.meta.promo && sum.promoError === "min" && <p className="note note-bad">{t("Belanjanya belum mencapai minimum untuk kode ini.", "The order hasn't reached the minimum for this code.")}</p>}
                {!store.meta.promo && <p className="note">{t("Coba KENALAN untuk pesanan pertama dari Rp 50.000.", "Try KENALAN on a first order from Rp 50.000.")}</p>}
              </div>

              {member ? (
                <div className="member-row">
                  <Icon name="gift" />
                  <div>
                    <p>
                      {t(`Kartu ${member.name}: +${sum.stamps} stempel dari pesanan ini`, `${member.name}'s card: +${sum.stamps} stamps from this order`)}
                    </p>
                    {member.rewards > 0 && sum.drinks > 0 && (
                      <label className="check">
                        <input type="checkbox" checked={store.meta.redeem} onChange={(event) => update((state) => setMeta(state, { redeem: event.target.checked }))} />
                        {t(`Pakai 1 minuman gratis (tersedia ${member.rewards})`, `Use 1 free drink (${member.rewards} available)`)}
                      </label>
                    )}
                  </div>
                </div>
              ) : (
                <Link className="member-row member-row-link" href={href("/member")} replace onClick={leaveTo("/member")}>
                  <Icon name="gift" />
                  <p>{t("Belum jadi member? Daftar satu menit, tiap minuman dapat stempel.", "Not a member yet? Join in a minute and earn a stamp per drink.")}</p>
                  <Icon name="arrow" />
                </Link>
              )}
            </div>
            <footer className="drawer-foot">
              <div className="sum-row sum-total">
                <span>{t("Total", "Total")}</span>
                <span className="num">{rupiah(sum.total)}</span>
              </div>
              <div className="foot-row">
                <button className="btn btn-ghost" type="button" onClick={() => setCartStep("cart")}>
                  {t("Kembali", "Back")}
                </button>
                <button className="btn btn-primary" type="button" disabled={!detailsOk} onClick={() => setCartStep("pay")}>
                  {t("Pilih pembayaran", "Choose payment")} <Icon name="arrow" />
                </button>
              </div>
              {!detailsOk && <p className="note">{store.meta.mode === "dinein" ? t("Isi nomor meja dan nama dulu.", "Add a table number and a name first.") : t("Isi nama dulu.", "Add a name first.")}</p>}
            </footer>
          </>
        ) : (
          <>
            <div className="drawer-body">
              <div className="sum card">
                <div className="sum-row">
                  <span>Subtotal ({plural(lang, sum.count, "item", "item", "items")})</span>
                  <span className="num">{rupiah(sum.subtotal)}</span>
                </div>
                {sum.rewardDiscount > 0 && (
                  <div className="sum-row sum-less">
                    <span>{t("Minuman gratis member", "Member free drink")}</span>
                    <span className="num">−{rupiah(sum.rewardDiscount)}</span>
                  </div>
                )}
                {sum.promoDiscount > 0 && (
                  <div className="sum-row sum-less">
                    <span>Promo {store.meta.promo}</span>
                    <span className="num">−{rupiah(sum.promoDiscount)}</span>
                  </div>
                )}
                <div className="sum-row sum-total">
                  <span>{t("Total", "Total")}</span>
                  <span className="num">{rupiah(sum.total)}</span>
                </div>
                <p className="note">
                  {t(`Sudah termasuk PB1 10% (${rupiah(sum.tax)}).`, `Includes 10% restaurant tax (${rupiah(sum.tax)}).`)}{" "}
                  {store.meta.mode === "dinein" ? t(`Diantar ke meja ${store.meta.table}.`, `Brought to table ${store.meta.table}.`) : t(`Diambil ${pickup.next ? "besok " : ""}pukul ${store.meta.pickupAt.replace(":", ".")}.`, `Pick-up ${pickup.next ? "tomorrow " : ""}at ${store.meta.pickupAt}.`)}
                </p>
              </div>

              <div className="split-bill">
                <div>
                  <b>{t("Patungan", "Split the bill")}</b>
                  <small aria-live="polite">{people > 1 ? t(`${rupiah(Math.ceil(sum.total / people / 100) * 100)} per orang`, `${rupiah(Math.ceil(sum.total / people / 100) * 100)} each`) : t("Bagi rata total ini per orang", "Share this total evenly")}</small>
                </div>
                <div className="stepper stepper-sm" role="group" aria-label={t("Jumlah orang", "Number of people")}>
                  <button type="button" onClick={() => setPeople((value) => Math.max(1, value - 1))} disabled={people === 1} aria-label={t("Kurangi", "Decrease")}>
                    −
                  </button>
                  <span>{people}</span>
                  <button type="button" onClick={() => setPeople((value) => Math.min(12, value + 1))} aria-label={t("Tambah", "Increase")}>
                    +
                  </button>
                </div>
              </div>

              <div className="seg seg-block" role="group" aria-label={t("Cara bayar", "Payment method")}>
                <button type="button" aria-pressed={method === "qris"} onClick={() => setMethod("qris")}>
                  QRIS
                </button>
                <button type="button" aria-pressed={method === "nanti"} disabled={checking} onClick={() => setMethod("nanti")}>
                  {t("Bayar di kasir", "Pay at the counter")}
                </button>
              </div>

              {method === "qris" ? (
                <div className="pay card">
                  <Qr value={`ADFA CAFE DEMO | ${sum.total} | bukan pembayaran sungguhan`} size={168} label={t("Kode QR simulasi pembayaran", "Simulated payment QR code")} />
                  <div>
                    <p className="pill pill-amber">{t("Simulasi", "Simulation")}</p>
                    <p className="pay-amount num">{rupiah(sum.total)}</p>
                    <p className="note">{t("Ini contoh alur QRIS. Tidak ada uang yang berpindah: tekan tombol di bawah untuk melanjutkan.", "This shows the QRIS flow. No money moves: press the button below to continue.")}</p>
                  </div>
                </div>
              ) : (
                <div className="pay pay-later card">
                  <Icon name="pos" width={28} height={28} />
                  <p>{t("Pesanan langsung masuk ke dapur. Pembayaran dilakukan di kasir, tunai, debit, atau QRIS.", "The order goes straight to the kitchen. You pay at the counter by cash, debit or QRIS.")}</p>
                </div>
              )}
              {closed && <p className="note note-warn">{t("Kafe sedang tutup pada jam ini. Di demo, pesanan tetap bisa dicoba.", "The cafe is closed at this hour. In this demo you can still try an order.")}</p>}
            </div>
            <footer className="drawer-foot">
              <div className="foot-row">
                <button className="btn btn-ghost" type="button" onClick={() => setCartStep("details")} disabled={checking}>
                  {t("Kembali", "Back")}
                </button>
                {method === "qris" ? (
                  <button className="btn btn-primary" type="button" onClick={payQris} disabled={checking}>
                    {checking ? t("Memeriksa pembayaran…", "Checking payment…") : t("Saya sudah bayar", "I've paid")}
                  </button>
                ) : (
                  <button className="btn btn-primary" type="button" onClick={() => place("nanti")}>
                    {t("Kirim pesanan", "Send the order")}
                  </button>
                )}
              </div>
            </footer>
          </>
        )}
      </aside>
    </div>
  );
}
