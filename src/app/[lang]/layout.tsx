import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { LangProvider } from "@/components/Lang";
import { site } from "@/content/site";
import { isLang, LANGS, localize } from "@/lib/i18n";
import "../globals.css";

const display = localFont({ src: "../../fonts/fraunces.woff2", variable: "--font-display", weight: "100 900", display: "swap" });
const sans = localFont({ src: "../../fonts/geist.woff2", variable: "--font-sans", weight: "100 900", display: "swap" });
const mono = localFont({ src: "../../fonts/geist-mono.woff2", variable: "--font-mono", weight: "100 900", display: "swap", preload: false });

export const dynamicParams = false;

export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang: value } = await params;
  const lang = isLang(value) ? value : "id";
  const title = `${site.name} · ${site.tagline[lang]}`;
  return {
    metadataBase: new URL(site.url),
    title: { default: title, template: `%s · ${site.name}` },
    description: site.description[lang],
    applicationName: site.name,
    alternates: { canonical: localize(lang, "/"), languages: { id: "/", en: "/en" } },
    openGraph: { type: "website", siteName: site.name, title, description: site.description[lang], url: localize(lang, "/"), locale: lang === "en" ? "en_US" : "id_ID", images: [{ url: "/og.jpg", width: 1200, height: 630, alt: title }] },
    twitter: { card: "summary_large_image", title, description: site.description[lang], images: ["/og.jpg"] },
    // Proyek konsep untuk kafe fiktif, jadi tidak perlu muncul di mesin pencari.
    robots: { index: false, follow: false },
    formatDetection: { telephone: false, date: false, address: false, email: false },
  };
}

export const viewport: Viewport = { themeColor: "#f5f1ea", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function RootLayout({ children, params }: { children: ReactNode; params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return (
    <html lang={lang} className={`${display.variable} ${sans.variable} ${mono.variable}`} data-scroll-behavior="smooth">
      <body>
        <LangProvider lang={lang}>{children}</LangProvider>
        <div id="veil" aria-hidden="true" />
      </body>
    </html>
  );
}
