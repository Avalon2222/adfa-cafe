"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Icon, Mark } from "../Icon";
import { useHref, useLang, useT } from "../Lang";
import { LangSwitch } from "../LangSwitch";
import { Alerts, Bell, SoundButton } from "./Feed";
import { SessionPop } from "./Session";
import { barePath } from "@/lib/i18n";
import type { Role } from "@/lib/news";
import { awaiting, openCount } from "@/lib/room";
import { clock } from "@/lib/time";
import { toast } from "@/lib/ui";
import { resetDemo, useClock, useStore } from "@/lib/useStore";

/** Tombol mulai ulang demo, dengan satu pertanyaan dulu supaya tidak tertekan tanpa sengaja. */
export function ResetButton({ label = false }: { label?: boolean }) {
  const t = useT();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  const go = async () => {
    setBusy(true);
    const ok = await resetDemo();
    setBusy(false);
    setAsking(false);
    toast(ok ? t("Demo dimulai ulang di semua perangkat", "Demo restarted on every device") : t("Belum bisa dimulai ulang. Coba lagi sebentar.", "Couldn't restart yet. Try again in a moment."), ok ? "ok" : "warn");
  };

  if (asking)
    return (
      <span className="staffbar-ask">
        {t("Mulai ulang demo di semua perangkat?", "Restart the demo on every device?")}
        <button type="button" disabled={busy} onClick={() => void go()}>
          {t("Ya", "Yes")}
        </button>
        <button type="button" disabled={busy} onClick={() => setAsking(false)}>
          {t("Batal", "No")}
        </button>
      </span>
    );
  return (
    <button className={label ? "stage-btn" : "staffbar-reset"} type="button" onClick={() => setAsking(true)} title={t("Mulai ulang demo", "Restart the demo")} aria-label={t("Mulai ulang demo", "Restart the demo")}>
      <Icon name="refresh" width={18} height={18} />
      {label && <span>{t("Mulai ulang", "Restart")}</span>}
    </button>
  );
}

/** Bilah atas untuk kasir, layar dapur, dan dashboard. */
export function StaffBar() {
  const lang = useLang();
  const t = useT();
  const href = useHref();
  const pathname = usePathname() || "/";
  const store = useStore();
  const now = useClock(15_000);

  const bare = barePath(pathname);
  const role = (["kasir", "dapur", "dashboard"].find((name) => bare === `/${name}`) || "kasir") as Exclude<Role, "demo">;
  const toCollect = store.orders.filter((order) => order.status !== "void" && !order.paid && !order.sim && !awaiting(order)).length;
  const calls = store.calls.filter((call) => !call.doneAt).length;
  const tabs = [
    { path: "/kasir", icon: "pos", label: t("Kasir", "POS"), count: toCollect + calls },
    { path: "/dapur", icon: "kitchen", label: t("Dapur", "Kitchen"), count: openCount(store.orders) },
    { path: "/dashboard", icon: "chart", label: t("Dashboard", "Dashboard"), count: 0 },
  ];

  return (
    <>
      <header className="staffbar" data-dark={bare === "/dapur"}>
        <Link className="staffbar-brand" href={href("/")} aria-label={t("ADFA Cafe, ke situs", "ADFA Cafe, back to the site")}>
          <Mark width={26} height={26} />
          <span>ADFA Cafe</span>
        </Link>
        <nav className="staffbar-tabs" aria-label={t("Layar staf", "Staff screens")}>
          {tabs.map((tab) => (
            <Link key={tab.path} href={href(tab.path)} aria-current={bare === tab.path ? "page" : undefined}>
              <Icon name={tab.icon} width={18} height={18} />
              <span>{tab.label}</span>
              {tab.count ? <b className="mono">{tab.count}</b> : null}
            </Link>
          ))}
        </nav>
        <div className="staffbar-right">
          <span className="staffbar-clock mono">{now ? clock(now, lang) : "--.--"}</span>
          <SessionPop screen={role} />
          <SoundButton />
          <Bell />
          <ResetButton />
          <div className="langs" role="group" aria-label={t("Bahasa", "Language")}>
            <LangSwitch names={{ id: "ID", en: "EN" }} />
          </div>
          <Link className="staffbar-exit" href={href("/demo")} title={t("Panggung demo: semua layar sekaligus", "Demo stage: every screen at once")}>
            <Icon name="monitor" width={16} height={16} /> <span>{t("Panggung", "Stage")}</span>
          </Link>
        </div>
      </header>
      <Alerts role={role} />
    </>
  );
}
