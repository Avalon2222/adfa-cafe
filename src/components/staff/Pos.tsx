"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../Icon";
import { useLang, useT } from "../Lang";
import { modeLabel, PAY_LABEL } from "../ReceiptPaper";
import { CallStrip, SoldOutModal } from "./Calls";
import { Modal } from "./Modal";
import { PosOrders } from "./PosOrders";
import { Payment, ReceiptModal } from "./PosPay";
import type { Paying } from "./PosPay";
import { PosTables } from "./PosTables";
import { TABLES } from "@/content/floor";
import { CATEGORIES, GROUPS, MENU, itemById } from "@/content/menu";
import type { CategoryId, Item } from "@/content/menu";
import { CASHIER } from "@/content/site";
import { plural, rupiah } from "@/lib/i18n";
import { clampQty, defaultOpts, describeOpts, makeLine, totals, unitPrice } from "@/lib/pricing";
import type { Line, Opts } from "@/lib/pricing";
import { awaiting, openPayment, randomCode, tableState } from "@/lib/room";
import type { Mode, Order } from "@/lib/room";
import { clock, wib } from "@/lib/time";
import { toast } from "@/lib/ui";
import { onReset, send, useClock, useLive, useScreen, useStore } from "@/lib/useStore";

function mergeLine(lines: Line[], line: Line): Line[] {
  const found = lines.find((entry) => entry.key === line.key);
  return found ? lines.map((entry) => (entry.key === line.key ? { ...entry, qty: clampQty(entry.qty + line.qty) } : entry)) : [...lines, line];
}

/** Jendela kecil untuk memilih ukuran, susu, dan tambahan saat menu diketuk di kasir. */
function Options({ item, onAdd, onClose }: { item: Item; onAdd: (line: Line) => void; onClose: () => void }) {
  const lang = useLang();
  const t = useT();
  const [opts, setOpts] = useState<Opts>(() => defaultOpts(item));
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const unit = unitPrice(item, opts);

  const choose = (groupId: string, choiceId: string) => {
    const group = GROUPS[groupId]!;
    setOpts((current) => {
      if (group.kind === "one") return { ...current, [groupId]: [choiceId] };
      const picked = current[groupId] || [];
      return { ...current, [groupId]: picked.includes(choiceId) ? picked.filter((id) => id !== choiceId) : [...picked, choiceId] };
    });
  };

  return (
    <Modal label={item.name[lang]} onClose={onClose}>
      <header className="modal-head">
        <div>
          <h2>{item.name[lang]}</h2>
          <p className="num">{rupiah(unit)}</p>
        </div>
        <button className="icon-btn" type="button" onClick={onClose} aria-label={t("Tutup", "Close")}>
          <Icon name="close" />
        </button>
      </header>
      <div className="modal-body">
        {item.groups.map((id) => {
          const group = GROUPS[id]!;
          return (
            <fieldset className="pos-group" key={id}>
              <legend>{group.name[lang]}</legend>
              <div>
                {group.choices.map((choice) => (
                  <button key={choice.id} type="button" aria-pressed={(opts[id] || []).includes(choice.id)} onClick={() => choose(id, choice.id)}>
                    {choice.name[lang]}
                    {choice.price ? <small className="num">+{rupiah(choice.price).replace("Rp ", "")}</small> : null}
                  </button>
                ))}
              </div>
            </fieldset>
          );
        })}
        <label className="field">
          <span>{t("Catatan", "Note")}</span>
          <input className="input" value={note} maxLength={80} onChange={(event) => setNote(event.target.value)} />
        </label>
      </div>
      <footer className="modal-foot">
        <div className="stepper" role="group" aria-label={t("Jumlah", "Quantity")}>
          <button type="button" onClick={() => setQty((value) => Math.max(1, value - 1))} aria-label={t("Kurangi", "Decrease")}>
            −
          </button>
          <span>{qty}</span>
          <button type="button" onClick={() => setQty((value) => Math.min(20, value + 1))} aria-label={t("Tambah", "Increase")}>
            +
          </button>
        </div>
        <button
          className="btn btn-primary"
          type="button"
          onClick={() => {
            const line = makeLine(item.id, qty, opts, note);
            if (line) onAdd(line);
          }}
        >
          {t("Tambah", "Add")} · {rupiah(unit * qty)}
        </button>
      </footer>
    </Modal>
  );
}

const freshTicket = () => `t${Date.now().toString(36)}${randomCode(6).toLowerCase()}`;

type Draft = { id: string; lines: Line[]; mode: "dinein" | "takeaway"; table: string; name: string; percent: number; memberOn: boolean };
const emptyDraft = (): Draft => ({ id: "", lines: [], mode: "dinein", table: "", name: "", percent: 0, memberOn: false });
/** Tiket yang belum dibayar tidak hilang saat kasir menengok layar dapur atau mengganti bahasa. */
let draft: Draft = emptyDraft();

type Tab = "jual" | "pesanan" | "meja" | "shift";

export function Pos() {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const store = useStore();
  const { peers } = useLive();
  const now = useClock(20_000);
  useScreen("kasir");
  const [tab, setTab] = useState<Tab>("jual");
  const [category, setCategory] = useState<CategoryId | "semua">("semua");
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState<Line[]>(draft.lines);
  const [mode, setMode] = useState(draft.mode);
  const [table, setTable] = useState(draft.table);
  const [name, setName] = useState(draft.name);
  const [percent, setPercent] = useState(draft.percent);
  const [memberOn, setMemberOn] = useState(draft.memberOn);
  const [ticketId, setTicketId] = useState(draft.id);
  const [picking, setPicking] = useState<Item | null>(null);
  const [paying, setPaying] = useState<Paying | null>(null);
  const [receiptId, setReceiptId] = useState("");
  const [managing, setManaging] = useState(false);
  const [ticketOpen, setTicketOpen] = useState(false);

  useEffect(() => {
    draft = { id: ticketId, lines, mode, table, name, percent, memberOn };
  }, [ticketId, lines, mode, table, name, percent, memberOn]);

  const clear = useCallback(() => {
    setLines([]);
    setName("");
    setTable("");
    setPercent(0);
    setMemberOn(false);
    setTicketOpen(false);
    setTicketId("");
  }, []);

  useEffect(
    () =>
      onReset(() => {
        clear();
        setPaying(null);
        setReceiptId("");
      }),
    [clear],
  );

  // Layar pelanggan mengikuti tiket di sini. Dikirim hanya kalau memang ada layar yang menampilkannya.
  const mirrored = peers.screens.includes("layar");
  const payingId = paying && "orderId" in paying ? paying.orderId : receiptId;
  const showing = useRef(false);
  useEffect(() => {
    if (!mirrored) return;
    if (!lines.length && !payingId && !showing.current) return;
    const timer = window.setTimeout(() => {
      showing.current = lines.length > 0 || Boolean(payingId);
      void send({ k: "display", display: showing.current ? { lines: payingId ? [] : lines, percent, mode, table, name, orderId: payingId, paymentId: "" } : null });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [mirrored, lines, percent, mode, table, name, payingId]);

  const items = useMemo(() => {
    const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return MENU.filter((item) => (category === "semua" || item.cat === category) && words.every((word) => `${item.name.id} ${item.name.en}`.toLowerCase().includes(word)));
  }, [category, query]);

  const sum = totals(lines, { manualPercent: percent });
  const today = now ? wib(now).key : "";
  const orders = store.orders.filter((order) => order.day === today);
  const running = orders.filter((order) => order.status !== "done" && order.status !== "void");
  const calls = store.calls.filter((call) => !call.doneAt).length;
  const receipt = receiptId ? store.orders.find((order) => order.id === receiptId) : undefined;

  const tap = (item: Item) => {
    if (store.soldOut.includes(item.id)) return toast(t(`${item.name.id} sedang habis`, `${item.name.en} is sold out`), "warn");
    if (item.groups.length) return setPicking(item);
    const line = makeLine(item.id, 1);
    if (line) add(line);
  };

  const add = (line: Line) => {
    setTicketId((id) => id || freshTicket());
    setLines((current) => mergeLine(current, line));
  };

  const setQty = (key: string, qty: number) => setLines((current) => (qty <= 0 ? current.filter((line) => line.key !== key) : current.map((line) => (line.key === key ? { ...line, qty: clampQty(qty) } : line))));

  const charge = () => setPaying({ ticket: { id: ticketId || freshTicket(), lines: lines.map(({ itemId, qty, opts, note }) => ({ itemId, qty, opts, note })), mode: mode as Mode, table: mode === "dinein" ? table : "", name, percent, member: memberOn }, total: sum.total });

  // Tiketnya sudah jadi pesanan, jadi kasir siap untuk pembeli berikutnya.
  const ordered = useCallback(
    (order: string) => {
      clear();
      setPaying({ orderId: order });
    },
    [clear],
  );
  const paid = useCallback((order: string) => {
    setPaying(null);
    setReceiptId(order);
  }, []);
  const payFor = (order: string) => setPaying({ orderId: order });

  const closePay = () => {
    const order = paying && "orderId" in paying ? store.orders.find((entry) => entry.id === paying.orderId) : undefined;
    if (order && awaiting(order) && openPayment(store, order.id)) toast(t(`#${order.no} menunggu dibayar, ada di tab Pesanan`, `#${order.no} is awaiting payment, find it under Orders`), "info");
    setPaying(null);
  };

  const sellTo = (id: string) => {
    setMode("dinein");
    setTable(id);
    setTab("jual");
  };

  const canPay = lines.length > 0 && (mode === "takeaway" || Boolean(table));
  const paidOrders = orders.filter((order) => order.paid && order.status !== "void");
  const taken = (method: "tunai" | "qris" | "debit") => paidOrders.reduce((total, order) => total + (order.pay === method ? order.total - (method === "qris" ? 0 : order.got) : method === "qris" ? order.got : 0), 0);
  const refunds = orders.filter((order) => order.status === "void" && (order.paid || order.got > 0));
  const busy = new Set(TABLES.filter((entry) => now > 0 && tableState(store, entry.id, now).state !== "free").map((entry) => entry.id));

  return (
    <div className="pos" data-tab={tab}>
      <div className="pos-tabs seg" role="tablist" aria-label={t("Bagian kasir", "POS sections")}>
        <button type="button" role="tab" aria-selected={tab === "jual"} onClick={() => setTab("jual")}>
          {t("Jual", "Sell")}
        </button>
        <button type="button" role="tab" aria-selected={tab === "pesanan"} onClick={() => setTab("pesanan")}>
          {t("Pesanan", "Orders")}
          {running.length > 0 && <b className="pos-count mono">{running.length}</b>}
        </button>
        <button type="button" role="tab" aria-selected={tab === "meja"} onClick={() => setTab("meja")}>
          {t("Meja", "Tables")}
          {calls > 0 && <b className="pos-count mono">{calls}</b>}
        </button>
        <button type="button" role="tab" aria-selected={tab === "shift"} onClick={() => setTab("shift")}>
          Shift
        </button>
      </div>

      <CallStrip />

      {tab === "jual" && (
        <div className="pos-sell">
          <section className="pos-items" aria-label={t("Daftar menu", "Menu items")}>
            <div className="pos-filter">
              <div className="pos-cats">
                <button type="button" aria-pressed={category === "semua"} onClick={() => setCategory("semua")}>
                  {t("Semua", "All")}
                </button>
                {CATEGORIES.map((entry) => (
                  <button key={entry.id} type="button" aria-pressed={category === entry.id} onClick={() => setCategory(entry.id)}>
                    {entry.name[lang]}
                  </button>
                ))}
              </div>
              <label className="pos-search">
                <Icon name="search" width={18} height={18} />
                <span className="sr">{t("Cari menu", "Search items")}</span>
                <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Cari menu", "Search items")} />
              </label>
              <button className="btn btn-ghost btn-sm pos-stock" type="button" onClick={() => setManaging(true)}>
                {t("Menu habis", "Sold out")}
                {store.soldOut.length > 0 && <b className="pos-count mono">{store.soldOut.length}</b>}
              </button>
            </div>
            <div className="pos-grid">
              {items.map((item) => {
                const sold = store.soldOut.includes(item.id);
                const inTicket = lines.filter((line) => line.itemId === item.id).reduce((total, line) => total + line.qty, 0);
                return (
                  <button key={item.id} type="button" className="pos-item" data-sold={sold} onClick={() => tap(item)}>
                    <img src={`/menu/${item.id}.webp`} alt="" width={96} height={96} loading="lazy" decoding="async" />
                    <span className="pos-item-name">{item.name[lang]}</span>
                    <span className="pos-item-price num">{sold ? t("Habis", "Sold out") : rupiah(item.price).replace("Rp ", "")}</span>
                    {inTicket > 0 && <b className="pos-item-qty mono">{inTicket}</b>}
                  </button>
                );
              })}
              {items.length === 0 && <p className="pos-none">{t("Tidak ada menu yang cocok.", "No matching items.")}</p>}
            </div>
          </section>

          <aside className="pos-ticket" data-open={ticketOpen} aria-label={t("Tiket", "Ticket")}>
            <header className="pos-ticket-head">
              <h2>
                {t("Tiket baru", "New ticket")}
                <small>
                  {t("Kasir", "Cashier")} {CASHIER}
                </small>
              </h2>
              <button className="icon-btn pos-ticket-close" type="button" onClick={() => setTicketOpen(false)} aria-label={t("Tutup tiket", "Close ticket")}>
                <Icon name="close" />
              </button>
              {lines.length > 0 && (
                <button className="pos-clear" type="button" onClick={clear}>
                  <Icon name="trash" width={16} height={16} /> {t("Kosongkan", "Clear")}
                </button>
              )}
            </header>

            <div className="pos-meta">
              <div className="seg seg-block" role="group" aria-label={t("Jenis pesanan", "Order type")}>
                <button type="button" aria-pressed={mode === "dinein"} onClick={() => setMode("dinein")}>
                  {t("Makan di sini", "Dine in")}
                </button>
                <button type="button" aria-pressed={mode === "takeaway"} onClick={() => setMode("takeaway")}>
                  {t("Bawa pulang", "Takeaway")}
                </button>
              </div>
              <div className="pos-meta-row">
                {mode === "dinein" && (
                  <select className="select" value={table} onChange={(event) => setTable(event.target.value)} aria-label={t("Nomor meja", "Table number")}>
                    <option value="">{t("Meja…", "Table…")}</option>
                    {TABLES.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.id}
                        {busy.has(entry.id) ? t(" · terisi", " · in use") : ""}
                      </option>
                    ))}
                  </select>
                )}
                <input className="input" value={name} maxLength={40} onChange={(event) => setName(event.target.value)} placeholder={t("Nama (opsional)", "Name (optional)")} aria-label={t("Nama pembeli", "Guest name")} />
              </div>
            </div>

            <ul className="pos-lines">
              {lines.length === 0 && (
                <li className="pos-empty">
                  <Icon name="pos" width={30} height={30} />
                  {t("Ketuk menu untuk mulai.", "Tap an item to begin.")}
                </li>
              )}
              {lines.map((line) => {
                const item = itemById(line.itemId)!;
                const extras = describeOpts(line, lang);
                return (
                  <li key={line.key}>
                    <div>
                      <b>{item.name[lang]}</b>
                      {(extras.length > 0 || line.note) && <small>{[...extras, line.note && `“${line.note}”`].filter(Boolean).join(" · ")}</small>}
                    </div>
                    <div className="stepper stepper-sm">
                      <button type="button" onClick={() => setQty(line.key, line.qty - 1)} aria-label={t("Kurangi", "Decrease")}>
                        −
                      </button>
                      <span>{line.qty}</span>
                      <button type="button" onClick={() => setQty(line.key, line.qty + 1)} aria-label={t("Tambah", "Increase")}>
                        +
                      </button>
                    </div>
                    <span className="num">{(line.unit * line.qty).toLocaleString("id-ID")}</span>
                  </li>
                );
              })}
            </ul>

            <footer className="pos-foot">
              <div className="pos-disc">
                <span>{t("Diskon", "Discount")}</span>
                <div className="seg" role="group" aria-label={t("Diskon", "Discount")}>
                  {[0, 5, 10, 15].map((value) => (
                    <button key={value} type="button" aria-pressed={percent === value} onClick={() => setPercent(value)}>
                      {value}%
                    </button>
                  ))}
                </div>
              </div>
              {store.member && (
                <label className="check pos-member">
                  <input type="checkbox" checked={memberOn} onChange={(event) => setMemberOn(event.target.checked)} />
                  {t(`Member ${store.member.name} (+${sum.stamps} stempel)`, `Member ${store.member.name} (+${sum.stamps} stamps)`)}
                </label>
              )}
              <dl className="pos-sum">
                <div>
                  <dt>Subtotal · {plural(lang, sum.count, "item", "item", "items")}</dt>
                  <dd className="num">{rupiah(sum.subtotal)}</dd>
                </div>
                {sum.discount > 0 && (
                  <div>
                    <dt>{t(`Diskon ${percent}%`, `Discount ${percent}%`)}</dt>
                    <dd className="num">−{rupiah(sum.discount)}</dd>
                  </div>
                )}
                <div className="pos-sum-total">
                  <dt>Total</dt>
                  <dd className="num">{rupiah(sum.total)}</dd>
                </div>
              </dl>
              <button className="btn btn-primary btn-block pos-pay" type="button" disabled={!canPay} onClick={charge}>
                {t("Bayar", "Charge")} {lines.length > 0 && rupiah(sum.total)}
              </button>
              {lines.length > 0 && !canPay && <p className="note">{t("Pilih nomor meja dulu.", "Choose a table number first.")}</p>}
            </footer>
          </aside>

          {lines.length > 0 && !ticketOpen && (
            <button className="pos-bar" type="button" onClick={() => setTicketOpen(true)}>
              <span>{plural(lang, sum.count, "item", "item", "items")}</span>
              <b className="num">{rupiah(sum.total)}</b>
              <span>
                {t("Lihat tiket", "View ticket")} <Icon name="arrow" width={18} height={18} />
              </span>
            </button>
          )}
        </div>
      )}

      {tab === "pesanan" && <PosOrders onPay={payFor} onReceipt={(order) => setReceiptId(order.id)} />}
      {tab === "meja" && <PosTables onPay={payFor} onReceipt={(order) => setReceiptId(order.id)} onSell={sellTo} />}

      {tab === "shift" && (
        <section className="pos-shift" aria-label="Shift">
          <div className="card pos-shift-card">
            <h2>{t("Shift hari ini", "Today's shift")}</h2>
            <dl>
              <div>
                <dt>{t("Kasir", "Cashier")}</dt>
                <dd>{CASHIER}</dd>
              </div>
              <div>
                <dt>{t("Dibuka", "Opened")}</dt>
                <dd className="mono">{store.shift.openedAt ? clock(store.shift.openedAt, lang) : "–"}</dd>
              </div>
              <div>
                <dt>{t("Modal awal laci", "Opening float")}</dt>
                <dd className="num">{rupiah(store.shift.float)}</dd>
              </div>
              <div>
                <dt>{t("Transaksi lunas", "Paid sales")}</dt>
                <dd className="num">{paidOrders.length}</dd>
              </div>
              <div>
                <dt>{t("Uang dikembalikan", "Refunds")}</dt>
                <dd className="num">{refunds.length ? `${refunds.length} · ${rupiah(refunds.reduce((total, order) => total + (order.paid ? order.total : order.got), 0))}` : "0"}</dd>
              </div>
            </dl>
          </div>
          <div className="card pos-shift-card">
            <h2>{t("Uang masuk per cara bayar", "Takings by payment method")}</h2>
            <dl>
              {(["qris", "tunai", "debit"] as const).map((method) => (
                <div key={method}>
                  <dt>{PAY_LABEL[method][pick]}</dt>
                  <dd className="num">{rupiah(taken(method))}</dd>
                </div>
              ))}
              <div className="pos-sum-total">
                <dt>{t("Seharusnya ada di laci", "Expected in the drawer")}</dt>
                <dd className="num">{rupiah(store.shift.float + taken("tunai"))}</dd>
              </div>
            </dl>
            <p className="note">{t("Angka shift menghitung transaksi di sesi demo ini, bukan riwayat contoh di dashboard.", "Shift figures count sales in this demo session, not the sample history in the dashboard.")}</p>
          </div>
          <div className="card pos-shift-card">
            <h2>{t("Terakhir lunas", "Latest sales")}</h2>
            {paidOrders.length === 0 && <p className="note">{t("Belum ada transaksi di sesi ini.", "No sales in this session yet.")}</p>}
            <ul className="pos-shift-list">
              {[...paidOrders]
                .sort((a, b) => b.paidAt - a.paidAt)
                .slice(0, 8)
                .map((order) => (
                  <li key={order.id}>
                    <button type="button" onClick={() => setReceiptId(order.id)} aria-label={t(`Struk #${order.no}`, `Receipt #${order.no}`)}>
                      <b className="mono">#{order.no}</b>
                      <small>
                        {modeLabel(order, pick)} · {PAY_LABEL[order.pay][pick]}
                      </small>
                      <span className="num">{rupiah(order.total)}</span>
                    </button>
                  </li>
                ))}
            </ul>
          </div>
        </section>
      )}

      {picking && (
        <Options
          item={picking}
          onClose={() => setPicking(null)}
          onAdd={(line) => {
            add(line);
            setPicking(null);
          }}
        />
      )}
      {paying && <Payment paying={paying} onOrder={ordered} onPaid={paid} onClose={closePay} />}
      {receipt && !paying && <ReceiptModal order={receipt} onClose={() => setReceiptId("")} />}
      {managing && <SoldOutModal onClose={() => setManaging(false)} />}
    </div>
  );
}
