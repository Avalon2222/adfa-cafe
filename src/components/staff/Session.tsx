"use client";

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Icon } from "../Icon";
import { useLang, useT } from "../Lang";
import { Qr } from "../Qr";
import { screenLink } from "@/lib/session";
import { toast } from "@/lib/ui";
import { useOrigin } from "@/lib/useOrigin";
import { join, useLive } from "@/lib/useStore";
import type { Link } from "@/lib/useStore";
import type { Screen } from "@/lib/wire";
import "./live.css";

export const SCREEN_LABEL: Record<Exclude<Screen, "situs" | "bayar">, { icon: string; name: [string, string] }> = {
  kasir: { icon: "pos", name: ["Kasir", "POS"] },
  dapur: { icon: "kitchen", name: ["Dapur", "Kitchen"] },
  dashboard: { icon: "chart", name: ["Dashboard", "Dashboard"] },
  layar: { icon: "monitor", name: ["Layar pelanggan", "Customer display"] },
  demo: { icon: "spark", name: ["Panggung demo", "Demo stage"] },
};

export function linkLabel(link: Link): [string, string] {
  if (link === "live") return ["Tersambung langsung", "Live"];
  if (link === "lost") return ["Menyambung lagi…", "Reconnecting…"];
  if (link === "local") return ["Hanya di perangkat ini", "This device only"];
  return ["Menyambung…", "Connecting…"];
}

/** Kotak kecil yang menutup sendiri saat ditekan di luarnya atau dengan Esc. */
export function Pop({ button, label, className = "", children }: { button: ReactNode; label: string; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div className={`pop ${className}`} ref={box}>
      <button type="button" className="pop-btn" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen((value) => !value)}>
        {button}
      </button>
      {open && <div className="pop-box">{children}</div>}
    </div>
  );
}

/** Kode QR untuk membuka satu layar staf di perangkat lain, di sesi yang sama. */
export function ScreenQr({ screen, size = 148 }: { screen: string; size?: number }) {
  const lang = useLang();
  const t = useT();
  const origin = useOrigin();
  const { session } = useLive();
  const url = origin && session.code ? screenLink(origin, lang, session.code, screen) : "";
  return (
    <div className="screenqr">
      {url ? <Qr value={url} size={size} label={t("Kode QR untuk membuka layar ini di perangkat lain", "QR code to open this screen on another device")} /> : <span className="screenqr-blank" style={{ width: size, height: size }} />}
      <button
        type="button"
        className="link"
        onClick={() =>
          navigator.clipboard
            .writeText(url)
            .then(() => toast(t("Tautan disalin", "Link copied")))
            .catch(() => toast(url, "info"))
        }
      >
        <Icon name="copy" width={14} height={14} /> {t("Salin tautan", "Copy link")}
      </button>
    </div>
  );
}

/** Bergabung ke sesi demo di perangkat lain dengan mengetik kodenya. */
export function JoinForm() {
  const t = useT();
  const [code, setCode] = useState("");
  const clean = code.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6);
  return (
    <form
      className="joinform"
      onSubmit={(event) => {
        event.preventDefault();
        if (join(clean)) {
          setCode("");
          toast(t(`Masuk ke sesi ${clean}`, `Joined session ${clean}`));
        } else toast(t("Kode itu tidak cocok. Isinya enam huruf dan angka.", "That code doesn't match. It has six letters and digits."), "warn");
      }}
    >
      <input className="input mono" value={clean} onChange={(event) => setCode(event.target.value)} placeholder={t("Kode sesi lain", "Another code")} aria-label={t("Kode sesi", "Session code")} autoCapitalize="characters" autoComplete="off" spellCheck={false} />
      <button className="btn btn-dark btn-sm" type="submit" disabled={clean.length !== 6}>
        {t("Gabung", "Join")}
      </button>
    </form>
  );
}

/** Perangkat yang sedang mengikuti sesi ini. */
export function DeviceList() {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const { peers, link } = useLive();
  if (link === "local") return <p className="devices-none">{t("Server demo belum terjangkau, jadi semuanya berjalan di peramban ini dulu. Tab lain di peramban yang sama tetap ikut berubah.", "The demo server can't be reached yet, so everything runs in this browser for now. Other tabs in the same browser still update.")}</p>;
  const counts = new Map<string, number>();
  for (const screen of peers.screens) counts.set(screen, (counts.get(screen) || 0) + 1);
  const phones = peers.guests.filter((guest) => !guest.frame);
  return (
    <ul className="devices">
      {[...counts].map(([screen, count]) => {
        const label = SCREEN_LABEL[screen as keyof typeof SCREEN_LABEL];
        return label ? (
          <li key={screen}>
            <Icon name={label.icon} width={15} height={15} />
            {label.name[pick]}
            {count > 1 && <b className="num">×{count}</b>}
          </li>
        ) : null;
      })}
      {phones.map((guest, index) => (
        <li key={`hp${index}`} data-phone="true">
          <Icon name="phone" width={15} height={15} />
          {guest.table ? t(`HP di meja ${guest.table}`, `Phone at table ${guest.table}`) : t("HP pembeli", "Guest phone")}
        </li>
      ))}
    </ul>
  );
}

/** Tanda sesi di bilah atas: kodenya, sambungannya, dan cara membuka layar ini di perangkat lain. */
export function SessionPop({ screen }: { screen: keyof typeof SCREEN_LABEL }) {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const { link, session, peers } = useLive();
  const others = Math.max(0, peers.screens.length + peers.guests.filter((guest) => !guest.frame).length - 1);
  return (
    <Pop
      className="sesi"
      label={t("Sesi demo dan perangkat yang tersambung", "Demo session and connected devices")}
      button={
        <>
          <i className="link-dot" data-link={link} />
          <b className="mono">{session.code || "······"}</b>
          {others > 0 && (
            <small className="num">
              <Icon name="monitor" width={14} height={14} /> {others + 1}
            </small>
          )}
        </>
      }
    >
      <p className="pop-title">
        {linkLabel(link)[pick]}
        <small>{t("Semua perangkat dengan kode yang sama berubah bersamaan.", "Every device with the same code updates together.")}</small>
      </p>
      <DeviceList />
      <div className="sesi-open">
        <ScreenQr screen={screen} size={112} />
        <p>
          <b>{t(`Buka ${SCREEN_LABEL[screen].name[0]} di perangkat lain`, `Open the ${SCREEN_LABEL[screen].name[1]} on another device`)}</b>
          <small>{t("Scan dari tablet atau HP. Tidak perlu masuk akun.", "Scan it with a tablet or phone. No sign-in needed.")}</small>
        </p>
      </div>
      <JoinForm />
    </Pop>
  );
}
