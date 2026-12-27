import type { Text } from "../lib/i18n.ts";

export type ZoneId = "jendela" | "tengah" | "sofa" | "teras" | "rapat";
export type Table = { id: string; zone: ZoneId; seats: number; x: number; y: number; w: number; h: number; round?: boolean };

export const ZONES: Record<ZoneId, { name: Text; note: Text }> = {
  jendela: { name: { id: "Jendela", en: "Window" }, note: { id: "Bangku tinggi menghadap jalan, ada stopkontak", en: "High stools facing the street, with outlets" } },
  tengah: { name: { id: "Ruang tengah", en: "Main room" }, note: { id: "Dekat bar, paling ramai", en: "Next to the bar, the liveliest spot" } },
  sofa: { name: { id: "Sudut sofa", en: "Sofa corner" }, note: { id: "Tempat duduk empuk untuk berlama-lama", en: "Soft seats for a long stay" } },
  teras: { name: { id: "Teras", en: "Terrace" }, note: { id: "Luar ruangan, di bawah pohon ketapang", en: "Outdoors, under the ketapang tree" } },
  rapat: { name: { id: "Ruang rapat", en: "Meeting room" }, note: { id: "Tertutup, layar 55 inci, sampai 8 orang", en: "Private, 55-inch screen, up to 8 people" } },
};

/** Denah dalam satuan 1000 x 620. Total 58 kursi. */
export const TABLES: Table[] = [
  { id: "J1", zone: "jendela", seats: 2, x: 250, y: 40, w: 78, h: 44 },
  { id: "J2", zone: "jendela", seats: 2, x: 346, y: 40, w: 78, h: 44 },
  { id: "J3", zone: "jendela", seats: 2, x: 442, y: 40, w: 78, h: 44 },
  { id: "J4", zone: "jendela", seats: 2, x: 538, y: 40, w: 78, h: 44 },
  { id: "T1", zone: "tengah", seats: 4, x: 262, y: 168, w: 92, h: 92 },
  { id: "T2", zone: "tengah", seats: 4, x: 402, y: 168, w: 92, h: 92 },
  { id: "T3", zone: "tengah", seats: 4, x: 262, y: 316, w: 92, h: 92 },
  { id: "T4", zone: "tengah", seats: 4, x: 402, y: 316, w: 92, h: 92 },
  { id: "T5", zone: "tengah", seats: 2, x: 548, y: 188, w: 64, h: 64, round: true },
  { id: "T6", zone: "tengah", seats: 2, x: 548, y: 330, w: 64, h: 64, round: true },
  { id: "S1", zone: "sofa", seats: 5, x: 44, y: 380, w: 150, h: 84 },
  { id: "S2", zone: "sofa", seats: 5, x: 44, y: 496, w: 150, h: 84 },
  { id: "R1", zone: "teras", seats: 4, x: 736, y: 300, w: 88, h: 88 },
  { id: "R2", zone: "teras", seats: 4, x: 868, y: 300, w: 88, h: 88 },
  { id: "R3", zone: "teras", seats: 2, x: 748, y: 452, w: 64, h: 64, round: true },
  { id: "R4", zone: "teras", seats: 2, x: 880, y: 452, w: 64, h: 64, round: true },
  { id: "M1", zone: "rapat", seats: 8, x: 742, y: 64, w: 200, h: 96 },
];

export function tableById(id: string): Table | undefined {
  return TABLES.find((table) => table.id === id);
}

/** Lama satu reservasi, dalam menit. */
export const SLOT_MINUTES = 90;

/** Jam mulai yang bisa dipesan: tiap 30 menit dari 08.00 sampai 20.30. */
export const SLOTS: string[] = Array.from({ length: 26 }, (_, i) => {
  const minutes = 8 * 60 + i * 30;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
});

export function toMinutes(time: string): number {
  const [hour, minute] = time.split(":").map(Number) as [number, number];
  return hour * 60 + minute;
}
