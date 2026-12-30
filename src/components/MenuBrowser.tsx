"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./Icon";
import { useLang, useT } from "./Lang";
import { MenuCard } from "./MenuCard";
import { TableBar } from "./TableBar";
import { CATEGORIES, MENU } from "@/content/menu";
import type { CategoryId } from "@/content/menu";
import { plural } from "@/lib/i18n";
import { glideTo } from "@/lib/nav";
import { useStore } from "@/lib/useStore";

type Filter = "favorit" | "dingin" | "vegetarian" | "tanpa-kafein";

const FILTERS: { id: Filter; label: [string, string] }[] = [
  { id: "favorit", label: ["Favorit", "Favourites"] },
  { id: "dingin", label: ["Dingin", "Cold"] },
  { id: "tanpa-kafein", label: ["Tanpa kafein", "Caffeine-free"] },
  { id: "vegetarian", label: ["Vegetarian", "Vegetarian"] },
];

function matches(filter: Filter, item: (typeof MENU)[number]): boolean {
  if (filter === "favorit") return item.tags.includes("favorit") || item.tags.includes("signature");
  if (filter === "dingin") return item.temp === "dingin" && item.station === "bar";
  if (filter === "vegetarian") return item.tags.includes("vegetarian");
  return item.tags.includes("tanpa-kafein");
}

export function MenuBrowser() {
  const lang = useLang();
  const t = useT();
  const store = useStore();
  const [category, setCategory] = useState<CategoryId | "semua">("semua");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Filter[]>([]);

  useEffect(() => {
    const wanted = new URLSearchParams(location.search).get("kategori");
    if (wanted && CATEGORIES.some((entry) => entry.id === wanted)) setCategory(wanted as CategoryId);
  }, []);

  const shown = useMemo(() => {
    const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return MENU.filter((item) => {
      if (category !== "semua" && item.cat !== category) return false;
      if (filters.some((filter) => !matches(filter, item))) return false;
      if (!words.length) return true;
      const text = `${item.name.id} ${item.name.en} ${item.desc.id} ${item.desc.en}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [category, query, filters]);

  // Daftar yang tiba-tiba memendek bisa membuat pengunjung terdampar di footer, jadi setelah
  // kategori atau filter berganti, awal daftarnya ditampilkan lagi.
  const list = useRef<HTMLDivElement>(null);
  const settled = useRef("");
  useEffect(() => {
    const now = `${category}|${filters.join()}`;
    const changed = settled.current !== "" && settled.current !== now;
    settled.current = now;
    const element = list.current;
    if (!changed || !element) return;
    const bar = document.querySelector<HTMLElement>("[data-menu-bar]");
    const top = element.getBoundingClientRect().top + window.scrollY - (document.querySelector<HTMLElement>("[data-site-header]")?.offsetHeight || 0) - (bar?.offsetHeight || 0) - 8;
    if (window.scrollY > top) glideTo(top);
  }, [category, filters]);

  const groups = CATEGORIES.map((entry) => ({ ...entry, items: shown.filter((item) => item.cat === entry.id) })).filter((group) => group.items.length);
  const toggle = (filter: Filter) => setFilters((current) => (current.includes(filter) ? current.filter((entry) => entry !== filter) : [...current, filter]));

  return (
    <div className="menu">
      <TableBar />
      <div className="menu-bar" data-menu-bar>
        <div className="menu-tabs" role="tablist" aria-label={t("Kategori menu", "Menu categories")}>
          <button type="button" role="tab" aria-selected={category === "semua"} onClick={() => setCategory("semua")}>
            {t("Semua", "All")}
          </button>
          {CATEGORIES.map((entry) => (
            <button key={entry.id} type="button" role="tab" aria-selected={category === entry.id} onClick={() => setCategory(entry.id)}>
              {entry.name[lang]}
            </button>
          ))}
        </div>
        <label className="menu-search">
          <Icon name="search" />
          <span className="sr">{t("Cari menu", "Search the menu")}</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Cari: latte, croissant, pedas…", "Search: latte, croissant, spicy…")} />
        </label>
      </div>
      <div className="menu-filters" ref={list}>
        {FILTERS.map((filter) => (
          <button key={filter.id} type="button" className="chip" aria-pressed={filters.includes(filter.id)} onClick={() => toggle(filter.id)}>
            {filters.includes(filter.id) && <Icon name="check" width={14} height={14} />}
            {filter.label[lang === "en" ? 1 : 0]}
          </button>
        ))}
        <span className="menu-count">{plural(lang, shown.length, "menu", "item", "items")}</span>
      </div>

      {groups.length === 0 ? (
        <div className="empty card">
          <Icon name="search" width={28} height={28} />
          <p>{t("Tidak ada menu yang cocok. Coba kata lain atau lepas filternya.", "Nothing matches. Try another word or clear the filters.")}</p>
          <button
            className="btn btn-ghost btn-sm"
            type="button"
            onClick={() => {
              setQuery("");
              setFilters([]);
              setCategory("semua");
            }}
          >
            {t("Tampilkan semua", "Show everything")}
          </button>
        </div>
      ) : (
        groups.map((group, index) => (
          <section className="menu-group" key={group.id} aria-label={group.name[lang]}>
            <header>
              <h2 className="display">{group.name[lang]}</h2>
              <p>{group.blurb[lang]}</p>
            </header>
            <div className="menu-grid">
              {group.items.map((item, position) => (
                <MenuCard key={item.id} item={item} soldOut={store.soldOut.includes(item.id)} eager={index === 0 && position < 4} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
