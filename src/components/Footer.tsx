import Link from "next/link";
import { Icon } from "./Icon";
import { site } from "@/content/site";
import { L, localize } from "@/lib/i18n";
import type { Lang } from "@/lib/i18n";

export function Footer({ lang }: { lang: Lang }) {
  const to = (path: string) => localize(lang, path);
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="footer-grid">
          <div>
            <p className="footer-brand">ADFA Cafe</p>
            <p className="footer-note">
              {L(
                lang,
                "ADFA Cafe adalah proyek konsep buatan ADFA STONES. Kafenya fiktif: alamat, nomor telepon, harga, dan angka penjualan di situs ini hanya contoh. Pembayarannya simulasi, dan pesanan yang Anda buat hanya dikirim ke sesi demo ini, lalu dihapus otomatis.",
                "ADFA Cafe is a concept project by ADFA STONES. The cafe is fictional: the address, phone number, prices and sales figures here are examples. Payments are simulated, and the orders you place only reach this demo session before being deleted automatically.",
              )}
            </p>
          </div>
          <div>
            <h3>{L(lang, "Kunjungi", "Visit")}</h3>
            <ul>
              <li>{site.address.street}</li>
              <li>
                {site.address.area}, {site.address.city}
              </li>
              <li>{L(lang, "Senin–Jumat 07.00–22.00", "Mon–Fri 07:00–22:00")}</li>
              <li>{L(lang, "Sabtu–Minggu 08.00–23.00", "Sat–Sun 08:00–23:00")}</li>
            </ul>
          </div>
          <div>
            <h3>{L(lang, "Jelajahi", "Explore")}</h3>
            <ul>
              <li>
                <Link href={to("/menu")}>Menu</Link>
              </li>
              <li>
                <Link href={to("/reservasi")}>{L(lang, "Reservasi", "Reservations")}</Link>
              </li>
              <li>
                <Link href={to("/member")}>{L(lang, "Kartu member", "Member card")}</Link>
              </li>
              <li>
                <Link href={to("/pesanan")}>{L(lang, "Lacak pesanan", "Track an order")}</Link>
              </li>
            </ul>
          </div>
          <div data-staff-only>
            <h3>{L(lang, "Di balik meja", "Behind the counter")}</h3>
            <ul>
              <li>
                <Link href={to("/demo")}>{L(lang, "Panggung demo", "Demo stage")}</Link>
              </li>
              <li>
                <Link href={to("/kasir")}>{L(lang, "Kasir", "Point of sale")}</Link>
              </li>
              <li>
                <Link href={to("/dapur")}>{L(lang, "Layar dapur", "Kitchen display")}</Link>
              </li>
              <li>
                <Link href={to("/dashboard")}>Dashboard</Link>
              </li>
              <li>
                <a href={`${site.maker.url}/?lang=${lang}`} target="_blank" rel="noreferrer">
                  {L(lang, "Dibuat oleh ADFA STONES", "Made by ADFA STONES")}
                </a>
              </li>
            </ul>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© 2026 ADFA STONES. {L(lang, "Proyek konsep, bukan kafe sungguhan.", "A concept project, not a real cafe.")}</span>
          <span>{L(lang, "Rekaman: Coverr dan Pexels. Foto: Unsplash.", "Footage: Coverr and Pexels. Photos: Unsplash.")}</span>
          <a className="footer-top" href="#top">
            <Icon name="down" width={15} height={15} /> {L(lang, "Kembali ke atas", "Back to top")}
          </a>
        </div>
      </div>
    </footer>
  );
}
