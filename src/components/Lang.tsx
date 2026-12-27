"use client";

import { createContext, useCallback, useContext } from "react";
import type { ReactNode } from "react";
import { DEFAULT_LANG, localize } from "@/lib/i18n";
import type { Lang } from "@/lib/i18n";

const LangContext = createContext<Lang>(DEFAULT_LANG);

export function LangProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

/** Bahasa halaman, untuk komponen di sisi browser. */
export function useLang(): Lang {
  return useContext(LangContext);
}

/** t("Pesan", "Order") memilih kalimat menurut bahasa halaman. */
export function useT(): (id: string, en: string) => string {
  const lang = useLang();
  return useCallback((id: string, en: string) => (lang === "en" ? en : id), [lang]);
}

/** Mengubah alamat situs menjadi alamat yang sama dalam bahasa halaman. */
export function useHref(): (path: string) => string {
  const lang = useLang();
  return useCallback((path: string) => localize(lang, path), [lang]);
}
