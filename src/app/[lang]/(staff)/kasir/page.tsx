import type { Metadata } from "next";
import { Pos } from "@/components/staff/Pos";
import { isLang, L, localize } from "@/lib/i18n";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang: value } = await params;
  const lang = isLang(value) ? value : "id";
  return { title: L(lang, "Kasir", "Point of sale"), alternates: { canonical: localize(lang, "/kasir") } };
}

export default function Page() {
  return <Pos />;
}
