import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { expandLink } from "./lib/session";

/**
 * Bahasa Indonesia ada di alamat polos (/menu), bahasa Inggris di bawah /en (/en/menu).
 * Halaman disimpan di app/[lang], jadi alamat polos ditulis ulang ke /id/... dan alamat
 * /id/... yang diketik langsung dialihkan ke alamat polos supaya tiap halaman punya satu alamat.
 * Tautan dari luar boleh membawa ?lang=en atau ?lang=id.
 *
 * Kode QR memakai tautan pendek supaya polanya renggang dan mudah dipindai: /m/K7M2QX/T3 untuk
 * meja, /b/... untuk pembayaran, dan /s/... untuk membuka layar staf di perangkat lain.
 */
export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const english = pathname === "/en" || pathname.startsWith("/en/");
  const typedId = pathname === "/id" || pathname.startsWith("/id/");
  const bare = english || typedId ? pathname.slice(3) || "/" : pathname;

  const wanted = searchParams.get("lang");
  if (wanted === "en" || wanted === "id") {
    const url = request.nextUrl.clone();
    url.searchParams.delete("lang");
    url.pathname = wanted === "en" ? `/en${bare === "/" ? "" : bare}` : bare;
    return NextResponse.redirect(url, 307);
  }

  const target = expandLink(bare);
  if (target) return NextResponse.redirect(new URL(`${english ? "/en" : ""}${target}`, request.url), { status: 307, headers: { "Cache-Control": "no-store" } });

  if (english) return NextResponse.next();

  const url = request.nextUrl.clone();
  if (typedId) {
    url.pathname = bare;
    return NextResponse.redirect(url, 308);
  }
  url.pathname = `/id${pathname === "/" ? "" : pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ["/((?!api/|_next/|film/|menu/|img/|icon|apple-icon|og\\.jpg|robots\\.txt|favicon\\.ico|.*\\.[a-z0-9]+$).*)"],
};
