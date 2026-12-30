import type { Metadata, Viewport } from "next";
import { Stage } from "@/components/staff/Stage";
import { isLang, L, localize } from "@/lib/i18n";
import "@/components/staff/staff.css";
import "@/components/staff/live.css";
import "@/components/staff/stage.css";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang: value } = await params;
  const lang = isLang(value) ? value : "id";
  return { title: L(lang, "Panggung demo", "Demo stage"), alternates: { canonical: localize(lang, "/demo") } };
}

export const viewport: Viewport = { themeColor: "#1f1713" };

export default function Page() {
  return <Stage />;
}
