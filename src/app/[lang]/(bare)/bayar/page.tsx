import type { Metadata, Viewport } from "next";
import { PayPage } from "@/components/PayPage";
import { isLang, L, localize } from "@/lib/i18n";
import "@/components/pay.css";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang: value } = await params;
  const lang = isLang(value) ? value : "id";
  return { title: L(lang, "Bayar (simulasi)", "Pay (simulation)"), alternates: { canonical: localize(lang, "/bayar") } };
}

export const viewport: Viewport = { themeColor: "#15171c" };

export default function Page() {
  return <PayPage />;
}
