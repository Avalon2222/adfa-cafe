import type { Metadata } from "next";
import { Kds } from "@/components/staff/Kds";
import { isLang, L, localize } from "@/lib/i18n";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang: value } = await params;
  const lang = isLang(value) ? value : "id";
  return { title: L(lang, "Layar dapur", "Kitchen display"), alternates: { canonical: localize(lang, "/dapur") } };
}

export default function Page() {
  return <Kds />;
}
