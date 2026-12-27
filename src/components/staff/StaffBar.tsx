"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon, Mark } from "../Icon";
import { useHref, useLang, useT } from "../Lang";
import { switchLang } from "@/lib/i18n";
import { clock } from "@/lib/time";
import { resetDemo, useStaffPage, useStore } from "@/lib/useStore";

/** Bilah atas untuk kasir, layar dapur, dan dashboard. */
export function StaffBar() {
  const lang = useLang();
  const t = useT();
  const href = useHref();
  const pathname = usePathname() || "/";
  const store = useStore();
  const [now, setNow] = useState(0);
  const [asking, setAsking] = useState(false);
  useStaffPage();

  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const bare = pathname.startsWith("/en/") ? pathname.slice(3) : pathname;
  const open = store.orders.filter((order) => order.status === "new" || order.status === "making").length;
  const tabs = [
    { path: "/kasir", icon: "pos", label: t("Kasir", "POS") },
    { path: "/dapur", icon: "kitchen", label: t("Dapur", "Kitchen"), count: open },
    { path: "/dashboard", icon: "chart", label: t("Dashboard", "Dashboard") },
  ];

  return (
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
        <span className="pill pill-amber staffbar-demo">{t("Demo", "Demo")}</span>
        <div className="langs" role="group" aria-label={t("Bahasa", "Language")}>
          <a href={switchLang(pathname, "id")} aria-current={lang === "id"} hrefLang="id">
            ID
          </a>
          <a href={switchLang(pathname, "en")} aria-current={lang === "en"} hrefLang="en">
            EN
          </a>
        </div>
        {asking ? (
          <span className="staffbar-ask">
            {t("Hapus semua data demo di perangkat ini?", "Clear all demo data on this device?")}
            <button
              type="button"
              onClick={() => {
                resetDemo();
                setAsking(false);
              }}
            >
              {t("Ya", "Yes")}
            </button>
            <button type="button" onClick={() => setAsking(false)}>
              {t("Batal", "No")}
            </button>
          </span>
        ) : (
          <button className="staffbar-reset" type="button" onClick={() => setAsking(true)} title={t("Mulai ulang demo", "Reset the demo")} aria-label={t("Mulai ulang demo", "Reset the demo")}>
            <Icon name="refresh" width={18} height={18} />
          </button>
        )}
        <Link className="staffbar-exit" href={href("/")}>
          <Icon name="external" width={16} height={16} /> <span>{t("Ke situs", "To the site")}</span>
        </Link>
      </div>
    </header>
  );
}
