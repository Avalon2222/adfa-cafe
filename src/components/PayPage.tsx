"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent } from "react";
import { Icon, Mark } from "./Icon";
import { useHref, useLang, useT } from "./Lang";
import { ReceiptPaper } from "./ReceiptPaper";
import { itemById } from "@/content/menu";
import { buzz, play, useSound } from "@/lib/alerts";
import { rupiah, switchLang } from "@/lib/i18n";
import { cleanCode, due, randomCode } from "@/lib/room";
import type { Order, Payment } from "@/lib/room";
import { payLink } from "@/lib/session";
import { isMine } from "@/lib/store";
import { clock, elapsed, longDate, wib } from "@/lib/time";
import { deviceId, send, useClock, useLive, useScreen, useStore } from "@/lib/useStore";

const BALANCE_KEY = "adfa-cafe:saldo";
const START_BALANCE = 500_000;

function readBalance(): number {
  try {
    const value = Number(localStorage.getItem(BALANCE_KEY));
    return value > 0 ? value : START_BALANCE;
  } catch {
    return START_BALANCE;
  }
}

type Receipt = { amount: number; at: number; ref: string; name: string; left: number };

/**
 * Halaman yang terbuka saat QR pembayaran dipindai: dompet khayalan dengan saldo mainan. Tidak ada
 * nomor kartu, PIN, atau data asli yang diminta, tetapi statusnya sampai ke kasir dan dapur saat itu juga.
 */
export function PayPage() {
  const lang = useLang();
  const t = useT();
  const href = useHref();
  const pathname = usePathname();
  const store = useStore();
  const { link, session } = useLive();
  const now = useClock();
  const [code, setCode] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [state, setState] = useState<"ready" | "sending" | "done">("ready");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [balance, setBalance] = useState(START_BALANCE);
  const [problem, setProblem] = useState("");
  const [paper, setPaper] = useState(false);
  useSound();

  useEffect(() => {
    setCode(cleanCode(new URLSearchParams(location.search).get("kode")));
    setBalance(readBalance());
  }, []);
  useScreen("bayar", Boolean(code), code || "");

  const payment = store.payments.find((entry) => entry.id === code);
  const order = payment && store.orders.find((entry) => entry.id === payment.orderId);
  const settled = link === "live" || link === "local";
  const status = payment?.status;

  // Memberi tahu pemilik QR bahwa halamannya sudah terbuka, diulang selama halamannya masih dilihat.
  useEffect(() => {
    if (!code || !settled || status !== "open") return;
    const look = () => document.visibilityState === "visible" && void send({ k: "look", payment: code });
    look();
    const timer = window.setInterval(look, 45_000);
    return () => window.clearInterval(timer);
  }, [code, settled, status]);

  const pay = async () => {
    if (!payment || !order || state !== "ready") return;
    setProblem("");
    setState("sending");
    const started = Date.now();
    const share = payment.parts[payment.paid.length] ?? 0;
    const ack = await send({ k: "pay", payment: payment.id, name: name.trim() || undefined });
    // Prosesnya dibuat terlihat sebentar, seperti dompet sungguhan.
    await new Promise((resolve) => window.setTimeout(resolve, Math.max(0, 900 - (Date.now() - started))));
    if (!ack.ok) {
      setState("ready");
      setProblem(ack.error === "offline" || ack.error === "busy" ? t("Belum terkirim. Periksa sambungan internet, lalu coba lagi.", "It didn't go through. Check your connection and try again.") : t("Pembayaran ini sudah tidak bisa diterima.", "This payment can no longer be accepted."));
      return;
    }
    const amount = ack.amount ?? share;
    const before = readBalance();
    // Saldo mainan terisi lagi sendiri supaya demonya tidak pernah macet.
    const after = before - amount >= 25_000 ? before - amount : START_BALANCE;
    try {
      localStorage.setItem(BALANCE_KEY, String(after));
    } catch {
      // Hanya tampilan, jadi tidak apa-apa kalau tidak tersimpan.
    }
    setBalance(after);
    setReceipt({ amount, at: Date.now(), ref: `DEMO-${payment.id}-${payment.paid.length + 1}`, name: name.trim(), left: payment.parts.length - payment.paid.length - 1 });
    setState("done");
    play("paid");
    buzz([70, 50, 160]);
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  };

  const again = () => {
    setReceipt(null);
    setName("");
    setState("ready");
  };

  const mine = Boolean(order && isMine(order, deviceId()) && order.channel === "web");
  const late = Boolean(payment && status === "open" && now && payment.expiresAt <= now);

  let body;
  if (code === null || (code && !payment && !settled)) body = <Waiting slow={link === "lost"} />;
  else if (!code || !payment || !order)
    body = (
      <Message icon="qr" title={t("Kode pembayaran tidak ditemukan", "Payment code not found")} text={t("Mungkin demonya sudah dimulai ulang. Buat pesanan baru, lalu pindai QR yang muncul.", "The demo may have been restarted. Place a new order and scan the code it shows.")}>
        <Link className="pw-btn" href={href("/menu")}>
          {t("Buka menu", "Open the menu")}
        </Link>
      </Message>
    );
  else if (receipt) body = <Done receipt={receipt} order={order} payment={payment} mine={mine} now={now} again={again} />;
  else if (status === "paid" || order.paid)
    body = (
      <Message icon="check" good title={t("Tagihan ini sudah lunas", "This bill is already paid")} text={t(`${rupiah(order.total)} untuk pesanan #${order.no} sudah diterima.`, `${rupiah(order.total)} for order #${order.no} has been received.`)}>
        <Progress order={order} />
        {mine && (
          <Link className="pw-btn" href={href("/pesanan")}>
            {t("Lihat pesanan", "See the order")}
          </Link>
        )}
      </Message>
    );
  else if (status !== "open" || late || order.status === "void") body = <Expired order={order} mine={mine} />;
  else {
    const index = payment.paid.length;
    const share = payment.parts[index] ?? 0;
    const people = payment.parts.length;
    body = (
      <>
        <section className="pw-bill">
          <div className="pw-shop">
            <span className="pw-logo">
              <Mark />
            </span>
            <p>
              <b>ADFA Cafe</b>
              <small>
                {t("Pesanan", "Order")} #{order.no}
                {order.table ? t(` · Meja ${order.table}`, ` · Table ${order.table}`) : ""}
              </small>
            </p>
            <span className="pw-time num" data-late={now > 0 && payment.expiresAt - now < 60_000}>
              <Icon name="clock" width={14} height={14} />
              {elapsed(now ? payment.expiresAt - now : payment.expiresAt - payment.at)}
            </span>
          </div>
          <p className="pw-label">{people > 1 ? t(`Bagian ${index + 1} dari ${people}`, `Share ${index + 1} of ${people}`) : t("Total bayar", "Amount due")}</p>
          <p className="pw-amount num">{rupiah(share)}</p>
          {people > 1 && (
            <ol className="pw-parts" aria-label={t("Bagian patungan", "Shares")}>
              {payment.parts.map((part, position) => {
                const paid = payment.paid[position];
                return (
                  <li key={position} data-state={paid ? "paid" : position === index ? "now" : "next"}>
                    <span>{paid ? <Icon name="check" width={13} height={13} /> : position + 1}</span>
                    {paid ? paid.name || t("Lunas", "Paid") : rupiah(part)}
                  </li>
                );
              })}
            </ol>
          )}
          <details className="pw-items">
            <summary>
              {t(`${order.lines.reduce((sum, line) => sum + line.qty, 0)} item di pesanan ini`, `${order.lines.reduce((sum, line) => sum + line.qty, 0)} item(s) in this order`)} <Icon name="down" width={15} height={15} />
            </summary>
            <ul>
              {order.lines.map((line) => (
                <li key={line.key}>
                  <img src={`/menu/${line.itemId}.webp`} alt="" width={36} height={36} loading="lazy" />
                  <span>
                    {line.qty} × {itemById(line.itemId)?.name[lang]}
                  </span>
                  <span className="num">{rupiah(line.unit * line.qty)}</span>
                </li>
              ))}
            </ul>
          </details>
        </section>

        <section className="pw-source">
          <span className="pw-coin">
            <Icon name="wallet" />
          </span>
          <p>
            <b>{t("Saldo mainan", "Play money")}</b>
            <small className="num">{rupiah(balance)}</small>
          </p>
          <Icon name="check" className="pw-picked" width={18} height={18} />
        </section>

        {people > 1 && (
          <label className="pw-name">
            <span>{t("Nama Anda (opsional)", "Your name (optional)")}</span>
            <input value={name} maxLength={24} autoComplete="given-name" onChange={(event) => setName(event.target.value)} placeholder={t("Supaya teman tahu siapa yang sudah bayar", "So friends know who has paid")} />
          </label>
        )}

        {problem && (
          <p className="pw-problem" role="alert">
            {problem}
          </p>
        )}

        <div className="pw-foot">
          <Slider busy={state === "sending"} label={t(`Geser untuk bayar ${rupiah(share)}`, `Slide to pay ${rupiah(share)}`)} wait={t("Memproses…", "Processing…")} onPay={() => void pay()} />
          <p className="pw-safe">{t("Simulasi. Tidak ada uang sungguhan yang berpindah, dan halaman ini tidak meminta PIN atau data kartu.", "This is a simulation. No real money moves, and this page never asks for a PIN or card details.")}</p>
        </div>
      </>
    );
  }

  return (
    <div className="pw" data-state={receipt ? "done" : state}>
      <div className="pw-phone">
        <header className="pw-head">
          <span className="pw-brand">
            <i /> {t("Dompet Demo", "Demo Wallet")}
          </span>
          <span className="pw-tag">{t("Simulasi", "Simulation")}</span>
          <a className="pw-lang" href={`${switchLang(pathname, lang === "en" ? "id" : "en")}${code ? `?kode=${code}` : ""}`} aria-label={t("Switch to English", "Ganti ke bahasa Indonesia")}>
            {lang === "en" ? "ID" : "EN"}
          </a>
        </header>
        <main className="pw-main">{body}</main>
        {receipt && order && (
          <div className="pw-extra">
            <button type="button" className="pw-link" aria-expanded={paper} onClick={() => setPaper((value) => !value)}>
              <Icon name="receipt" width={16} height={16} /> {paper ? t("Tutup struk", "Hide the receipt") : t("Lihat struk", "See the receipt")}
            </button>
            {paper && <ReceiptPaper order={order} />}
          </div>
        )}
        {receipt && receipt.left > 0 && code && <Share url={payLink(typeof location === "undefined" ? "" : location.origin, lang, session.code, code)} />}
      </div>
    </div>
  );
}

function Waiting({ slow }: { slow: boolean }) {
  const t = useT();
  return (
    <div className="pw-wait" role="status">
      <i className="spinner" />
      <p>{slow ? t("Menyambung lagi…", "Reconnecting…") : t("Membuka tagihan…", "Opening the bill…")}</p>
    </div>
  );
}

function Message({ icon, good = false, title, text, children }: { icon: string; good?: boolean; title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="pw-message">
      <span className="pw-badge" data-good={good}>
        <Icon name={icon} width={30} height={30} />
      </span>
      <h1>{title}</h1>
      <p>{text}</p>
      {children}
    </div>
  );
}

function Expired({ order, mine }: { order: Order; mine: boolean }) {
  const t = useT();
  const href = useHref();
  const [busy, setBusy] = useState(false);
  const dead = order.status === "void";
  const renew = async () => {
    setBusy(true);
    const payment = randomCode(6);
    const ack = await send({ k: "qr", order: order.id, payment, parts: 1 });
    setBusy(false);
    if (ack.ok) location.assign(href(`/bayar?kode=${ack.payment || payment}`));
  };
  return (
    <Message icon="clock" title={dead ? t("Pesanan ini dibatalkan", "This order was cancelled") : t("QR ini sudah tidak berlaku", "This QR code is no longer valid")} text={dead ? t("Tidak ada yang perlu dibayar.", "There's nothing to pay.") : mine ? t(`Sisa tagihannya ${rupiah(due(order))}. Buat QR baru untuk melanjutkan.`, `${rupiah(due(order))} is still due. Get a new code to continue.`) : t("Kode berlaku sepuluh menit dan bisa diganti dengan yang baru. Pindai QR terbaru di layar pemesan atau kasir.", "Codes last ten minutes and can be replaced by a newer one. Scan the latest code on the customer's or cashier's screen.")}>
      {mine && !dead && (
        <button type="button" className="pw-btn" disabled={busy} onClick={() => void renew()}>
          <Icon name="refresh" width={18} height={18} /> {t("Buat QR baru", "Get a new code")}
        </button>
      )}
      {mine && (
        <Link className="pw-btn pw-btn-line" href={href("/pesanan")}>
          {t("Kembali ke pesanan", "Back to the order")}
        </Link>
      )}
    </Message>
  );
}

const STAGES: { status: Order["status"]; label: [string, string] }[] = [
  { status: "new", label: ["Dikonfirmasi", "Confirmed"] },
  { status: "making", label: ["Dibuat", "Being made"] },
  { status: "ready", label: ["Siap", "Ready"] },
  { status: "done", label: ["Selesai", "Done"] },
];

/** Status pesanannya ikut tampil di sini, jadi yang membayar tahu dapur sudah menerimanya. */
function Progress({ order }: { order: Order }) {
  const t = useT();
  const index = STAGES.findIndex((stage) => stage.status === order.status);
  if (index < 0 || !order.sentAt) return null;
  return (
    <ol className="pw-progress" aria-label={t("Status pesanan", "Order status")}>
      {STAGES.map((stage, position) => (
        <li key={stage.status} data-state={position < index || order.status === "done" ? "done" : position === index ? "now" : "todo"}>
          <i />
          {t(...stage.label)}
        </li>
      ))}
    </ol>
  );
}

function Done({ receipt, order, payment, mine, now, again }: { receipt: Receipt; order: Order; payment: Payment; mine: boolean; now: number; again: () => void }) {
  const lang = useLang();
  const t = useT();
  const href = useHref();
  const left = payment.parts.length - payment.paid.length;
  const framed = typeof window !== "undefined" && window.self !== window.top;
  return (
    <div className="pw-done">
      <span className="pw-tick" aria-hidden="true">
        <svg viewBox="0 0 52 52" width="76" height="76">
          <circle cx="26" cy="26" r="24" />
          <path d="M15 27l7.5 7.5L38 19" />
        </svg>
      </span>
      <h1>{t("Pembayaran berhasil", "Payment successful")}</h1>
      <p className="pw-amount num">{rupiah(receipt.amount)}</p>
      <p className="pw-done-to">
        {t("ke ADFA Cafe, pesanan", "to ADFA Cafe, order")} #{order.no}
      </p>
      <dl className="pw-facts">
        <div>
          <dt>{t("Waktu", "Time")}</dt>
          <dd>
            {longDate(wib(receipt.at).key, lang, false)}, {clock(receipt.at, lang)}
          </dd>
        </div>
        {receipt.name && (
          <div>
            <dt>{t("Dibayar oleh", "Paid by")}</dt>
            <dd>{receipt.name}</dd>
          </div>
        )}
        <div>
          <dt>{t("Nomor referensi", "Reference")}</dt>
          <dd className="mono">{receipt.ref}</dd>
        </div>
      </dl>

      {order.paid ? (
        <div className="pw-live">
          <p>
            <span className="dot dot-live" /> {t("Kasir dan dapur sudah menerima pesanan ini.", "The cashier and kitchen have this order.")}
          </p>
          <Progress order={order} />
        </div>
      ) : left > 0 ? (
        <p className="pw-live">{t(`Tinggal ${left} bagian lagi. Dapur mulai membuat begitu semuanya lunas.`, `${left} more ${left === 1 ? "share" : "shares"} to go. The kitchen starts once everyone has paid.`)}</p>
      ) : null}

      <div className="pw-actions">
        {left > 0 && !order.paid && (
          <button type="button" className="pw-btn" onClick={again}>
            {t("Bayar bagian berikutnya", "Pay the next share")}
          </button>
        )}
        {mine || framed ? (
          <Link className={`pw-btn ${left > 0 && !order.paid ? "pw-btn-line" : ""}`} href={href(mine ? "/pesanan" : "/menu")}>
            {mine ? t("Lacak pesanan", "Track the order") : t("Buka menu", "Open the menu")}
          </Link>
        ) : (
          now > 0 && order.paid && <p className="pw-close">{t("Selesai. Halaman ini boleh ditutup.", "All done. You can close this page.")}</p>
        )}
      </div>
    </div>
  );
}

function Share({ url }: { url: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const pass = async () => {
    try {
      if (navigator.share) return await navigator.share({ title: "ADFA Cafe", url });
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Dibatalkan pengguna.
    }
  };
  return (
    <button type="button" className="pw-link" onClick={() => void pass()}>
      <Icon name="copy" width={16} height={16} /> {copied ? t("Tautan disalin", "Link copied") : t("Kirim tautan ke teman", "Send the link to a friend")}
    </button>
  );
}

/** Geser untuk membayar. Diketuk atau ditekan Enter juga bisa: gagangnya bergeser sendiri. */
function Slider({ busy, label, wait, onPay }: { busy: boolean; label: string; wait: string; onPay: () => void }) {
  const track = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ from: number; room: number; moved: boolean } | null>(null);
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!busy && !held) setAt(0);
  }, [busy, held]);

  const finish = () => {
    setHeld(false);
    setAt(1);
    onPay();
  };
  const down = (event: PointerEvent<HTMLButtonElement>) => {
    if (busy || !track.current) return;
    drag.current = { from: event.clientX, room: track.current.clientWidth - 64, moved: false };
    track.current.setPointerCapture(event.pointerId);
    setHeld(true);
  };
  const move = (event: PointerEvent<HTMLButtonElement>) => {
    const held = drag.current;
    if (!held) return;
    const gone = event.clientX - held.from;
    if (Math.abs(gone) > 6) held.moved = true;
    setAt(Math.min(1, Math.max(0, gone / held.room)));
  };
  const up = () => {
    const held = drag.current;
    drag.current = null;
    if (!held) return;
    // Ketukan tanpa geseran diteruskan ke onClick di bawah.
    if (held.moved && at > 0.72) finish();
    else {
      setHeld(false);
      setAt(0);
    }
    if (held.moved) moved.current = true;
  };
  const moved = useRef(false);
  const click = () => {
    if (moved.current) {
      moved.current = false;
      return;
    }
    if (!busy) finish();
  };

  return (
    <button ref={track} type="button" className="pw-slide" data-busy={busy} data-held={held} disabled={busy} style={{ "--at": at } as CSSProperties} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={click}>
      <span className="pw-slide-fill" />
      <span className="pw-slide-text">{busy ? wait : label}</span>
      <span className="pw-slide-knob">{busy ? <i className="spinner" /> : <Icon name="arrow" />}</span>
    </button>
  );
}
