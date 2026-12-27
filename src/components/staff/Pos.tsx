"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon } from "../Icon";
import { useLang, useT } from "../Lang";
import { Qr } from "../Qr";
import { TABLES } from "@/content/floor";
import { CATEGORIES, GROUPS, MENU, itemById } from "@/content/menu";
import type { CategoryId, Item } from "@/content/menu";
import { CASHIER, site } from "@/content/site";
import { rupiah } from "@/lib/i18n";
import { cashSuggestions, clampQty, defaultOpts, describeOpts, makeLine, totals, unitPrice } from "@/lib/pricing";
import type { Line, Opts } from "@/lib/pricing";
import { createOrder, nextStatus, ordersOn, payOrder, setStatus } from "@/lib/store";
import type { Order, Pay } from "@/lib/store";
import { clock, longDate, wib } from "@/lib/time";
import { toast } from "@/lib/ui";
import { update, useStore } from "@/lib/useStore";

type Method = Exclude<Pay, "nanti">;

export const STATUS_LABEL: Record<Order["status"], [string, string]> = {
  new: ["Baru", "New"],
  making: ["Dibuat", "Making"],
  ready: ["Siap", "Ready"],
  done: ["Selesai", "Done"],
  void: ["Batal", "Void"],
};

const NEXT_LABEL: Record<string, [string, string]> = { making: ["Mulai buat", "Start"], ready: ["Tandai siap", "Mark ready"], done: ["Selesai", "Complete"] };
const PAY_LABEL: Record<Pay, [string, string]> = { tunai: ["Tunai", "Cash"], qris: ["QRIS", "QRIS"], debit: ["Debit", "Debit"], nanti: ["Belum bayar", "Unpaid"] };

export function modeLabel(order: Pick<Order, "mode" | "table" | "pickupAt">, pick: 0 | 1): string {
  if (order.mode === "dinein") return [`Meja ${order.table || "?"}`, `Table ${order.table || "?"}`][pick]!;
  if (order.mode === "pickup") return [`Ambil ${order.pickupAt.replace(":", ".")}`, `Pick-up ${order.pickupAt}`][pick]!;
  return ["Bawa pulang", "Takeaway"][pick]!;
}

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
    <div className="modal" role="dialog" aria-modal="true" aria-label={item.name[lang]}>
      <button className="modal-scrim" type="button" aria-label={t("Tutup", "Close")} onClick={onClose} />
      <div className="modal-box">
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
      </div>
    </div>
  );
}

/** Pembayaran: tunai dengan kembalian, QRIS simulasi, atau debit. */
function Payment({ total, onPaid, onClose }: { total: number; onPaid: (method: Method, cash: number) => void; onClose: () => void }) {
  const t = useT();
  const [method, setMethod] = useState<Method>("tunai");
  const [cash, setCash] = useState(total);
  const change = cash - total;
  const ok = method !== "tunai" || cash >= total;

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={t("Pembayaran", "Payment")}>
      <button className="modal-scrim" type="button" aria-label={t("Tutup", "Close")} onClick={onClose} />
      <div className="modal-box">
        <header className="modal-head">
          <div>
            <h2>{t("Pembayaran", "Payment")}</h2>
            <p className="pay-total num">{rupiah(total)}</p>
          </div>
          <button className="icon-btn" type="button" onClick={onClose} aria-label={t("Tutup", "Close")}>
            <Icon name="close" />
          </button>
        </header>
        <div className="modal-body">
          <div className="seg seg-block" role="group" aria-label={t("Cara bayar", "Payment method")}>
            {(["tunai", "qris", "debit"] as Method[]).map((entry) => (
              <button key={entry} type="button" aria-pressed={method === entry} onClick={() => setMethod(entry)}>
                {t(PAY_LABEL[entry][0], PAY_LABEL[entry][1])}
              </button>
            ))}
          </div>
          {method === "tunai" && (
            <>
              <label className="field">
                <span>{t("Uang diterima", "Cash received")}</span>
                <input className="input pos-cash num" inputMode="numeric" value={cash ? cash.toLocaleString("id-ID") : ""} onChange={(event) => setCash(Math.min(99_999_999, Number(event.target.value.replace(/\D/g, "")) || 0))} />
              </label>
              <div className="pos-quick">
                {cashSuggestions(total).map((amount) => (
                  <button key={amount} type="button" aria-pressed={cash === amount} onClick={() => setCash(amount)}>
                    {amount === total ? t("Uang pas", "Exact") : rupiah(amount).replace("Rp ", "")}
                  </button>
                ))}
              </div>
              <p className="pos-change" data-short={change < 0}>
                <span>{change < 0 ? t("Kurang", "Short by") : t("Kembalian", "Change")}</span>
                <b className="num">{rupiah(Math.abs(change))}</b>
              </p>
            </>
          )}
          {method === "qris" && (
            <div className="pos-qris">
              <Qr value={`ADFA CAFE DEMO | ${total} | bukan pembayaran sungguhan`} size={150} label={t("Kode QR simulasi", "Simulated QR code")} />
              <p>{t("Tunjukkan kode ini ke pembeli. Ini simulasi: tidak ada uang yang berpindah.", "Show this code to the guest. This is a simulation: no money moves.")}</p>
            </div>
          )}
          {method === "debit" && <p className="pos-hint">{t("Masukkan nominal di mesin EDC, minta pembeli menempelkan kartu, lalu tekan tombol di bawah setelah struk EDC keluar.", "Key the amount into the card terminal, have the guest tap their card, then confirm below once the terminal slip prints.")}</p>}
        </div>
        <footer className="modal-foot">
          <button className="btn btn-primary btn-block" type="button" disabled={!ok} onClick={() => onPaid(method, method === "tunai" ? cash : 0)}>
            {method === "tunai" ? t("Terima tunai", "Take cash") : method === "qris" ? t("Pembayaran diterima", "Payment received") : t("Kartu berhasil", "Card approved")}
          </button>
        </footer>
      </div>
    </div>
  );
}

function Receipt({ order, onClose }: { order: Order; onClose: () => void }) {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const tax = Math.round(order.total - order.total / 1.1);
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={t("Struk", "Receipt")}>
      <button className="modal-scrim" type="button" aria-label={t("Tutup", "Close")} onClick={onClose} />
      <div className="modal-box modal-receipt">
        <div className="receipt" id="receipt">
          <p className="receipt-brand">ADFA CAFE</p>
          <p>
            {site.address.street}, {site.address.area}
          </p>
          <p>{t("DEMO KONSEP · BUKAN STRUK RESMI", "CONCEPT DEMO · NOT AN OFFICIAL RECEIPT")}</p>
          <hr />
          <p className="receipt-row">
            <span>#{order.no}</span>
            <span>
              {longDate(order.day, lang, false)} {clock(order.at, lang)}
            </span>
          </p>
          <p className="receipt-row">
            <span>{modeLabel(order, pick)}</span>
            <span>
              {t("Kasir", "Cashier")}: {CASHIER}
            </span>
          </p>
          {order.name && <p>{t(`Atas nama ${order.name}`, `Name: ${order.name}`)}</p>}
          <hr />
          {order.lines.map((line) => {
            const extras = describeOpts(line, lang);
            return (
              <div key={line.key} className="receipt-line">
                <p className="receipt-row">
                  <span>
                    {line.qty} × {itemById(line.itemId)?.name[lang]}
                  </span>
                  <span>{(line.unit * line.qty).toLocaleString("id-ID")}</span>
                </p>
                {extras.length > 0 && <p className="receipt-sub">{extras.join(", ")}</p>}
              </div>
            );
          })}
          <hr />
          <p className="receipt-row">
            <span>Subtotal</span>
            <span>{order.subtotal.toLocaleString("id-ID")}</span>
          </p>
          {order.discount > 0 && (
            <p className="receipt-row">
              <span>{t("Diskon", "Discount")}</span>
              <span>-{order.discount.toLocaleString("id-ID")}</span>
            </p>
          )}
          <p className="receipt-row receipt-total">
            <span>TOTAL</span>
            <span>Rp {order.total.toLocaleString("id-ID")}</span>
          </p>
          <p className="receipt-row">
            <span>{t("Termasuk PB1 10%", "Incl. 10% tax")}</span>
            <span>{tax.toLocaleString("id-ID")}</span>
          </p>
          <p className="receipt-row">
            <span>{PAY_LABEL[order.pay][pick]}</span>
            <span>{order.pay === "tunai" ? order.cash.toLocaleString("id-ID") : order.paid ? order.total.toLocaleString("id-ID") : "-"}</span>
          </p>
          {order.pay === "tunai" && (
            <p className="receipt-row">
              <span>{t("Kembalian", "Change")}</span>
              <span>{(order.cash - order.total).toLocaleString("id-ID")}</span>
            </p>
          )}
          {order.stamps > 0 && <p>{t(`Member: +${order.stamps} stempel`, `Member: +${order.stamps} stamps`)}</p>}
          <hr />
          <p>{t("Terima kasih, sampai jumpa lagi.", "Thank you, see you again.")}</p>
        </div>
        <footer className="modal-foot">
          <button className="btn btn-ghost" type="button" onClick={() => window.print()}>
            <Icon name="print" width={18} height={18} /> {t("Cetak", "Print")}
          </button>
          <button className="btn btn-primary" type="button" onClick={onClose}>
            {t("Selesai", "Done")}
          </button>
        </footer>
      </div>
    </div>
  );
}

export function Pos() {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const store = useStore();
  const [tab, setTab] = useState<"jual" | "pesanan" | "shift">("jual");
  const [category, setCategory] = useState<CategoryId | "semua">("semua");
  const [query, setQuery] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [mode, setMode] = useState<"dinein" | "takeaway">("dinein");
  const [table, setTable] = useState("");
  const [name, setName] = useState("");
  const [percent, setPercent] = useState(0);
  const [memberOn, setMemberOn] = useState(false);
  const [picking, setPicking] = useState<Item | null>(null);
  const [paying, setPaying] = useState<{ orderId?: string; total: number } | null>(null);
  const [receipt, setReceipt] = useState<Order | null>(null);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [now, setNow] = useState(0);

  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 20_000);
    return () => window.clearInterval(timer);
  }, []);

  const items = useMemo(() => {
    const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return MENU.filter((item) => (category === "semua" || item.cat === category) && words.every((word) => `${item.name.id} ${item.name.en}`.toLowerCase().includes(word)));
  }, [category, query]);

  const sum = totals(lines, { manualPercent: percent });
  const today = now ? wib(now).key : "";
  const orders = today ? ordersOn(store, today) : [];
  const waiting = orders.filter((order) => order.status !== "done" && order.status !== "void");
  const unpaid = orders.filter((order) => !order.paid && order.status !== "void").length;

  const tap = (item: Item) => {
    if (store.soldOut.includes(item.id)) return toast(t(`${item.name.id} sedang habis`, `${item.name.en} is sold out`), "warn");
    if (item.groups.length) return setPicking(item);
    const line = makeLine(item.id, 1);
    if (line) setLines((current) => mergeLine(current, line));
  };

  const setQty = (key: string, qty: number) => setLines((current) => (qty <= 0 ? current.filter((line) => line.key !== key) : current.map((line) => (line.key === key ? { ...line, qty: clampQty(qty) } : line))));

  const clear = () => {
    setLines([]);
    setName("");
    setTable("");
    setPercent(0);
    setMemberOn(false);
    setTicketOpen(false);
  };

  const paid = (method: Method, cash: number) => {
    const at = Date.now();
    if (paying?.orderId) {
      const id = paying.orderId;
      const next = update((state) => payOrder(state, id, method, cash, at));
      setReceipt(next.orders.find((order) => order.id === id) || null);
    } else {
      const result = { order: null as Order | null };
      update((state) => {
        const out = createOrder(state, { channel: "kasir", lines, mode, table, name, manualPercent: percent, pay: method, cash, member: memberOn }, at);
        result.order = out.order;
        return out.state;
      });
      if (result.order) {
        setReceipt(result.order);
        clear();
      }
    }
    setPaying(null);
  };

  const canPay = lines.length > 0 && (mode === "takeaway" || Boolean(table));
  const cashSales = orders.filter((order) => order.paid && order.status !== "void");
  const byPay = (method: Method) => cashSales.filter((order) => order.pay === method).reduce((total, order) => total + order.total, 0);

  return (
    <div className="pos" data-tab={tab}>
      <div className="pos-tabs seg" role="tablist" aria-label={t("Bagian kasir", "POS sections")}>
        <button type="button" role="tab" aria-selected={tab === "jual"} onClick={() => setTab("jual")}>
          {t("Jual", "Sell")}
        </button>
        <button type="button" role="tab" aria-selected={tab === "pesanan"} onClick={() => setTab("pesanan")}>
          {t("Pesanan", "Orders")}
          {waiting.length > 0 && <b className="pos-count mono">{waiting.length}</b>}
        </button>
        <button type="button" role="tab" aria-selected={tab === "shift"} onClick={() => setTab("shift")}>
          Shift
        </button>
      </div>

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
                  <dt>{t(`Subtotal · ${sum.count} item`, `Subtotal · ${sum.count} items`)}</dt>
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
              <button className="btn btn-primary btn-block pos-pay" type="button" disabled={!canPay} onClick={() => setPaying({ total: sum.total })}>
                {t("Bayar", "Charge")} {lines.length > 0 && rupiah(sum.total)}
              </button>
              {lines.length > 0 && !canPay && <p className="note">{t("Pilih nomor meja dulu.", "Choose a table number first.")}</p>}
            </footer>
          </aside>

          {lines.length > 0 && !ticketOpen && (
            <button className="pos-bar" type="button" onClick={() => setTicketOpen(true)}>
              <span>{t(`${sum.count} item`, `${sum.count} items`)}</span>
              <b className="num">{rupiah(sum.total)}</b>
              <span>
                {t("Lihat tiket", "View ticket")} <Icon name="arrow" width={18} height={18} />
              </span>
            </button>
          )}
        </div>
      )}

      {tab === "pesanan" && (
        <section className="pos-orders" aria-label={t("Pesanan hari ini", "Today's orders")}>
          <header className="pos-orders-head">
            <h2>{t("Pesanan hari ini di perangkat ini", "Today's orders on this device")}</h2>
            <p>
              {t(`${waiting.length} berjalan · ${unpaid} belum dibayar`, `${waiting.length} in progress · ${unpaid} unpaid`)}
            </p>
          </header>
          {orders.length === 0 ? (
            <div className="empty card">
              <Icon name="bell" width={30} height={30} />
              <p>{t("Belum ada pesanan. Pesanan dari web dan kasir muncul di sini. Pesanan simulasi masuk tiap sekitar 40 detik.", "No orders yet. Web and POS orders show up here. A simulated order arrives about every 40 seconds.")}</p>
            </div>
          ) : (
            <div className="pos-table-wrap">
              <table className="pos-table">
                <thead>
                  <tr>
                    <th>No.</th>
                    <th>{t("Jam", "Time")}</th>
                    <th>{t("Asal", "Source")}</th>
                    <th>{t("Isi", "Items")}</th>
                    <th className="right">Total</th>
                    <th>{t("Bayar", "Payment")}</th>
                    <th>Status</th>
                    <th>
                      <span className="sr">{t("Aksi", "Actions")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => {
                    const next = nextStatus(order.status);
                    return (
                      <tr key={order.id} data-status={order.status}>
                        <td className="mono">#{order.no}</td>
                        <td className="mono">{clock(order.at, lang)}</td>
                        <td>
                          <span className={`pill ${order.channel === "web" ? "pill-accent" : "pill-line"}`}>{order.channel === "web" ? "Web" : t("Kasir", "POS")}</span>
                          <small>
                            {modeLabel(order, pick)}
                            {order.name ? ` · ${order.name}` : ""}
                          </small>
                        </td>
                        <td className="pos-table-items">{order.lines.map((line) => `${line.qty}× ${itemById(line.itemId)?.name[lang]}`).join(", ")}</td>
                        <td className="num right">{rupiah(order.total)}</td>
                        <td>
                          <span className={`pill ${order.paid ? "pill-green" : "pill-amber"}`}>{order.paid ? PAY_LABEL[order.pay][pick] : PAY_LABEL.nanti[pick]}</span>
                        </td>
                        <td>
                          <span className={`pill ${order.status === "done" ? "pill-line" : order.status === "void" ? "pill-red" : order.status === "ready" ? "pill-green" : "pill-ink"}`}>{STATUS_LABEL[order.status][pick]}</span>
                        </td>
                        <td className="pos-actions">
                          {!order.paid && order.status !== "void" && (
                            <button className="btn btn-primary btn-sm" type="button" onClick={() => setPaying({ orderId: order.id, total: order.total })}>
                              {t("Terima bayar", "Take payment")}
                            </button>
                          )}
                          {next && order.status !== "void" && (next !== "done" || order.paid) && (
                            <button className="btn btn-ghost btn-sm" type="button" onClick={() => update((state) => setStatus(state, order.id, next, Date.now()))}>
                              {NEXT_LABEL[next]![pick]}
                            </button>
                          )}
                          {order.status === "new" && (
                            <button className="btn btn-ghost btn-sm" type="button" onClick={() => update((state) => setStatus(state, order.id, "void", Date.now()))}>
                              {t("Batalkan", "Void")}
                            </button>
                          )}
                          {order.paid && (
                            <button className="icon-btn" type="button" onClick={() => setReceipt(order)} aria-label={t(`Struk pesanan ${order.no}`, `Receipt for order ${order.no}`)}>
                              <Icon name="print" width={18} height={18} />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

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
                <dd className="num">{cashSales.length}</dd>
              </div>
            </dl>
          </div>
          <div className="card pos-shift-card">
            <h2>{t("Uang masuk per cara bayar", "Takings by payment method")}</h2>
            <dl>
              {(["tunai", "qris", "debit"] as Method[]).map((method) => (
                <div key={method}>
                  <dt>{PAY_LABEL[method][pick]}</dt>
                  <dd className="num">{rupiah(byPay(method))}</dd>
                </div>
              ))}
              <div className="pos-sum-total">
                <dt>{t("Seharusnya ada di laci", "Expected in the drawer")}</dt>
                <dd className="num">{rupiah(store.shift.float + byPay("tunai"))}</dd>
              </div>
            </dl>
            <p className="note">{t("Angka shift hanya menghitung transaksi yang dibuat di perangkat ini, bukan riwayat contoh di dashboard.", "Shift figures only count sales made on this device, not the sample history in the dashboard.")}</p>
          </div>
        </section>
      )}

      {picking && (
        <Options
          item={picking}
          onClose={() => setPicking(null)}
          onAdd={(line) => {
            setLines((current) => mergeLine(current, line));
            setPicking(null);
          }}
        />
      )}
      {paying && <Payment total={paying.total} onPaid={paid} onClose={() => setPaying(null)} />}
      {receipt && <Receipt order={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}
