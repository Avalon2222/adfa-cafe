"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Icon, Mark } from "../Icon";
import { useHref, useLang, useT } from "../Lang";
import { LangSwitch } from "../LangSwitch";
import { Qr } from "../Qr";
import { modeLabel, PAY_LABEL } from "../ReceiptPaper";
import { CallStrip, tell } from "./Calls";
import { TableCodes } from "./Dashboard";
import { Alerts, Bell, FeedList, SoundButton } from "./Feed";
import { Hero } from "./Hero";
import { Payment, ReceiptModal } from "./PosPay";
import type { Paying } from "./PosPay";
import { DeviceList, Pop, SCREEN_LABEL, ScreenQr, SessionPop } from "./Session";
import { ResetButton } from "./StaffBar";
import { Halt, playShow, Show } from "./show";
import { StaffToast } from "./StaffToast";
import { TABLES } from "@/content/floor";
import { itemById } from "@/content/menu";
import { rupiah } from "@/lib/i18n";
import { awaiting, DEMO_TABLE, inKitchen, nextStatus, openPayment, since } from "@/lib/room";
import type { Order } from "@/lib/room";
import { tableLink } from "@/lib/session";
import { qrisReport, ratingReport, salesOn, summarize } from "@/lib/stats";
import { clearCart } from "@/lib/store";
import { elapsed, wib } from "@/lib/time";
import { toast } from "@/lib/ui";
import { useOrigin } from "@/lib/useOrigin";
import { onReset, update, useClock, useLive, useScreen, useStore } from "@/lib/useStore";

// ---------- Langkah demo ----------

const STEPS: { id: string; icon: string; name: [string, string]; hint: [string, string] }[] = [
  { id: "scan", icon: "qr", name: ["Scan QR meja", "Scan the table"], hint: ["Tamu duduk dan memindai QR di meja. Tidak perlu memasang aplikasi.", "The guest sits down and scans the QR on the table. No app to install."] },
  { id: "pesan", icon: "bag", name: ["Pilih menu", "Pick from the menu"], hint: ["Pilih menu di HP, lalu tekan keranjang sampai muncul QR bayar.", "Pick something on the phone, then open the cart until the payment QR shows."] },
  { id: "bayar", icon: "wallet", name: ["Bayar QR", "Pay by QR"], hint: ["Scan QR bayarnya atau tekan \"Bayar dari perangkat ini\", lalu geser untuk membayar.", "Scan the payment QR or press \"Pay on this device\", then slide to pay."] },
  { id: "masuk", icon: "pos", name: ["Masuk ke kasir", "Reaches the till"], hint: ["Kasir berbunyi dan status lunas muncul sendiri. Sekarang tekan Mulai buat di Dapur.", "The till chimes and shows it as paid by itself. Now press Start in the kitchen."] },
  { id: "dapur", icon: "flame", name: ["Dibuat dapur", "In the kitchen"], hint: ["HP tamu ikut berubah. Tekan Siap kalau pesanannya sudah jadi.", "The guest's phone updates too. Press Ready once the order is made."] },
  { id: "antar", icon: "bell", name: ["Diantar", "Served"], hint: ["Tamu mendapat kabar di HP. Tekan Diserahkan setelah pesanan sampai di meja.", "The guest gets a notice on the phone. Press Handed over once it's at the table."] },
  { id: "nilai", icon: "star", name: ["Kasih bintang", "Leave a rating"], hint: ["Tamu memberi bintang dari HP, dan nilainya langsung tampil di dashboard.", "The guest rates it on the phone, and the score shows on the dashboard at once."] },
];

const FINISHED: [string, string] = ["Selesai. Satu pesanan dari meja sampai laporan, tanpa kertas. Tekan Mulai ulang untuk klien berikutnya.", "All done. One order from the table to the report, with no paper. Press Restart for the next client."];

function stepsDone(order: Order | undefined, seated: boolean): number {
  if (!order) return seated ? 1 : 0;
  if (order.rating) return 7;
  if (order.status === "done") return 6;
  if (order.status === "ready") return 5;
  // "Masuk ke kasir" tercentang begitu uangnya masuk atau, kalau bayar di kasir, begitu dapur mulai.
  if (order.status === "making") return 4;
  return order.sentAt ? 3 : 2;
}

// ---------- HP di panggung ----------

type View = { at: number; path: string };

/** HP sungguhan tidak menampilkan batang gulir. */
function bare(frame: HTMLIFrameElement) {
  const root = frame.contentDocument?.documentElement;
  if (root) root.style.scrollbarWidth = "none";
}

/** HP simulasi: dimulai dari kamera yang mengarah ke QR meja, lalu menjadi situs yang sebenarnya. */
function Phone({ view, table, onOpen }: { view: View | null; table: string; onOpen: () => void }) {
  const lang = useLang();
  const t = useT();
  const href = useHref();
  const origin = useOrigin();
  const { session } = useLive();
  const now = useClock(15_000);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const url = origin && session.code ? tableLink(origin, lang, session.code, table) : "";

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry!.contentRect.width, height: entry!.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Situs ditampilkan selebar HP sungguhan (390 titik), lalu dikecilkan mengikuti bingkainya.
  const scale = size.width ? size.width / 390 : 1;
  return (
    <div className="phone">
      <div className="phone-bar">
        <span className="num">{now ? `${String(wib(now).hour).padStart(2, "0")}.${String(wib(now).minute).padStart(2, "0")}` : "--.--"}</span>
        <i />
        <Icon name="wifi" width={14} height={14} />
      </div>
      <div className="phone-screen" ref={box}>
        {view && size.width > 0 ? (
          <iframe key={view.at} title={t("HP tamu", "Guest's phone")} src={href(view.path)} onLoad={(event) => bare(event.currentTarget)} style={{ width: 390, height: size.height / scale, transform: `scale(${scale})` }} />
        ) : (
          <button type="button" className="camera" onClick={onOpen} aria-label={t(`Scan QR meja ${table} dan buka menu`, `Scan the table ${table} QR and open the menu`)}>
            <img src="/img/int-c.webp" alt="" />
            <span className="camera-tent">
              <small>ADFA CAFE</small>
              {url ? <Qr value={url} size={132} label={t(`Kode QR meja ${table}`, `QR code for table ${table}`)} /> : <i />}
              <b>{t(`Meja ${table}`, `Table ${table}`)}</b>
              <small>{t("Pindai, pesan, bayar", "Scan, order, pay")}</small>
              <span className="camera-focus" aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
              </span>
            </span>
            <span className="camera-link">
              <Icon name="qr" width={15} height={15} /> {origin.replace(/^https?:\/\//, "") || "cafe.adfastones.com"}
            </span>
            <span className="camera-hint">{t("Ketuk untuk membuka menu", "Tap to open the menu")}</span>
          </button>
        )}
      </div>
    </div>
  );
}

/** Kartu QR besar untuk discan dengan HP sungguhan. */
function BigCode({ table, onTable }: { table: string; onTable: (id: string) => void }) {
  const lang = useLang();
  const t = useT();
  const origin = useOrigin();
  const { session, peers, link } = useLive();
  const url = origin && session.code ? tableLink(origin, lang, session.code, table) : "";
  const phones = peers.guests.filter((guest) => !guest.frame).length;
  return (
    <div className="bigcode">
      <div className="bigcode-card">
        <small>ADFA CAFE</small>
        {url ? <Qr value={url} size={240} label={t(`Kode QR meja ${table}`, `QR code for table ${table}`)} /> : <i className="bigcode-blank" />}
        <b>{t(`Meja ${table}`, `Table ${table}`)}</b>
        <small>{t("Pindai, pesan, bayar", "Scan, order, pay")}</small>
      </div>
      <ol>
        <li>{t("Buka kamera HP, arahkan ke QR ini.", "Open the phone camera and point it at this code.")}</li>
        <li>{t("Pilih menu, bayar dari HP yang sama atau HP lain.", "Pick something and pay from that phone or another one.")}</li>
        <li>{t("Lihat pesanannya muncul di layar sebelah kanan.", "Watch the order show up on the right.")}</li>
      </ol>
      <label className="bigcode-table">
        {t("Ganti meja", "Change table")}
        <select className="select" value={table} onChange={(event) => onTable(event.target.value)}>
          {TABLES.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.id}
            </option>
          ))}
        </select>
      </label>
      {link === "local" ? <DeviceList /> : <p className="bigcode-state" data-on={phones > 0}>{phones > 0 ? t(`${phones} HP tersambung`, `${phones} ${phones === 1 ? "phone" : "phones"} connected`) : t("Belum ada HP yang tersambung", "No phone connected yet")}</p>}
    </div>
  );
}

// ---------- Panel ----------

function Panel({ screen, count, children, wide }: { screen: "kasir" | "dapur" | "dashboard"; count?: number; children: ReactNode; wide?: boolean }) {
  const lang = useLang();
  const t = useT();
  const href = useHref();
  const label = SCREEN_LABEL[screen];
  const name = label.name[lang === "en" ? 1 : 0];
  return (
    <section className="panel" data-screen={screen} data-wide={wide} aria-label={name}>
      <header>
        <span className="panel-icon">
          <Icon name={label.icon} width={18} height={18} />
        </span>
        <h2>{name}</h2>
        {count ? <b className="mono">{count}</b> : null}
        <div>
          <Pop label={t(`Buka ${name} di perangkat lain`, `Open the ${name} on another device`)} button={<Icon name="qr" width={17} height={17} />}>
            <p className="pop-title">
              {t(`${name} di perangkat lain`, `${name} on another device`)}
              <small>{t("Scan dari tablet atau HP kedua. Isinya berubah bersamaan dengan layar ini.", "Scan it with a tablet or second phone. It updates together with this screen.")}</small>
            </p>
            <ScreenQr screen={screen} size={168} />
          </Pop>
          <Link href={href(`/${screen}`)} target="_blank" className="panel-open" title={t(`Buka ${name} layar penuh`, `Open the full ${name}`)}>
            <Icon name="external" width={16} height={16} /> <span>{t("Layar penuh", "Full screen")}</span>
          </Link>
        </div>
      </header>
      <div className="panel-body">{children}</div>
    </section>
  );
}

const brief = (order: Order, lang: "id" | "en") => order.lines.map((line) => `${line.qty}× ${itemById(line.itemId)?.name[lang]}`).join(", ");

function KasirPanel({ orders, now, onPay, onReceipt }: { orders: Order[]; now: number; onPay: (id: string) => void; onReceipt: (order: Order) => void }) {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const store = useStore();
  // Pesanan sungguhan dari HP selalu di atas pesanan contoh.
  const list = orders
    .filter((order) => order.status !== "void" && (order.status !== "done" || !order.sim))
    .sort((a, b) => Number(a.sim) - Number(b.sim) || b.at - a.at)
    .slice(0, 8);
  return (
    <>
      <CallStrip />
      <ul className="till">
        {list.length === 0 && <li className="till-none">{t("Belum ada pesanan. Mulai dari HP di sebelah kiri.", "No orders yet. Start with the phone on the left.")}</li>}
        {list.map((order) => {
          const payment = openPayment(store, order.id);
          return (
            <li key={order.id} data-new={!order.sim && now - (order.paidAt || order.at) < 9000} data-real={!order.sim}>
              <span className="till-no mono">#{order.no}</span>
              <p>
                <b>
                  {modeLabel(order, pick)}
                  {order.name ? ` · ${order.name}` : ""}
                </b>
                <small>{brief(order, lang)}</small>
              </p>
              <span className="till-money num">{rupiah(order.total)}</span>
              {order.paid ? (
                <button className="pill pill-green till-paid" type="button" onClick={() => onReceipt(order)} title={t("Lihat struk", "View the receipt")}>
                  <Icon name="check" width={12} height={12} /> {PAY_LABEL[order.pay][pick]}
                </button>
              ) : awaiting(order) ? (
                <button className="pill pill-amber till-paid" type="button" onClick={() => onPay(order.id)}>
                  <Icon name="qr" width={12} height={12} /> {payment && payment.expiresAt > now ? elapsed(payment.expiresAt - now) : t("Kedaluwarsa", "Expired")}
                </button>
              ) : (
                <button className="btn btn-primary btn-sm" type="button" onClick={() => onPay(order.id)}>
                  {t("Terima bayar", "Take payment")}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

const NEXT: Record<string, [string, string]> = { making: ["Mulai buat", "Start"], ready: ["Siap", "Ready"], done: ["Diserahkan", "Handed over"] };

function DapurPanel({ orders, now }: { orders: Order[]; now: number }) {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const open = orders.filter(inKitchen);
  const columns = [
    { status: "new", title: t("Baru", "New") },
    { status: "making", title: t("Sedang dibuat", "Making") },
    { status: "ready", title: t("Siap diantar", "Ready to serve") },
  ] as const;
  return (
    <div className="line">
      {columns.map((column) => {
        const list = open.filter((order) => order.status === column.status).sort((a, b) => Number(a.sim) - Number(b.sim) || since(a) - since(b));
        return (
          <section key={column.status} data-status={column.status}>
            <h3>
              {column.title} <span className="mono">{list.length}</span>
            </h3>
            <ul>
              {list.length === 0 && <li className="line-none">{t("Kosong", "Nothing here")}</li>}
              {list.map((order) => {
                const next = nextStatus(order.status)!;
                const blocked = next === "done" && !order.paid;
                return (
                  <li key={order.id} className="mini" data-real={!order.sim} data-new={!order.sim && order.status === "new"}>
                    <p>
                      <b className="mono">#{order.no}</b>
                      <span>{modeLabel(order, pick)}</span>
                      <time className="mono">{elapsed(now ? Math.max(0, now - since(order)) : 0)}</time>
                    </p>
                    <small>{brief(order, lang)}</small>
                    <button type="button" disabled={blocked} onClick={() => void tell({ k: "status", order: order.id, to: next }, lang)}>
                      {blocked ? t("Tunggu bayar", "Awaiting payment") : NEXT[next]![pick]}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function DashboardPanel({ orders, now }: { orders: Order[]; now: number }) {
  const lang = useLang();
  const t = useT();
  const { shift } = useStore();
  const { link } = useLive();
  const settled = link === "live" || link === "local";
  const minute = Math.floor(now / 60_000);
  const sales = useMemo(() => (minute ? salesOn({ orders, shift }, wib(minute * 60_000).key, minute * 60_000) : []), [orders, shift, minute]);
  const summary = useMemo(() => summarize(sales), [sales]);
  const qris = qrisReport(sales);
  const rating = ratingReport(orders, sales);
  return (
    <div className="boss">
      <div className="boss-top">
        <div>
          <p className="kpi-label">{t("Omzet hari ini", "Revenue today")}</p>
          <Hero revenue={summary.revenue} live={minute > 0 && settled} />
        </div>
        <dl>
          <div>
            <dt>{t("Transaksi", "Sales")}</dt>
            <dd className="num">{summary.orders}</dd>
          </div>
          <div>
            <dt>{t("QRIS bersih", "Net QRIS")}</dt>
            <dd className="num">{rupiah(qris.net)}</dd>
          </div>
          <div>
            <dt>{t("Penilaian", "Rating")}</dt>
            <dd className="num">{rating.count ? `${rating.average.toFixed(1).replace(".", lang === "en" ? "." : ",")} ★` : "–"}</dd>
          </div>
        </dl>
      </div>
      <FeedList limit={12} />
    </div>
  );
}

// ---------- Panggung ----------

/** Panggung demo: HP tamu di kiri, tiga layar kafe di kanan, semuanya berjalan bersamaan. */
export function Stage() {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const href = useHref();
  const store = useStore();
  const { peers } = useLive();
  const now = useClock(1000);
  useScreen("demo");
  const [table, setTable] = useState(DEMO_TABLE);
  const [mode, setMode] = useState<"layar" | "scan">("layar");
  const [view, setView] = useState<View | null>(null);
  const [small, setSmall] = useState<"kasir" | "dapur" | "dashboard">("kasir");
  const [paying, setPaying] = useState<Paying | null>(null);
  const [receiptId, setReceiptId] = useState("");
  const [cards, setCards] = useState(false);
  const [show, setShow] = useState(false);
  const [full, setFull] = useState(false);
  const run = useRef(0);

  const today = now ? wib(now).key : "";
  const orders = useMemo(() => store.orders.filter((order) => order.day === today), [store.orders, today]);
  // Pesanan yang sedang diikuti: yang terbaru dari HP, sampai beberapa menit setelah selesai.
  const focus = orders.find((order) => !order.sim && order.channel === "web" && order.status !== "void" && (order.status !== "done" || now - order.doneAt < 4 * 60_000));
  const seated = Boolean(view) || peers.guests.some((guest) => guest.table);
  const done = stepsDone(focus, seated);
  const hint = done >= STEPS.length ? FINISHED : STEPS[done]!.hint;

  const go = useCallback((path: string) => {
    setMode("layar");
    setView({ at: Date.now(), path });
  }, []);

  const stop = useCallback(() => {
    run.current += 1;
    setShow(false);
  }, []);

  useEffect(
    () =>
      onReset(() => {
        stop();
        setView(null);
        setPaying(null);
        setReceiptId("");
      }),
    [stop],
  );
  useEffect(() => () => void (run.current += 1), []);
  useEffect(() => {
    const sync = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const play = async () => {
    if (show) return stop();
    const mine = ++run.current;
    setShow(true);
    update(clearCart);
    const player = new Show(
      () => document.querySelector<HTMLIFrameElement>(".phone iframe"),
      () => run.current === mine,
    );
    try {
      await playShow(player, () => go(`/menu?meja=${table}`));
    } catch (error) {
      // Tombolnya tidak ketemu, misalnya karena penonton ikut menekan sesuatu. Pesanannya tetap bisa dilanjutkan sendiri.
      if (!(error instanceof Halt)) toast(t("Alur otomatis berhenti di sini. Lanjutkan sendiri dari HP atau dapur.", "Autoplay stopped here. Carry on from the phone or the kitchen."), "info");
    }
    player.end();
    if (run.current === mine) setShow(false);
  };

  const receipt = receiptId ? store.orders.find((order) => order.id === receiptId) : undefined;
  const paid = useCallback((order: string) => {
    setPaying(null);
    setReceiptId(order);
  }, []);
  const unpaid = orders.filter((order) => !order.paid && order.status !== "void").length;

  return (
    <div className="stage staff" data-small={small}>
      <header className="staffbar stage-bar">
        <Link className="staffbar-brand" href={href("/")} aria-label={t("ADFA Cafe, ke situs", "ADFA Cafe, back to the site")}>
          <Mark width={26} height={26} />
          <span>{t("Panggung demo", "Demo stage")}</span>
        </Link>
        <div className="staffbar-right">
          <SessionPop screen="demo" />
          <SoundButton />
          <Bell />
          <button
            type="button"
            className="staffbar-reset stage-full"
            aria-pressed={full}
            title={t("Layar penuh", "Full screen")}
            aria-label={t("Layar penuh", "Full screen")}
            onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())}
          >
            <Icon name="monitor" width={18} height={18} />
          </button>
          <div className="langs" role="group" aria-label={t("Bahasa", "Language")}>
            <LangSwitch names={{ id: "ID", en: "EN" }} />
          </div>
          <ResetButton label />
        </div>
      </header>

      <section className="steps" aria-label={t("Langkah demo", "Demo steps")}>
        <ol>
          {STEPS.map((step, index) => (
            <li key={step.id} data-state={index < done ? "done" : index === done ? "now" : "next"} aria-current={index === done ? "step" : undefined}>
              <span>
                <Icon name={index < done ? "check" : step.icon} width={17} height={17} />
              </span>
              {step.name[pick]}
            </li>
          ))}
        </ol>
        <div className="steps-foot">
          <p aria-live="polite">{hint[pick]}</p>
          <button type="button" className="btn btn-dark btn-sm" data-on={show} onClick={() => void play()}>
            <Icon name={show ? "close" : "zap"} width={16} height={16} /> {show ? t("Hentikan", "Stop") : t("Jalankan otomatis", "Play it for me")}
          </button>
        </div>
      </section>

      <div className="stage-main">
        <aside className="stage-phone">
          <div className="seg seg-block" role="group" aria-label={t("Cara mencoba sebagai tamu", "How to try it as a guest")}>
            <button type="button" aria-pressed={mode === "layar"} onClick={() => setMode("layar")}>
              <Icon name="phone" width={16} height={16} /> {t("HP di layar", "On-screen phone")}
            </button>
            <button type="button" aria-pressed={mode === "scan"} onClick={() => setMode("scan")}>
              <Icon name="qr" width={16} height={16} /> {t("Pakai HP asli", "Use a real phone")}
            </button>
          </div>
          {/* HP-nya tetap terpasang di belakang, supaya pesanan di dalamnya tidak hilang saat tab diganti. */}
          <div className="stage-slot" hidden={mode !== "layar"}>
            <Phone view={view} table={table} onOpen={() => go(`/menu?meja=${table}`)} />
          </div>
          {mode === "scan" && (
            <BigCode
              table={table}
              onTable={(id) => {
                setTable(id);
                setView(null);
              }}
            />
          )}
          <p className="stage-links">
            <Link href={href("/layar")} target="_blank">
              <Icon name="monitor" width={15} height={15} /> {t("Layar pelanggan", "Customer display")}
            </Link>
            <button type="button" onClick={() => setCards(true)}>
              <Icon name="print" width={15} height={15} /> {t("Kartu QR meja", "Table QR cards")}
            </button>
          </p>
        </aside>

        <div className="stage-try">
          <p>{t("Buka di laptop untuk melihat HP tamu dan ketiga layar kafe berdampingan.", "Open this on a laptop to see the guest's phone next to all three cafe screens.")}</p>
          <Link className="btn btn-primary" href={href(`/menu?meja=${table}`)}>
            <Icon name="qr" width={17} height={17} /> {t(`Pesan sebagai tamu meja ${table}`, `Order as the guest at table ${table}`)}
          </Link>
          <div className="seg seg-block" role="tablist" aria-label={t("Layar kafe", "Cafe screens")}>
            {(["kasir", "dapur", "dashboard"] as const).map((screen) => (
              <button key={screen} type="button" role="tab" aria-selected={small === screen} aria-pressed={small === screen} onClick={() => setSmall(screen)}>
                {SCREEN_LABEL[screen].name[pick]}
              </button>
            ))}
          </div>
        </div>

        <Panel screen="kasir" count={unpaid}>
          <KasirPanel orders={orders} now={now} onPay={(order) => setPaying({ orderId: order })} onReceipt={(order) => setReceiptId(order.id)} />
        </Panel>
        <Panel screen="dashboard">
          <DashboardPanel orders={orders} now={now} />
        </Panel>
        <Panel screen="dapur" count={orders.filter((order) => inKitchen(order) && order.status !== "ready").length} wide>
          <DapurPanel orders={orders} now={now} />
        </Panel>
      </div>

      {paying && <Payment paying={paying} onOrder={() => {}} onPaid={paid} onClose={() => setPaying(null)} />}
      {receipt && !paying && <ReceiptModal order={receipt} onClose={() => setReceiptId("")} />}
      {cards && <TableCodes onClose={() => setCards(false)} />}
      <Alerts role="demo" />
      <StaffToast />
    </div>
  );
}
