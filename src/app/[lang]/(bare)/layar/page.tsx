import type { Metadata, Viewport } from "next";
import { CustomerDisplay } from "@/components/staff/Display";
import { isLang, L, localize } from "@/lib/i18n";
import "@/components/staff/staff.css";
import "@/components/staff/live.css";
import "@/components/staff/display.css";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang: value } = await params;
  const lang = isLang(value) ? value : "id";
  return { title: L(lang, "Layar pelanggan", "Customer display"), alternates: { canonical: localize(lang, "/layar") } };
}

export const viewport: Viewport = { themeColor: "#17110e" };

export default function Page() {
  return <CustomerDisplay />;
}
