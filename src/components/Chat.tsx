"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Icon } from "./Icon";
import { useHref, useLang, useT } from "./Lang";
import { tableById } from "@/content/floor";
import { itemById } from "@/content/menu";
import { answer, fallback, greeting } from "@/lib/chat/engine";
import { detectLang } from "@/lib/chat/nlu";
import type { ChatAction, ChatApiReply, ChatButton, ChatContext, ChatReply } from "@/lib/chat/types";
import { barePath, rupiah } from "@/lib/i18n";
import { glideTo } from "@/lib/nav";
import { defaultOpts, unitPrice } from "@/lib/pricing";
import { awaiting, makingSeconds } from "@/lib/room";
import { addToCart, runningOrders } from "@/lib/store";
import type { State } from "@/lib/store";
import { openCart, openProduct, setChat, useUi } from "@/lib/ui";
import { deviceId, getState, update, useStore } from "@/lib/useStore";
import "./chat.css";

type Message = { id: number; from: "user" | "bara"; text: string; items?: string[]; buttons?: ChatButton[]; chips?: string[]; ai?: boolean };

const STORAGE = "adfa-cafe:chat";
const NUDGE = "adfa-cafe:chat-nudge";
const MAX_LENGTH = 300;
const PLACE_PATH = { menu: "/menu", reservasi: "/reservasi", member: "/member", pesanan: "/pesanan", demo: "/demo" } as const;

/** Keadaan pengunjung untuk Bara. Nama dan nomor telepon tidak ikut. */
function contextFrom(state: State, lang: "id" | "en", now: number): ChatContext {
  const orders = runningOrders(state, deviceId(), false, now)
    .slice(0, 3)
    .map((order) => ({
      no: order.no,
      status: awaiting(order) ? ("unpaid" as const) : (order.status as "new" | "making" | "ready"),
      secondsLeft: order.status === "making" ? Math.max(0, Math.round(makingSeconds(order) - (now - order.makingAt) / 1000)) : 0,
      where: order.mode === "dinein" ? `${lang === "en" ? "Table" : "Meja"} ${tableById(order.table)?.id || order.table}` : `${lang === "en" ? "Pick-up" : "Ambil"} ${order.pickupNext ? (lang === "en" ? "tomorrow " : "besok ") : ""}${order.pickupAt}`,
    }));
  return {
    lang,
    now,
    soldOut: state.soldOut,
    cartCount: state.cart.reduce((sum, line) => sum + line.qty, 0),
    member: state.member ? { stamps: state.member.stamps, rewards: state.member.rewards } : null,
    orders,
  };
}

function BaraIcon({ size = 28 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} fill="none" aria-hidden="true">
      <path d="M7 5h18a4 4 0 0 1 4 4v11a4 4 0 0 1-4 4h-9l-6.500 5.200V24H7a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M16 8.300c2.600 1.900 3.700 4 3.700 6.100 0 2.200-1.600 4-3.700 5.200-2.100-1.200-3.700-3-3.700-5.200 0-2.100 1.100-4.200 3.700-6.100z" fill="currentColor" />
      <path d="M16 11v7.200" stroke="var(--chat-cut, #1f1713)" strokeWidth="1.200" strokeLinecap="round" />
    </svg>
  );
}

export function Chat() {
  const lang = useLang();
  const t = useT();
  const href = useHref();
  const router = useRouter();
  const pathname = usePathname();
  const ui = useUi();
  const store = useStore();
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [typing, setTyping] = useState(false);
  const [nudge, setNudge] = useState(false);
  const [added, setAdded] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const counter = useRef(1);
  const busy = useRef(false);

  // Di HP panggung demo tombolnya menutupi total pesanan, jadi di halaman pesanan tidak ditampilkan.
  const quiet = store.ready && window.self !== window.top && pathname.endsWith("/pesanan");

  // Percakapan bertahan selama tab ini terbuka, juga setelah halaman dimuat ulang.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORAGE) || "[]") as Message[];
      if (Array.isArray(saved) && saved.length) {
        setMessages(saved.slice(-40));
        counter.current = Math.max(...saved.map((entry) => entry.id)) + 1;
      }
    } catch {
      // Simpanan yang rusak diabaikan.
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      sessionStorage.setItem(STORAGE, JSON.stringify(messages.slice(-40)));
    } catch {
      // Penyimpanan penuh atau dimatikan: percakapan tetap jalan tanpa disimpan.
    }
  }, [messages, loaded]);

  const push = useCallback((entry: Omit<Message, "id">) => {
    setMessages((current) => [...current, { ...entry, id: counter.current++ }]);
  }, []);

  // Sapaan pertama, saat panel dibuka dan belum ada percakapan.
  useEffect(() => {
    if (!ui.chat || !loaded || messages.length) return;
    const reply = greeting(contextFrom(getState(), lang, Date.now()));
    push({ from: "bara", text: reply.text, chips: reply.chips });
  }, [ui.chat, loaded, messages.length, lang, push]);

  // Selalu di pesan terbaru.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
  }, [messages, typing, ui.chat]);

  // Esc menutup; di layar besar kolom isian langsung siap diketik.
  useEffect(() => {
    if (!ui.chat) return;
    if (window.matchMedia("(hover: hover) and (min-width: 700px)").matches) inputRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setChat(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ui.chat]);

  // Di ponsel, panel ikut naik saat papan ketik muncul supaya kolom isian tidak tertutup.
  useEffect(() => {
    const viewport = window.visualViewport;
    const panel = panelRef.current;
    if (!ui.chat || !viewport || !panel) return;
    const place = () => {
      const hidden = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      panel.style.setProperty("--chat-kb", `${Math.round(hidden)}px`);
      panel.style.setProperty("--chat-vh", `${Math.round(viewport.height)}px`);
    };
    place();
    viewport.addEventListener("resize", place);
    viewport.addEventListener("scroll", place);
    return () => {
      viewport.removeEventListener("resize", place);
      viewport.removeEventListener("scroll", place);
    };
  }, [ui.chat]);

  // Ajakan kecil sekali per kunjungan, setelah pengunjung melewati film pembuka.
  useEffect(() => {
    // Di HP panggung demo ajakannya hanya menutupi menu.
    if (window.self !== window.top) return;
    if (ui.chat) {
      setNudge(false);
      // Yang sudah membuka chat tidak perlu diajak lagi.
      try {
        sessionStorage.setItem(NUDGE, "1");
      } catch {
        // Tidak apa-apa kalau tidak tersimpan.
      }
      return;
    }
    let seen = false;
    try {
      seen = Boolean(sessionStorage.getItem(NUDGE));
    } catch {
      seen = true;
    }
    if (seen) return;
    let shown = 0;
    let hide = 0;
    const show = () => {
      if (shown) return;
      const gate = document.getElementById("hari-ini");
      if (gate && gate.getBoundingClientRect().top > window.innerHeight * 0.6) return;
      shown = window.setTimeout(() => {
        setNudge(true);
        try {
          sessionStorage.setItem(NUDGE, "1");
        } catch {
          // Tidak apa-apa kalau tidak tersimpan.
        }
        hide = window.setTimeout(() => setNudge(false), 6500);
      }, 2600);
      window.removeEventListener("scroll", show);
    };
    show();
    window.addEventListener("scroll", show, { passive: true });
    return () => {
      window.removeEventListener("scroll", show);
      window.clearTimeout(shown);
      window.clearTimeout(hide);
    };
  }, [ui.chat, pathname]);

  const phone = () => window.matchMedia("(max-width: 700px)").matches;

  const run = useCallback(
    (action: ChatAction) => {
      if (action.type === "add") {
        if (!itemById(action.item)) return;
        update((state) => addToCart(state, action.item, action.qty));
        setAdded((current) => (current.includes(action.item) ? current : [...current, action.item]));
        window.setTimeout(() => setAdded((current) => current.filter((id) => id !== action.item)), 1800);
        return;
      }
      if (action.type === "open") {
        openProduct(action.item);
        return;
      }
      if (action.type === "cart") {
        openCart();
        return;
      }
      const here = barePath(pathname);
      if (action.to in PLACE_PATH) {
        const path = PLACE_PATH[action.to as keyof typeof PLACE_PATH];
        // Sudah di halaman reservasi: formulirnya diisi di tempat, tanpa pindah halaman.
        if (here === path && action.query) window.dispatchEvent(new CustomEvent("adfa:reservasi", { detail: action.query }));
        else if (here !== path) router.push(href(path) + (action.query ? `?${action.query}` : ""));
      } else {
        const target = here === "/" ? document.getElementById(action.to) : null;
        if (target) glideTo(target);
        else router.push(`${href("/")}#${action.to}`);
      }
      if (phone()) setChat(false);
    },
    [href, pathname, router],
  );

  const deliver = useCallback(
    (reply: ChatReply, ai = false) => {
      for (const action of reply.run || []) run(action);
      push({ from: "bara", text: reply.text, items: reply.items, buttons: reply.buttons, chips: reply.chips, ai });
    },
    [push, run],
  );

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim().slice(0, MAX_LENGTH);
      if (!text || busy.current) return;
      busy.current = true;
      setDraft("");
      push({ from: "user", text });
      setTyping(true);
      const ctx = contextFrom(getState(), lang, Date.now());
      const quick = answer(text, ctx);
      if (quick) {
        // Jeda singkat supaya jawaban tidak muncul sebelum pesan pengunjung selesai tampil.
        await new Promise((resolve) => window.setTimeout(resolve, 420));
        deliver(quick);
      } else {
        const history = [...messages.slice(-8).map((entry) => ({ role: entry.from === "user" ? "user" : "assistant", content: entry.text })), { role: "user", content: text }];
        let reply: ChatReply | null = null;
        try {
          const response = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages: history, context: { lang: ctx.lang, soldOut: ctx.soldOut, cartCount: ctx.cartCount, member: ctx.member, orders: ctx.orders } }),
            signal: AbortSignal.timeout(24_000),
          });
          const data = (await response.json()) as ChatApiReply;
          if (response.ok && data.mode === "ai") reply = data.reply;
        } catch {
          reply = null;
        }
        if (reply) deliver(reply, true);
        else deliver(fallback({ ...ctx, lang: detectLang(text, lang) }));
      }
      setTyping(false);
      busy.current = false;
    },
    [deliver, lang, messages, push],
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(draft);
  };

  const reset = () => {
    setMessages([]);
    counter.current = 1;
  };

  const last = messages[messages.length - 1];
  const chips = !typing && last?.from === "bara" ? last.chips || [] : [];

  return (
    <div className="chat-root" data-open={ui.chat}>
      {!ui.chat && !quiet && (
        <>
          {nudge && !pathname.endsWith("/pesanan") && (
            <button className="chat-nudge" type="button" onClick={() => setChat(true)}>
              {t("Bingung pilih? Tanya Bara, biar dipilihkan.", "Not sure what to have? Ask Bara.")}
            </button>
          )}
          <button className="chat-fab" type="button" onClick={() => setChat(true)} aria-label={t("Buka chat dengan Bara", "Open the chat with Bara")}>
            <BaraIcon />
            <span>{t("Tanya Bara", "Ask Bara")}</span>
          </button>
        </>
      )}

      {ui.chat && (
        <div className="chat" role="dialog" aria-label={t("Bara, asisten ADFA Cafe", "Bara, the ADFA Cafe assistant")} ref={panelRef}>
          <header className="chat-head">
            <span className="chat-avatar">
              <BaraIcon size={22} />
            </span>
            <div>
              <b>Bara</b>
              <small>
                <i /> {t("Asisten ADFA Cafe", "ADFA Cafe assistant")}
              </small>
            </div>
            {messages.length > 1 && (
              <button className="chat-tool" type="button" onClick={reset} title={t("Mulai percakapan baru", "Start a new chat")} aria-label={t("Mulai percakapan baru", "Start a new chat")}>
                <Icon name="refresh" width={18} height={18} />
              </button>
            )}
            <button className="chat-tool" type="button" onClick={() => setChat(false)} aria-label={t("Tutup chat", "Close the chat")}>
              <Icon name="close" width={20} height={20} />
            </button>
          </header>

          <div className="chat-list" ref={listRef} aria-live="polite">
            {messages.map((message) => (
              <div key={message.id} className="chat-row" data-from={message.from}>
                <p className="chat-bubble">{message.text}</p>
                {message.items && message.items.length > 0 && (
                  <ul className="chat-items">
                    {message.items.map((id) => {
                      const item = itemById(id);
                      if (!item) return null;
                      const sold = store.soldOut.includes(id);
                      const done = added.includes(id);
                      return (
                        <li key={id}>
                          <button className="chat-item" type="button" onClick={() => run({ type: "open", item: id })}>
                            <img src={`/menu/${id}.webp`} alt="" width={52} height={52} loading="lazy" decoding="async" />
                            <span>
                              <b>{item.name[lang]}</b>
                              <small className="num">{sold ? t("Habis hari ini", "Sold out today") : rupiah(unitPrice(item, defaultOpts(item)))}</small>
                            </span>
                          </button>
                          {!sold && (
                            <button className="chat-plus" type="button" data-done={done} onClick={() => run({ type: "add", item: id, qty: 1 })} aria-label={t(`Tambah ${item.name.id} ke keranjang`, `Add ${item.name.en} to cart`)}>
                              <Icon name={done ? "check" : "plus"} width={18} height={18} />
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {message.buttons && message.buttons.length > 0 && (
                  <div className="chat-buttons">
                    {message.buttons.map((button) => {
                      const done = button.action.type === "add" && added.includes(button.action.item);
                      return (
                        <button key={button.label} type="button" data-done={done} onClick={() => run(button.action)}>
                          {done ? t("Sudah di keranjang", "In your cart") : button.label}
                        </button>
                      );
                    })}
                  </div>
                )}
                {message.ai && <small className="chat-ai">{t("Dijawab AI dari data kafe", "Answered by AI from the cafe's data")}</small>}
              </div>
            ))}
            {typing && (
              <div className="chat-row" data-from="bara">
                <p className="chat-bubble chat-typing" aria-label={t("Bara sedang mengetik", "Bara is typing")}>
                  <i />
                  <i />
                  <i />
                </p>
              </div>
            )}
          </div>

          {chips.length > 0 && (
            <div className="chat-chips">
              {chips.map((chip) => (
                <button key={chip} type="button" onClick={() => void send(chip)}>
                  {chip}
                </button>
              ))}
            </div>
          )}

          <form className="chat-form" onSubmit={submit}>
            <input ref={inputRef} type="text" value={draft} maxLength={MAX_LENGTH} enterKeyHint="send" autoComplete="off" placeholder={t("Tulis pertanyaan atau pesanan…", "Type a question or an order…")} aria-label={t("Pesan untuk Bara", "Message for Bara")} onChange={(event) => setDraft(event.target.value)} />
            <button type="submit" disabled={!draft.trim() || typing} aria-label={t("Kirim", "Send")}>
              <Icon name="send" width={20} height={20} />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
