import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";

// Server langsung (folder live/) untuk pesanan yang tampil bersamaan di semua perangkat.
const live = (process.env.NEXT_PUBLIC_LIVE_URL || "https://cafe-live.adfastones.com").replace(/\/$/, "");
const liveHosts = `${live} ${live.replace(/^http/, "ws")}`;

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${liveHosts}${dev ? " ws:" : ""}`,
  "frame-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  // Halaman /demo menampilkan menu di dalam bingkai HP, jadi situs ini boleh membingkai dirinya sendiri.
  "frame-ancestors 'self'",
  "object-src 'none'",
].join("; ");

// Nama berkas film memuat sidik isi, foto menu jarang berubah: keduanya aman disimpan lama di browser.
const forever = [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }];
const aWeek = [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }];

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
        ],
      },
      { source: "/film/:file*.bin", headers: forever },
      { source: "/film/:file*.webp", headers: aWeek },
      { source: "/menu/:file*", headers: aWeek },
      { source: "/img/:file*", headers: aWeek },
    ];
  },
};

export default config;
