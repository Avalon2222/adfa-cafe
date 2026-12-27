import type { Metadata } from "next";
import { Dashboard } from "@/components/staff/Dashboard";
import { isLang, L, localize } from "@/lib/i18n";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang: value } = await params;
  const lang = isLang(value) ? value : "id";
  return { title: L(lang, "Dashboard pemilik", "Owner dashboard"), alternates: { canonical: localize(lang, "/dashboard") } };
}

export default function Page() {
  return <Dashboard />;
}
