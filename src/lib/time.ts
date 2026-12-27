import type { Lang } from "./i18n.ts";

/** Kafe ini berjalan dengan waktu Jakarta (WIB, UTC+7), di mana pun pengunjung membuka situsnya. */
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

export type Wib = { year: number; month: number; day: number; hour: number; minute: number; second: number; weekday: number; key: string; minutes: number };

/** Membaca jam dinding Jakarta dari sebuah timestamp. weekday: 0 = Minggu. */
export function wib(at: number): Wib {
  const shifted = new Date(at + WIB_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  return {
    year,
    month,
    day,
    hour,
    minute,
    second: shifted.getUTCSeconds(),
    weekday: shifted.getUTCDay(),
    key: `${year}-${pad(month)}-${pad(day)}`,
    minutes: hour * 60 + minute,
  };
}

/** Timestamp untuk tanggal "2026-12-27" pada jam dan menit WIB tertentu. */
export function atWib(key: string, hour = 0, minute = 0, second = 0): number {
  const [year, month, day] = key.split("-").map(Number) as [number, number, number];
  return Date.UTC(year, month - 1, day, hour, minute, second) - WIB_OFFSET_MS;
}

/** Tanggal lain relatif terhadap sebuah tanggal: addDays("2026-12-27", -1) = "2026-12-26". */
export function addDays(key: string, days: number): string {
  return wib(atWib(key, 12) + days * 86_400_000).key;
}

export function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** "07.05" gaya Indonesia, "07:05" untuk bahasa Inggris. */
export function clock(at: number, lang: Lang = "id"): string {
  const now = wib(at);
  return `${pad(now.hour)}${lang === "en" ? ":" : "."}${pad(now.minute)}`;
}

export function hm(minutes: number, lang: Lang = "id"): string {
  return `${pad(Math.floor(minutes / 60))}${lang === "en" ? ":" : "."}${pad(minutes % 60)}`;
}

const DAYS = {
  id: ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"],
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
};
const MONTHS = {
  id: ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};

export function dayName(weekday: number, lang: Lang, short = false): string {
  const name = DAYS[lang][weekday]!;
  return short ? name.slice(0, 3) : name;
}

export function monthName(month: number, lang: Lang, short = false): string {
  const name = MONTHS[lang][month - 1]!;
  return short ? name.slice(0, 3) : name;
}

/** "Minggu, 27 Desember" atau "Sunday, 27 December". */
export function longDate(key: string, lang: Lang, withDay = true): string {
  const date = wib(atWib(key, 12));
  const text = `${date.day} ${monthName(date.month, lang)}`;
  return withDay ? `${dayName(date.weekday, lang)}, ${text}` : text;
}

export function shortDate(key: string, lang: Lang): string {
  const date = wib(atWib(key, 12));
  return `${date.day} ${monthName(date.month, lang, true)}`;
}

/** Jam buka: Senin sampai Jumat 07.00 sampai 22.00, Sabtu dan Minggu 08.00 sampai 23.00. */
export function hoursFor(weekday: number): { open: number; close: number } {
  return weekday === 0 || weekday === 6 ? { open: 8 * 60, close: 23 * 60 } : { open: 7 * 60, close: 22 * 60 };
}

export type OpenState = { open: boolean; closesAt: number; opensAt: number; opensToday: boolean; closingSoon: boolean };

/** Buka atau tutup pada saat ini, dan kapan berubah. Pesanan terakhir 30 menit sebelum tutup. */
export function openState(at: number): OpenState {
  const now = wib(at);
  const today = hoursFor(now.weekday);
  if (now.minutes >= today.open && now.minutes < today.close) {
    return { open: true, closesAt: today.close, opensAt: today.open, opensToday: true, closingSoon: today.close - now.minutes <= 45 };
  }
  if (now.minutes < today.open) return { open: false, closesAt: today.close, opensAt: today.open, opensToday: true, closingSoon: false };
  const tomorrow = hoursFor((now.weekday + 1) % 7);
  return { open: false, closesAt: tomorrow.close, opensAt: tomorrow.open, opensToday: false, closingSoon: false };
}

/**
 * Jam ambil sendiri: mulai 15 menit dari sekarang, tiap 10 menit, di dalam jam buka. Kalau hari ini
 * sudah terlambat, yang ditawarkan jam pertama besok supaya pesanan tetap bisa dibuat.
 */
export function pickupSlots(at: number, count = 8): { next: boolean; times: string[] } {
  const now = wib(at);
  const list = (hours: { open: number; close: number }, from: number) => {
    const times: string[] = [];
    for (let minutes = Math.max(hours.open + 15, from); minutes <= hours.close - 15 && times.length < count; minutes += 10) times.push(hm(minutes, "en"));
    return times;
  };
  const today = list(hoursFor(now.weekday), Math.ceil((now.minutes + 15) / 5) * 5);
  if (today.length) return { next: false, times: today };
  return { next: true, times: list(hoursFor((now.weekday + 1) % 7), 0) };
}

/** "3 mnt", "1 j 05 mnt": lama sejak sebuah waktu, untuk tiket dapur. */
export function elapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${pad(minutes)}:${pad(seconds % 60)}`;
}
