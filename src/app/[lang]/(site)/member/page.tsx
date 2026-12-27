import type { Metadata } from "next";
import { Member } from "@/components/Member";
import { isLang, L, localize } from "@/lib/i18n";
import "@/components/shop.css";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang: value } = await params;
  const lang = isLang(value) ? value : "id";
  return { title: "Member", description: L(lang, "Kartu stempel digital ADFA Cafe: sembilan stempel, satu minuman gratis.", "The ADFA Cafe digital stamp card: nine stamps, one free drink."), alternates: { canonical: localize(lang, "/member") } };
}

export default async function MemberPage({ params }: Props) {
  const { lang: value } = await params;
  const lang = isLang(value) ? value : "id";
  return (
    <div className="wrap page-top">
      <header className="page-head">
        <p className="eyebrow">Member</p>
        <h1 className="h2">{L(lang, "Sembilan stempel, satu minuman gratis.", "Nine stamps, one free drink.")}</h1>
        <p className="lede">{L(lang, "Kartu stempel yang tidak bisa hilang di dompet. Daftar satu menit, tanpa aplikasi.", "A stamp card you can't lose in your wallet. One minute to join, no app needed.")}</p>
      </header>
      <Member />
    </div>
  );
}
