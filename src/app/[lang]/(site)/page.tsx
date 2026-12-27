import { Film } from "@/components/Film";
import { Beans, Finder, Invites, Signatures, Space, SystemSection, Today, Visit } from "@/components/Home";
import { isLang, L } from "@/lib/i18n";
import type { Lang } from "@/lib/i18n";
import "@/components/shop.css";
import "@/components/home.css";

function faq(lang: Lang): [string, string][] {
  return [
    [L(lang, "Apakah harus reservasi dulu?", "Do I need to book?"), L(lang, "Tidak. Datang langsung selalu bisa selama ada meja kosong. Reservasi berguna untuk akhir pekan, rombongan di atas empat orang, atau ruang rapat.", "No. Walk-ins are welcome whenever a table is free. Booking helps on weekends, for groups over four, or for the meeting room.")],
    [L(lang, "Bagaimana cara memesan dari meja?", "How do I order from my table?"), L(lang, "Pindai kode QR di meja, pilih menu, lalu bayar dengan QRIS atau di kasir. Pesanan diantar ke meja dan statusnya bisa dilihat di halaman Pesanan.", "Scan the QR code on your table, choose, then pay by QRIS or at the counter. We bring it over, and you can follow its status on the Orders page.")],
    [L(lang, "Pembayaran apa saja yang diterima?", "Which payments do you take?"), L(lang, "QRIS dari semua bank dan dompet digital, kartu debit, dan tunai. Semua harga sudah termasuk pajak restoran 10%.", "QRIS from any bank or e-wallet, debit cards and cash. All prices include the 10% restaurant tax.")],
    [L(lang, "Boleh bekerja lama dengan laptop?", "Can I work here on a laptop?"), L(lang, "Boleh. Wi-Fi 100 Mbps dan stopkontak ada di hampir setiap meja. Pada jam makan siang akhir pekan, meja berempat kami utamakan untuk rombongan.", "Yes. There is 100 Mbps Wi-Fi and an outlet at nearly every table. At weekend lunch we keep the four-seat tables for groups.")],
    [L(lang, "Ada pilihan tanpa kafein, tanpa susu sapi, atau vegetarian?", "Any caffeine-free, dairy-free or vegetarian options?"), L(lang, "Ada. Gunakan filter di halaman menu. Susu bisa diganti oat milk, dan tiap menu mencantumkan alergennya.", "Yes. Use the filters on the menu page. Milk can be swapped for oat milk, and every item lists its allergens.")],
    [L(lang, "Apakah ADFA Cafe benar-benar ada?", "Is ADFA Cafe a real place?"), L(lang, "Belum. Ini proyek konsep buatan ADFA STONES untuk menunjukkan seperti apa situs kafe yang lengkap: pemesanan, reservasi, member, kasir, layar dapur, dan dashboard. Alamat, harga, dan angka penjualannya adalah contoh, dan tidak ada pembayaran sungguhan.", "Not yet. It is a concept project by ADFA STONES showing what a complete cafe site can do: ordering, bookings, membership, a point of sale, a kitchen display and a dashboard. The address, prices and sales figures are examples, and no real payment is taken.")],
  ];
}

export default async function Home({ params }: { params: Promise<{ lang: string }> }) {
  const { lang: value } = await params;
  const lang: Lang = isLang(value) ? value : "id";
  return (
    <>
      <Film />
      <Today />
      <Signatures />
      <Finder />
      <Space />
      <Invites />
      <Beans />
      <SystemSection />
      <Visit />
      <section id="tanya" className="section faq">
        <div className="wrap faq-grid">
          <header className="section-head">
            <p className="eyebrow">{L(lang, "Sering ditanyakan", "Good to know")}</p>
            <h2 className="h2">{L(lang, "Sebelum Anda datang.", "Before you come by.")}</h2>
          </header>
          <div className="faq-list">
            {faq(lang).map(([question, answer], index) => (
              <details key={question} open={index === 0}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
