# ADFA Cafe · Situs kafe yang juga kasir, layar dapur, dan dashboard

> **Diseduh pelan, disajikan cepat.**

ADFA Cafe adalah demo situs untuk kedai kopi. Halaman depannya bercerita lewat film yang bergerak saat digulir, dari biji sampai latte art. Setelah itu situsnya bekerja: tamu memindai QR di meja, memilih menu, membayar lewat QR, lalu melacak pesanannya. Begitu lunas, pesanan yang sama berbunyi di kasir, muncul di layar dapur, dan menambah omzet di dashboard pemilik, di perangkat mana pun layar itu dibuka.

**Demo:** https://cafe.adfastones.com

**Panggung demo:** https://cafe.adfastones.com/demo (HP tamu, kasir, dapur, dan dashboard di satu layar)

Kafenya fiktif. Alamat, nomor telepon, dan angka penjualannya hanya contoh. Yang sungguhan adalah alurnya, dan semuanya bisa dicoba.

![Halaman depan ADFA Cafe](docs/screenshots/01_beranda.jpg)

## 🇬🇧 In English

ADFA Cafe is a concept website for a coffee shop. The home page opens with a scroll-driven film made from real footage, from beans to latte art. Below it the site does actual work: guests scan the QR code on their table, pick from 35 items, pay by scanning a simulated payment QR, and track the order. The moment it's paid, the till chimes, a ticket lands in the kitchen and the owner's revenue moves, across separate devices, in real time. Bills can be split between phones, guests can call a waiter from the table, sold-out items switch off on every phone at once, and ratings land on the dashboard. `/demo` puts the guest's phone and all three staff screens on one page and can play a whole order by itself. Each visitor gets a private demo session with its own code, kept in a small Cloudflare Durable Object and wiped automatically. Payment is simulated: no money moves and no card or PIN is ever asked for. There is also table booking on a floor plan, a loyalty card, and Bara, an assistant that recommends drinks and fills the cart. Indonesian by default, English at `/en`.

## Alur pesan dan bayar dari meja

1. **Scan QR meja.** Menu terbuka di HP dengan nomor meja yang sudah terisi, dan kasir tahu mejanya terisi.
2. **Pesan.** Pilih menu, ukuran, susu, dan catatan. Tidak perlu memasang aplikasi atau membuat akun.
3. **Bayar pakai QR.** Kodenya berlaku sepuluh menit dan bisa dibayar patungan sampai delapan orang dari HP masing-masing.
4. **Langsung terkonfirmasi.** Kasir berbunyi dan menyebut nominalnya, tiket masuk ke dapur, dan omzet di dashboard bertambah.
5. **Dilacak sampai selesai.** Tiap tombol yang ditekan dapur mengubah layar di HP tamu, lalu tamu memberi bintang.

![Panggung demo: HP tamu, kasir, dapur, dan dashboard di satu layar](docs/screenshots/12_panggung.jpg)

Cara tercepat mencobanya: buka [/demo](https://cafe.adfastones.com/demo) di laptop, tekan **Jalankan otomatis**, atau pilih **Pakai HP asli** dan pindai kodenya.

## Yang bisa dicoba

| Sebagai tamu | Sebagai staf |
| --- | --- |
| **Film scroll** enam adegan dari rekaman asli: biji, giling, padatkan, seduh, tuang susu | **Panggung demo** (`/demo`): semua layar berdampingan, dengan alur otomatis dari scan sampai bintang |
| **Menu** 35 item dengan pencarian, filter, dan tampilan produk layar penuh | **Kasir** (`/kasir`): jual, bayar QR, tunai dengan kembalian, atau debit, diskon, struk, pengembalian uang, dan ringkasan shift |
| Ukuran, susu, tingkat manis, es, dan catatan per item, harga ikut berubah | **Denah langsung**: meja mana yang melihat menu, menunggu bayar, dimasakkan, makan, atau memanggil |
| **Bayar pakai QR** simulasi, sendiri atau patungan, atau bayar di kasir | **Layar dapur** (`/dapur`): tiga kolom, centang per item, jumlah yang harus dibuat, filter bar, dapur, dan pastry |
| **Lacak pesanan** dengan perkiraan waktu, bunyi saat siap, dan struk digital | **Dashboard** (`/dashboard`): omzet, kabar langsung, biaya QRIS, penilaian tamu, menu terlaris, stok, dan unduh CSV |
| **Panggil pelayan**, minta air putih, alat makan, atau bon dari meja | **Layar pelanggan** (`/layar`): isi tiket dan QR bayar di depan kasir, papan antrean saat sepi |
| **Reservasi** dengan denah 17 meja, meja yang sudah dipesan langsung terlihat | **Menu habis** ditandai sekali, tombol pesannya mati di semua HP saat itu juga |
| **Kartu member** 9 stempel, hadiah minuman gratis, foto profil, dan QR | Kabar dengan bunyi dan suara, lonceng riwayat, dan kode QR 17 meja siap cetak di A4 |
| **Bara**, asisten yang merekomendasikan, memasukkan pesanan, dan mengisi formulir reservasi | Sambungkan tablet atau HP kedua dengan memindai kode di pojok layar |

<img src="docs/screenshots/09_hp_film.jpg" width="200" alt="Film scroll di ponsel"> <img src="docs/screenshots/13_hp_bayar.jpg" width="200" alt="QR bayar di HP tamu"> <img src="docs/screenshots/14_hp_lunas.jpg" width="200" alt="Pembayaran berhasil di dompet demo"> <img src="docs/screenshots/15_hp_lacak.jpg" width="200" alt="Lacak pesanan dari meja">

![Kasir: denah meja langsung](docs/screenshots/17_denah.jpg)

## Cara kerjanya

```
 HP tamu        kasir        dapur      dashboard    layar pelanggan
    │             │            │            │              │
    └─────────────┴─────┬──────┴────────────┴──────────────┘
                        │ WebSocket
                        ▼
             live/  (Cloudflare Worker)
        satu Durable Object untuk tiap sesi demo
                        │
                        ▼
               src/lib/room.ts
     satu aturan untuk pesanan, pembayaran, dan panggilan,
     dipakai server dan peramban
```

Yang dipegang selama membangunnya:

- **Satu data, banyak perangkat.** Tiap layar mengirim aksi, server menjalankannya, lalu mengirim perubahannya ke semua layar di sesi yang sama. Tidak ada salinan angka yang bisa berbeda.
- **Sesi sendiri-sendiri.** Tiap pengunjung mendapat kode enam huruf, jadi beberapa demo bisa berjalan bersamaan tanpa saling mengganggu. Tombol **Mulai ulang** mengembalikan sesi ke awal di semua perangkat, dan sesi yang ditinggalkan dihapus otomatis.
- **Tidak ada pesanan dobel.** Tiap aksi membawa tanda pengenal. Kiriman ulang karena sinyal putus hanya berlaku sekali, dan QR yang sudah lunas tidak bisa dibayar lagi.
- **Yang dilihat sesuai peran.** HP tamu hanya menerima pesanannya sendiri. Nama dan pesanan meja lain tidak ikut dikirim.
- **Tetap jalan tanpa server.** Kalau server langsungnya tidak terjangkau, aturan yang sama dijalankan di peramban dan dibagi antar-tab.
- **Angka tidak dikarang.** Harga sudah termasuk pajak 10%, dan total, promo, kembalian, serta stempel selalu dihitung ulang di server oleh `src/lib/pricing.ts`.
- **Riwayat yang masuk akal.** Dashboard perlu data berminggu-minggu, jadi `src/lib/seed.ts` membangun riwayat contoh yang sama tiap kali dibuka: ramai di pagi hari, jam makan siang, dan sore, dan lebih padat di akhir pekan.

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
  lib/room.ts         aturan sesi: pesanan, pembayaran, patungan, panggilan, dapur
  lib/useStore.ts     sambungan langsung, kirim ulang, dan mode satu perangkat
  lib/session.ts      kode sesi dan tautan pendek di dalam QR
  lib/store.ts        bagian pribadi: keranjang, reservasi, member
  lib/pricing.ts      harga, opsi, promo, hadiah member
  lib/stats.ts        ringkasan, grafik, stok, biaya QRIS, penilaian, CSV
  lib/qr.ts           pembuat kode QR
  lib/chat/           Bara: pembaca kalimat, mesin jawaban, lembar fakta, panggilan model
  film/               mesin film scroll (kanvas) dan daftar frame
  components/         halaman depan, menu, keranjang, QR bayar, lacak pesanan, reservasi, member
  components/staff/   panggung demo, kasir, layar dapur, dashboard, layar pelanggan
  app/[lang]/(site)   halaman tamu
  app/[lang]/(staff)  halaman staf
  app/[lang]/(bare)   halaman bayar, panggung demo, dan layar pelanggan
  app/api/chat        endpoint Bara
live/                 server langsung: Cloudflare Worker dan Durable Object
public/film/          288 frame, versi laptop dan ponsel
tools/film.py         memotong rekaman menjadi frame
tests/                58 tes (node:test)
```

## Menjalankan

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # 58 tes
npm run typecheck
```

Server langsungnya terpisah. Untuk menjalankannya di komputer sendiri:

```bash
npm install --prefix live
npm run dev --prefix live                                  # http://127.0.0.1:8787
NEXT_PUBLIC_LIVE_URL=http://127.0.0.1:8787 npm run dev      # situs memakai server lokal
```

Memasang perubahan di `live/` atau `src/lib/room.ts` ke server: `npm run deploy --prefix live`.

Mode AI untuk Bara bersifat opsional. Salin `.env.example` menjadi `.env.local` lalu isi `GROQ_API_KEY`. Tanpa kunci, situs tetap berjalan penuh.

## Versi nyata

Alurnya sudah berjalan seperti di kafe. Untuk dipakai sungguhan, bagian yang diganti:

- **Pembayaran:** QRIS lewat payment gateway. Yang sekarang ditekan di dompet demo nanti datang dari webhook, sisanya tetap.
- **Data:** pesanan, stok, dan reservasi disimpan permanen di database.
- **Akun staf:** kasir, dapur, dan dashboard di balik login dengan peran masing-masing.
- **Perangkat:** printer struk, laci kas, dan tablet dapur.

QR bayar di demo ini membuka halaman simulasi. Bukan QRIS sungguhan, tidak ada uang yang berpindah, dan tidak ada PIN atau nomor kartu yang diminta.

## Aset

Semua foto dan rekaman adalah jepretan sungguhan dari Unsplash, Coverr, dan Pexels. Daftar lengkapnya ada di [KREDIT.md](KREDIT.md). Font: Fraunces, Geist, dan Geist Mono (SIL Open Font License 1.1).

## Lisensi

Hak cipta dilindungi, bukan open source. Lihat [LICENSE](LICENSE). Proyek konsep oleh [ADFA STONES](https://adfastones.com/?ref=adfa-cafe).
