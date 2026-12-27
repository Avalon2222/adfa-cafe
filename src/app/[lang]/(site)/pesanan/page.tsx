import type { Metadata } from "next";
import { OrderTracker } from "@/components/OrderTracker";
import { isLang, L, localize } from "@/lib/i18n";
import "@/components/shop.css";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang: value } = await params;
  const lang = isLang(value) ? value : "id";
  return { title: L(lang, "Pesanan saya", "My orders"), alternates: { canonical: localize(lang, "/pesanan") } };
}

export default async function OrdersPage({ params }: Props) {
  const { lang: value } = await params;
  const lang = isLang(value) ? value : "id";
  return (
    <div className="wrap wrap-narrow page-top">
      <header className="page-head">
        <p className="eyebrow">{L(lang, "Lacak pesanan", "Track your order")}</p>
        <h1 className="h2">{L(lang, "Pesanan saya", "My orders")}</h1>
      </header>
      <OrderTracker />
    </div>
  );
}
