import type { ReactNode } from "react";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { SiteExtras } from "@/components/SiteExtras";
import { isLang } from "@/lib/i18n";

export default async function SiteLayout({ children, params }: { children: ReactNode; params: Promise<{ lang: string }> }) {
  const { lang: value } = await params;
  const lang = isLang(value) ? value : "id";
  return (
    <>
      <Header />
      <main>{children}</main>
      <Footer lang={lang} />
      <SiteExtras />
    </>
  );
}
