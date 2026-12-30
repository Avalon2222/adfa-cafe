"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./Icon";
import { useHref, useLang, useT } from "./Lang";
import { TABLES, ZONES } from "@/content/floor";
import { itemById } from "@/content/menu";
import { barePath, plural, rupiah } from "@/lib/i18n";
import { useLayer } from "@/lib/layer";
import { describeOpts, PROMOS, totals } from "@/lib/pricing";
import { MAX_PARTS, randomCode, splitParts } from "@/lib/room";
import { clearCart, setCartQty, setMeta, usedPromo, waitMinutes } from "@/lib/store";
import { openState, pickupSlots } from "@/lib/time";
import { closeCart, dismissCart, openLine, setCartStep, toast, useUi } from "@/lib/ui";
import { deviceId, send, update, useLive, useStore } from "@/lib/useStore";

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
  const { link } = useLive();
  const [method, setMethod] = useState<"qris" | "nanti">("qris");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");
  const [people, setPeople] = useState(1);
  const layerRef = useRef<HTMLDivElement>(null);
  // Tanda pengenalnya tetap sama saat dicoba ulang, supaya sinyal yang putus tidak membuat pesanan dobel.
  const ticket = useRef({ id: "", payment: "" });
  const step = store.cart.length === 0 ? "cart" : ui.cartStep;
  const promoUsed = usedPromo(store, store.meta.promo, deviceId());
  const sum = totals(store.cart, { promo: promoUsed ? "" : store.meta.promo, redeem: store.meta.redeem && Boolean(store.member?.rewards) });
  const member = store.member;

  useLayer(layerRef, closeCart);

  useEffect(() => setNow(Date.now()), []);

  const pickup = useMemo(() => (now ? pickupSlots(now) : { next: false, times: [] }), [now]);
  const pickupLabel = (time: string) => `${pickup.next ? t("Besok, ", "Tomorrow, ") : ""}${lang === "en" ? time : time.replace(":", ".")}`;

  useEffect(() => {
    const { next, times } = pickup;
    if (store.meta.mode !== "pickup" || !times.length) return;
    if (!times.includes(store.meta.pickupAt) || store.meta.pickupNext !== next) update((state) => setMeta(state, { pickupAt: times.includes(state.meta.pickupAt) ? state.meta.pickupAt : times[0]!, pickupNext: next }));
  }, [pickup, store.meta.mode, store.meta.pickupAt, store.meta.pickupNext]);

  const closed = now ? !openState(now).open : false;
  const wait = waitMinutes(store, store.cart);
  // Di meja cukup nomor mejanya. Nama hanya perlu untuk pesanan yang dipanggil di konter.
  const detailsOk = store.meta.mode === "dinein" ? Boolean(store.meta.table) : Boolean(store.meta.pickupAt) && store.meta.name.trim().length > 0;
  const parts = splitParts(sum.total, people);

  const applyPromo = () => {
    const code = promoInput.trim().toUpperCase();
    setPromoInput(code);
    update((state) => setMeta(state, { promo: code }));
  };

  const place = async () => {
    if (sending) return;
    setSending(true);
    setProblem("");
    if (!ticket.current.id) ticket.current = { id: `o${randomCode(12).toLowerCase()}`, payment: randomCode(6) };
    const { meta, cart } = store;
    const ack = await send({
      k: "order",
      ...ticket.current,
      lines: cart.map(({ itemId, qty, opts, note }) => ({ itemId, qty, opts, note })),
      mode: meta.mode,
      table: meta.table,
      pickupAt: meta.pickupAt,
      pickupNext: meta.pickupNext,
      name: meta.name,
      note: meta.note,
      promo: promoUsed ? "" : meta.promo,
      redeem: meta.redeem && Boolean(member?.rewards),
      member: Boolean(member),
      pay: sum.total > 0 ? method : "qris",
      parts: people,
    });
    setSending(false);
    if (!ack.ok) {
      if (ack.error === "soldout" && ack.items?.length) {
        const names = ack.items.map((id) => itemById(id)?.name[lang]).filter(Boolean).join(", ");
        update((state) => ({ ...state, cart: state.cart.filter((line) => !ack.items!.includes(line.itemId)) }));
        ticket.current = { id: "", payment: "" };
        toast(t(`${names} baru saja habis dan dikeluarkan dari keranjang.`, `${names} just sold out and was taken out of your cart.`), "warn");
        setCartStep("cart");
      } else if (ack.error === "table") {
        setCartStep("details");
        toast(t("Pilih nomor meja dulu.", "Choose a table first."), "warn");
      } else {
        if (ack.error !== "offline" && ack.error !== "busy") ticket.current = { id: "", payment: "" };
        setProblem(t("Pesanan belum terkirim. Periksa sambungan internet, lalu coba lagi. Pesanan tidak akan dobel.", "The order hasn't gone through. Check your connection and try again. It won't be placed twice."));
      }
      return;
    }
    update(clearCart);
    dismissCart();
    if (method === "nanti" && sum.total > 0) toast(t("Pesanan masuk ke kasir dan dapur", "Your order is with the cashier and kitchen"));
    router.replace(href("/pesanan"));
  };

  // Di halaman yang sama cukup ditutup, supaya entri riwayat milik keranjang ikut terhapus.
  const leaveTo = (path: string) => () => {
    if (barePath(pathname) === path) closeCart();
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
                <span>{store.meta.mode === "dinein" ? t("Nama pemesan (opsional)", "Name for the order (optional)") : t("Nama pemesan", "Name for the order")}</span>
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
              {!detailsOk && <p className="note">{store.meta.mode === "dinein" ? t("Pilih nomor meja dulu.", "Choose a table first.") : t("Isi nama dulu.", "Add a name first.")}</p>}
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

              {sum.total > 0 && (
                <div className="ways" role="radiogroup" aria-label={t("Cara bayar", "Payment method")}>
                  <button type="button" role="radio" aria-checked={method === "qris"} className="way" onClick={() => setMethod("qris")}>
                    <span className="way-icon">
                      <Icon name="qr" />
                    </span>
                    <span>
                      <b>{t("Bayar sekarang pakai QR", "Pay now with a QR code")}</b>
                      <small>{t("Begitu lunas, pesanan langsung terkonfirmasi di kasir dan dapur.", "Once it's paid, the order is confirmed with the cashier and kitchen at once.")}</small>
                    </span>
                    <i className="way-dot" />
                  </button>
                  <button type="button" role="radio" aria-checked={method === "nanti"} className="way" onClick={() => setMethod("nanti")}>
                    <span className="way-icon">
                      <Icon name="pos" />
                    </span>
                    <span>
                      <b>{t("Bayar di kasir", "Pay at the counter")}</b>
                      <small>{t("Pesanan dibuat dulu, bayarnya nanti: tunai, debit, atau QR.", "We start on it now and you pay later by cash, debit or QR.")}</small>
                    </span>
                    <i className="way-dot" />
                  </button>
                </div>
              )}

              {method === "qris" && sum.total > 0 && (
                <div className="split-bill card">
                  <div>
                    <b>{t("Patungan", "Split the bill")}</b>
                    <small aria-live="polite">{people > 1 ? t(`${people} orang, masing-masing ${rupiah(parts[parts.length - 1]!)}`, `${people} people, ${rupiah(parts[parts.length - 1]!)} each`) : t("Satu QR bisa dibayar beberapa orang dari HP masing-masing", "One QR code can be paid by several people on their own phones")}</small>
                  </div>
                  <div className="stepper stepper-sm" role="group" aria-label={t("Jumlah orang", "Number of people")}>
                    <button type="button" onClick={() => setPeople((value) => Math.max(1, value - 1))} disabled={people === 1} aria-label={t("Kurangi", "Decrease")}>
                      −
                    </button>
                    <span>{people}</span>
                    <button type="button" onClick={() => setPeople((value) => Math.min(MAX_PARTS, value + 1))} disabled={people === MAX_PARTS} aria-label={t("Tambah", "Increase")}>
                      +
                    </button>
                  </div>
                </div>
              )}

              <p className="pay-demo">
                <Icon name="info" width={17} height={17} />
                {t("Pembayarannya simulasi: QR-nya bisa dipindai dan statusnya berjalan sungguhan, tapi tidak ada uang yang berpindah.", "Payment is simulated: the QR scans and every status is live, but no money moves.")}
              </p>
              {closed && <p className="note note-warn">{t("Kafe sedang tutup pada jam ini. Di demo, pesanan tetap bisa dicoba.", "The cafe is closed at this hour. In this demo you can still try an order.")}</p>}
              {link === "lost" && !problem && <p className="note note-warn">{t("Sambungan terputus, sedang mencoba lagi…", "Connection lost, trying again…")}</p>}
              {problem && (
                <p className="note note-bad" role="alert">
                  {problem}
                </p>
              )}
            </div>
            <footer className="drawer-foot">
              <div className="foot-row">
                <button className="btn btn-ghost" type="button" onClick={() => setCartStep("details")} disabled={sending}>
                  {t("Kembali", "Back")}
                </button>
                <button className="btn btn-primary" type="button" onClick={() => void place()} disabled={sending}>
                  {sending ? (
                    <>
                      <i className="spinner" /> {t("Mengirim…", "Sending…")}
                    </>
                  ) : method === "qris" && sum.total > 0 ? (
                    <>
                      <Icon name="qr" /> {t(`Buat QR ${rupiah(sum.total)}`, `Create QR for ${rupiah(sum.total)}`)}
                    </>
                  ) : (
                    <>
                      {t("Kirim pesanan", "Send the order")} <Icon name="arrow" />
                    </>
                  )}
                </button>
              </div>
            </footer>
          </>
        )}
      </aside>
    </div>
  );
}
