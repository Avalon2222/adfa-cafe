# ADFA Cafe · Situs kafe yang juga kasir, layar dapur, dan dashboard

> **Diseduh pelan, disajikan cepat.**

ADFA Cafe adalah demo situs untuk kedai kopi. Halaman depannya bercerita lewat film yang bergerak saat digulir, dari biji sampai latte art. Setelah itu situsnya bekerja: tamu memilih menu, mengatur ukuran dan susu, membayar, lalu melacak pesanannya dari meja. Pesanan yang sama langsung muncul di kasir, di layar dapur, dan di dashboard pemilik.

**Demo:** https://cafe.adfastones.com

Kafenya fiktif. Alamat, nomor telepon, dan angka penjualannya hanya contoh. Yang sungguhan adalah alurnya, dan semuanya bisa dicoba.

![Halaman depan ADFA Cafe](docs/screenshots/01_beranda.jpg)

## 🇬🇧 In English

ADFA Cafe is a concept website for a coffee shop. The home page opens with a scroll-driven film made from real footage, from beans to latte art. Below it the site does actual work: guests pick from 35 items, set size, milk and sweetness, pay with a simulated QRIS code, and track the order from their table. The same order shows up at once in the point of sale, on the kitchen display and in the owner dashboard, because all four screens read one shared state. There is also table booking on a floor plan, a nine-stamp loyalty card, and Bara, an assistant that recommends drinks, puts orders in the cart and pre-fills the booking form. Bara answers from the cafe's own data first and only asks a language model when it has no answer; the model can only propose actions, which the site validates. The cafe is fictional and nothing leaves the browser except those assistant questions. Indonesian by default, English at `/en`.

## Yang bisa dicoba

| Sebagai tamu | Sebagai staf |
| --- | --- |
| **Film scroll** enam adegan dari rekaman asli: biji, giling, padatkan, seduh, tuang susu | **Kasir** (`/kasir`): pilih menu dan opsinya, meja, diskon, bayar tunai dengan kembalian, QRIS, atau debit |
| **Menu** 35 item dengan pencarian, filter, dan tampilan produk layar penuh | Struk yang bisa dicetak, daftar pesanan hari ini, dan ringkasan shift |
| Ukuran, susu, tingkat manis, es, dan catatan per item, harga ikut berubah | **Layar dapur** (`/dapur`): tiga kolom, penghitung waktu, filter stasiun bar, dapur, dan pastry |
| **Keranjang**: makan di tempat, ambil sendiri, atau bawa pulang, pesanan bisa diubah lagi, plus kode promo | Tiket berubah warna setelah 3 dan 6 menit, dengan bunyi saat pesanan masuk |
| Bayar dengan **QRIS simulasi** atau di kasir, hitung patungan, lalu **lacak pesanan** sampai siap | **Dashboard** (`/dashboard`): omzet, transaksi, dan rata-rata hari ini, kemarin, 7 hari, atau 30 hari |
| **Reservasi** dengan denah 17 meja, meja yang sudah dipesan langsung terlihat | Grafik per jam dan per hari, menu terlaris, kanal, cara bayar, kategori |
| **Kartu member** 9 stempel, hadiah minuman gratis, foto profil, dan QR | Stok bahan dengan perkiraan jam habis, catatan untuk pemilik, unduh CSV |
| **Bara**, asisten yang merekomendasikan, memasukkan pesanan, dan mengisi formulir reservasi | Tandai menu habis, dan cetak kode QR 17 meja dalam satu lembar A4 |

Buka kasir atau layar dapur di tab kedua, lalu pesan dari tab pertama. Pesanan pindah antar-tab tanpa dimuat ulang.

<img src="docs/screenshots/09_hp_film.jpg" width="300" alt="ADFA Cafe di ponsel: film scroll dan menu">

## Cara kerjanya

```
tamu (situs)            kasir              Bara
     │                    │                  │
     └──────────┬─────────┴──────────────────┘
                ▼
        src/lib/store.ts
   satu keadaan, fungsi murni:
   keranjang, pesanan, reservasi,
   member, stok, menu habis
                │
     ┌──────────┼───────────┬──────────────┐
     ▼          ▼           ▼              ▼
  lacak      layar       kasir         dashboard
 pesanan     dapur     (pesanan,     (src/lib/stats.ts)
                         shift)
```

Yang dipegang selama membangunnya:

- **Satu data, banyak layar.** Situs, kasir, layar dapur, dan dashboard membaca keadaan yang sama. Tidak ada salinan angka yang bisa berbeda.
- **Angka tidak dikarang.** Harga sudah termasuk pajak 10%, dan total, promo, kembalian, serta stempel selalu dihitung oleh `src/lib/pricing.ts`. Asisten tidak pernah menghitung sendiri.
- **Dapur tetap jalan tanpa orang.** Di demo, pesanan maju sendiri dari baru ke siap dalam hitungan detik. Begitu staf menekan tombol di layar dapur, pesanan itu mengikuti staf.
- **Riwayat yang masuk akal.** Dashboard perlu data berminggu-minggu, jadi `src/lib/seed.ts` membangun riwayat contoh yang sama tiap kali dibuka: ramai di pagi hari, jam makan siang, dan sore, dan lebih padat di akhir pekan.
- **Tidak ada yang disimpan di server.** Keranjang, pesanan, reservasi, dan kartu member tinggal di browser (`localStorage`).

### Bara

```
pesan tamu
   │
   ├─ mesin lokal (src/lib/chat/engine.ts)
   │     membaca nama menu, jumlah, jam, dan jumlah orang,
   │     lalu menjawab dari data kafe, tanpa jeda
   │
   └─ kalau tidak ada jawabannya: /api/chat (Groq, opsional)
         model menjawab dari lembar fakta kafe
         dan hanya MENGUSULKAN aksi (JSON schema ketat)
   │
   ▼
aksi diperiksa: id menu harus ada, jumlah 1 sampai 9,
menu habis ditolak, tujuan harus halaman yang dikenal
```

Tanpa kunci API, Bara tetap menjawab hampir semua pertanyaan, dan sisanya diarahkan ke barista. Endpoint-nya memeriksa `Origin` dan membatasi 30 pesan per 10 menit.

## Struktur

```
src/
  content/            menu 35 item, denah meja, data kafe
  lib/store.ts        keranjang, pesanan, dapur, reservasi, member
  lib/pricing.ts      harga, opsi, promo, hadiah member
  lib/seed.ts         riwayat penjualan dan reservasi contoh
  lib/stats.ts        ringkasan, grafik, stok, CSV
  lib/time.ts         jam Jakarta dan jam buka
  lib/qr.ts           pembuat kode QR
  lib/chat/           Bara: pembaca kalimat, mesin jawaban, lembar fakta, panggilan model
  film/               mesin film scroll (kanvas) dan daftar frame
  components/         halaman depan, menu, keranjang, reservasi, member, chat
  components/staff/   kasir, layar dapur, dashboard
  app/[lang]/(site)   halaman tamu
  app/[lang]/(staff)  halaman staf
  app/api/chat        endpoint Bara
public/film/          288 frame, versi laptop dan ponsel
tools/film.py         memotong rekaman menjadi frame
tests/                36 tes (node:test)
```

## Menjalankan

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # 36 tes
npm run typecheck
```

Mode AI untuk Bara bersifat opsional. Salin `.env.example` menjadi `.env.local` lalu isi `GROQ_API_KEY`. Tanpa kunci, situs tetap berjalan penuh.

## Versi nyata

Demo ini sengaja berjalan di browser. Untuk kafe sungguhan, bagian yang diganti:

- **Data:** pesanan, stok, dan reservasi di database, dengan pembaruan langsung ke layar dapur dan kasir.
- **Pembayaran:** QRIS dan kartu lewat payment gateway, konfirmasi lewat webhook.
- **Akun staf:** kasir, dapur, dan dashboard di balik login dengan peran masing-masing.
- **Perangkat:** printer struk, laci kas, dan tablet dapur.

QRIS di demo ini hanya contoh. Tidak ada uang yang berpindah.

## Aset

Semua foto dan rekaman adalah jepretan sungguhan dari Unsplash, Coverr, dan Pexels. Daftar lengkapnya ada di [KREDIT.md](KREDIT.md). Font: Fraunces, Geist, dan Geist Mono (SIL Open Font License 1.1).

## Lisensi

Hak cipta dilindungi, bukan open source. Lihat [LICENSE](LICENSE). Proyek konsep oleh [ADFA STONES](https://adfastones.com/?ref=adfa-cafe).
