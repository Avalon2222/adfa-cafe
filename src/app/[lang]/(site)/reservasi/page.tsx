import type { Metadata } from "next";
import { Reservation } from "@/components/Reservation";
import { isLang, L, localize } from "@/lib/i18n";
import "@/components/shop.css";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang: value } = await params;
  const lang = isLang(value) ? value : "id";
  return { title: L(lang, "Reservasi meja", "Book a table"), description: L(lang, "Pilih tanggal, jam, dan meja langsung di denah ADFA Cafe.", "Choose a date, a time and your table right on the ADFA Cafe floor plan."), alternates: { canonical: localize(lang, "/reservasi") } };
}

export default async function ReservationPage({ params }: Props) {
  const { lang: value } = await params;
  const lang = isLang(value) ? value : "id";
  return (
    <div className="wrap page-top">
      <header className="page-head">
        <p className="eyebrow">{L(lang, "Reservasi", "Reservations")}</p>
        <h1 className="h2">{L(lang, "Pilih mejanya sendiri, langsung di denah.", "Choose your own table, right on the plan.")}</h1>
        <p className="lede">{L(lang, "Meja yang sudah dipesan di jam itu langsung terlihat. Reservasi gratis, meja ditahan 15 menit.", "Tables already booked for that time show up straight away. Booking is free and we hold the table for 15 minutes.")}</p>
      </header>
      <Reservation />
    </div>
  );
}
