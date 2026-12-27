import { notFound } from "next/navigation";

/** Alamat yang tidak cocok dengan halaman mana pun mendarat di sini, supaya 404 tampil di dalam tata letak situs. */
export default function Missing() {
  notFound();
}
