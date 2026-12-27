import type { Metadata } from "next";
import { MenuBrowser } from "@/components/MenuBrowser";
import { isLang, L, localize } from "@/lib/i18n";
import "@/components/shop.css";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang: value } = await params;
  const lang = isLang(value) ? value : "id";
  return { title: "Menu", description: L(lang, "Kopi, non-kopi, makanan, dan pastry ADFA Cafe. Pesan dari meja atau ambil sendiri.", "Coffee, drinks, food and pastry at ADFA Cafe. Order from your table or pick up."), alternates: { canonical: localize(lang, "/menu") } };
}

export default async function MenuPage({ params }: Props) {
  const { lang: value } = await params;
  const lang = isLang(value) ? value : "id";
  return (
    <div className="wrap page-top">
      <header className="page-head">
        <p className="eyebrow">Menu</p>
        <h1 className="h2">{L(lang, "Pilih, pesan, lalu lacak dari meja.", "Choose, order, then track it from your table.")}</h1>
        <p className="lede">{L(lang, "Semua harga sudah termasuk pajak. Ketuk menu untuk melihat pilihan ukuran, susu, dan catatan.", "All prices include tax. Tap an item for sizes, milk options and notes.")}</p>
      </header>
      <MenuBrowser />
    </div>
  );
}
