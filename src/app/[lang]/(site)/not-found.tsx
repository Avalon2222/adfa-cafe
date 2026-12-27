"use client";

import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useHref, useT } from "@/components/Lang";

export default function NotFound() {
  const t = useT();
  const href = useHref();
  return (
    <section className="wrap wrap-narrow page-top lost">
      <p className="eyebrow">404</p>
      <h1 className="h2">{t("Cangkir di alamat ini kosong.", "The cup at this address is empty.")}</h1>
      <p className="lost-lead">{t("Halamannya mungkin sudah pindah, atau tautannya salah ketik. Menu dan meja masih di tempat yang sama.", "The page may have moved, or the link was mistyped. The menu and the tables are still where they were.")}</p>
      <div className="lost-row">
        <Link className="btn btn-primary" href={href("/menu")}>
          {t("Lihat menu", "See the menu")}
          <Icon name="arrow" />
        </Link>
        <Link className="btn btn-ghost" href={href("/")}>
          {t("Kembali ke beranda", "Back to home")}
        </Link>
      </div>
    </section>
  );
}
