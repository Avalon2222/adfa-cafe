"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon, Mark } from "./Icon";
import { useHref, useLang, useT } from "./Lang";
import { switchLang } from "@/lib/i18n";
import { handleAnchorClick } from "@/lib/nav";
import { openCart } from "@/lib/ui";
import { useStore } from "@/lib/useStore";

const STATUS = { new: ["Diterima", "Received"], making: ["Sedang dibuat", "Being made"], ready: ["Siap", "Ready"] } as const;

export function Header() {
  const lang = useLang();
  const t = useT();
  const href = useHref();
  const pathname = usePathname();
  const store = useStore();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const count = store.cart.reduce((sum, line) => sum + line.qty, 0);
  const previous = useRef(count);
  const [bump, setBump] = useState(false);
  const active = store.orders.find((order) => !order.sim && order.channel === "web" && (order.status === "new" || order.status === "making" || order.status === "ready"));

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("click", handleAnchorClick);
    return () => {
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("click", handleAnchorClick);
    };
  }, []);

  useEffect(() => {
    if (count > previous.current) {
      setBump(true);
      const timer = window.setTimeout(() => setBump(false), 450);
      previous.current = count;
      return () => window.clearTimeout(timer);
    }
    previous.current = count;
  }, [count]);

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (event instanceof MouseEvent && (event.target as Element).closest(".sheet, .burger")) return;
      setOpen(false);
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const links = [
    { path: "/menu", label: t("Menu", "Menu") },
    { path: "/#ruang", label: t("Ruang", "Space") },
    { path: "/reservasi", label: t("Reservasi", "Reservations") },
    { path: "/member", label: t("Member", "Members") },
  ];
  const bare = pathname === "/en" ? "/" : pathname.startsWith("/en/") ? pathname.slice(3) : pathname;

  return (
    <>
      <header className="header" data-site-header data-scrolled={scrolled}>
        <div className="header-in">
          <Link className="brand" href={bare === "/" ? "#top" : href("/")} aria-label={t("ADFA Cafe, ke beranda", "ADFA Cafe, home")}>
            <Mark />
            ADFA Cafe
          </Link>
          <nav className="nav" aria-label={t("Navigasi utama", "Main navigation")}>
            {links.map((link) => (
              <Link key={link.path} href={href(link.path)} aria-current={bare === link.path ? "page" : undefined}>
                {link.label}
              </Link>
            ))}
            <Link href={href("/#sistem")}>
              {t("Sistem", "System")}
              <span className="nav-badge">{t("demo", "demo")}</span>
            </Link>
          </nav>
          <div className="header-right">
            <span className="concept">{t("Proyek konsep", "Concept project")}</span>
            <div className="langs" role="group" aria-label={t("Bahasa", "Language")}>
              <a href={switchLang(pathname, "id")} aria-current={lang === "id"} hrefLang="id">
                ID
              </a>
              <a href={switchLang(pathname, "en")} aria-current={lang === "en"} hrefLang="en">
                EN
              </a>
            </div>
            {active && (
              <Link className="order-pill" href={href("/pesanan")}>
                <span className="dot dot-live" />
                <span className="num">#{active.no}</span>
                <span className="long">{STATUS[active.status as keyof typeof STATUS][lang === "en" ? 1 : 0]}</span>
              </Link>
            )}
            <button className="icon-btn" type="button" data-cart-button onClick={() => openCart()} aria-label={t(`Keranjang, ${count} item`, `Cart, ${count} items`)}>
              <Icon name="bag" />
              {count > 0 && (
                <span className="badge" data-bump={bump}>
                  {count}
                </span>
              )}
            </button>
            <button className="icon-btn burger" type="button" aria-expanded={open} aria-label={t("Buka navigasi", "Open navigation")} onClick={() => setOpen((value) => !value)}>
              <Icon name={open ? "close" : "burger"} />
            </button>
          </div>
        </div>
      </header>
      {open && (
        <div className="sheet" role="dialog" aria-label={t("Navigasi", "Navigation")}>
          {links.map((link) => (
            <Link key={link.path} href={href(link.path)}>
              {link.label}
            </Link>
          ))}
          <Link href={href("/pesanan")}>{t("Pesanan saya", "My orders")}</Link>
          <hr />
          <small>{t("Sistem di balik meja · demo", "Behind the counter · demo")}</small>
          <Link href={href("/kasir")}>
            {t("Kasir", "Point of sale")} <Icon name="pos" />
          </Link>
          <Link href={href("/dapur")}>
            {t("Layar dapur", "Kitchen display")} <Icon name="kitchen" />
          </Link>
          <Link href={href("/dashboard")}>
            Dashboard <Icon name="chart" />
          </Link>
          <hr />
          <div className="sheet-langs">
            <a href={switchLang(pathname, "id")} aria-current={lang === "id"}>
              Indonesia
            </a>
            <a href={switchLang(pathname, "en")} aria-current={lang === "en"}>
              English
            </a>
          </div>
        </div>
      )}
    </>
  );
}
