import type { Text } from "../lib/i18n.ts";

/**
 * ADFA Cafe adalah proyek konsep ADFA STONES: kafenya fiktif, jadi alamat, nomor telepon,
 * dan angka penjualan di situs ini hanya contoh. `official` menjaga penanda itu tetap tampil.
 */
export const site = {
  name: "ADFA Cafe",
  official: false,
  url: process.env.NEXT_PUBLIC_SITE_URL || "https://cafe.adfastones.com",
  tagline: { id: "Diseduh pelan, disajikan cepat.", en: "Brewed slowly, served quickly." } satisfies Text,
  description: {
    id: "Kedai kopi di Kebayoran Baru dengan espresso dari biji Nusantara, dapur yang memasak setelah dipesan, dan pesanan yang bisa dilacak dari meja Anda.",
    en: "A coffee shop in Kebayoran Baru with espresso from Indonesian beans, a kitchen that cooks to order, and orders you can track from your table.",
  } satisfies Text,
  address: { street: "Jl. Arunika No. 12", area: "Kebayoran Baru", city: "Jakarta Selatan", postal: "12160" },
  /** Indonesia tidak punya rentang nomor khusus contoh, jadi nomor demo memakai angka nol. */
  phone: "0812-0000-0000",
  /** Tautan WhatsApp sengaja tanpa nomor: pengunjung memilih sendiri penerimanya. */
  whatsapp: "https://wa.me/?text=",
  email: "adfastones@gmail.com",
  transit: {
    id: ["8 menit jalan kaki dari MRT Blok M BCA", "Parkir motor di halaman, mobil di gedung sebelah", "Titik antar jemput ojek di depan pintu"],
    en: ["8 minutes on foot from MRT Blok M BCA", "Motorbike parking out front, cars in the building next door", "Ride-hailing pick-up point at the door"],
  },
  seats: 58,
  wifi: { id: "Wi-Fi 100 Mbps dan stopkontak di hampir tiap meja", en: "100 Mbps Wi-Fi and a power outlet at nearly every table" } satisfies Text,
  maker: { name: "ADFA STONES", url: "https://adfastones.com" },
} as const;

export const CASHIER = "Rani";
