"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLang } from "./Lang";
import { LANGS, switchLang } from "@/lib/i18n";
import type { Lang } from "@/lib/i18n";

/** Tombol ID | EN. Halamannya sama, hanya bahasanya yang berganti, jadi posisi gulirannya dipertahankan. */
export function LangSwitch({ names }: { names: Record<Lang, string> }) {
  const lang = useLang();
  const pathname = usePathname() || "/";
  return LANGS.map((entry) => (
    <Link key={entry} href={switchLang(pathname, entry)} replace scroll={false} prefetch={false} aria-current={lang === entry} hrefLang={entry} lang={entry}>
      {names[entry]}
    </Link>
  ));
}
