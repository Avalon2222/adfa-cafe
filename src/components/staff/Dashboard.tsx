"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Icon } from "../Icon";
import { useLang, useT } from "../Lang";
import { Qr } from "../Qr";
import { SoldOutModal } from "./Calls";
import { FeedList } from "./Feed";
import { Hero } from "./Hero";
import { Modal } from "./Modal";
import { TABLES } from "@/content/floor";
import { CATEGORIES, INGREDIENTS, MENU, itemById } from "@/content/menu";
import { ringkas, rupiah } from "@/lib/i18n";
import type { Lang } from "@/lib/i18n";
import { seedReservations } from "@/lib/seed";
import { lastDays, MDR, qrisReport, ratingReport, salesOn, slowItems, stockToday, summarize, toCsv, topItems } from "@/lib/stats";
import type { Sale } from "@/lib/stats";
import { tableLink } from "@/lib/session";
import { addDays, atWib, dayName, hm, hoursFor, pad, shortDate, wib } from "@/lib/time";
import { toast } from "@/lib/ui";
import { useOrigin } from "@/lib/useOrigin";
import { send, useClock, useLive, useScreen, useStore } from "@/lib/useStore";

type Range = "today" | "yesterday" | "7" | "30";
type Tip = { x: number; y: number; title: string; rows: { key?: string; name: string; value: string }[] } | null;

const TIP_WIDTH = 176;

/** Warna seri mengikuti nama, bukan urutan besar-kecilnya, dan sudah diuji aman untuk buta warna. */
const SERIES = ["#b4532a", "#1f78b4", "#d9a021", "#2f9460"];
const INSIDE = ["#ffffff", "#ffffff", "#1b1613", "#ffffff"];

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => setWidth(Math.round(entries[0]!.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** Sumbu yang bulat: langkah 1, 2, 2,5, atau 5 kali pangkat sepuluh, paling banyak enam garis. */
function niceAxis(value: number): { max: number; ticks: number[] } {
  const rough = Math.max(value, 1) / 5;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((unit) => unit * power).find((unit) => unit >= rough)!;
  const count = Math.max(1, Math.ceil(value / step));
  return { max: count * step, ticks: Array.from({ length: count + 1 }, (_, index) => index * step) };
}

const UNIT_EN: Record<string, string> = { buah: "pcs", butir: "pcs", lembar: "slices", porsi: "portions", iris: "slices", scoop: "scoops" };

function Tooltip({ tip }: { tip: Tip }) {
  if (!tip) return null;
  return (
    <div className="viz-tip" style={{ left: tip.x, top: tip.y, width: TIP_WIDTH }} role="status">
      <p>{tip.title}</p>
      {tip.rows.map((row) => (
        <div key={row.name}>
          <b className="num">{row.value}</b>
          <span>
            {row.key && <i style={{ background: row.key }} />}
            {row.name}
          </span>
        </div>
      ))}
    </div>
  );
}

type Point = { label: string; long: string; value: number | null; orders: number; typical?: number };

/** Omzet per jam atau per hari: kolom untuk nilainya, garis untuk pembandingnya, satu sumbu. */
function TimeChart({ points, lang, barName, lineName, average }: { points: Point[]; lang: Lang; barName: string; lineName?: string; average?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState(-1);
  const height = 250;
  const margin = { top: 14, right: 12, bottom: 28, left: 46 };
  const plotW = Math.max(10, width - margin.left - margin.right);
  const plotH = height - margin.top - margin.bottom;
  const { max, ticks } = niceAxis(Math.max(1, ...points.map((point) => Math.max(point.value || 0, point.typical || 0)), average || 0));
  const band = plotW / Math.max(1, points.length);
  const bar = Math.min(24, Math.max(3, band * 0.62));
  const y = (value: number) => margin.top + plotH - (value / max) * plotH;
  const x = (index: number) => margin.left + band * (index + 0.5);
  const every = Math.ceil(points.length / Math.max(2, Math.floor(plotW / 46)));
  const line = lineName ? points.map((point, index) => `${index ? "L" : "M"}${x(index).toFixed(1)} ${y(point.typical || 0).toFixed(1)}`).join(" ") : "";
  const active = hover >= 0 ? points[hover] : undefined;
  // Kotak keterangan berdiri di samping kolom yang ditunjuk, bukan di atasnya, supaya batangnya tetap terlihat.
  const right = hover >= 0 && x(hover) < margin.left + plotW / 2;
  const tip: Tip = active
    ? {
        x: right ? Math.min(x(hover) + band / 2 + 8, width - TIP_WIDTH) : Math.max(0, x(hover) - band / 2 - 8 - TIP_WIDTH),
        y: margin.top,
        title: active.long,
        rows: [
          { key: SERIES[0], name: barName, value: active.value === null ? "–" : rupiah(active.value) },
          ...(lineName ? [{ key: SERIES[1], name: lineName, value: rupiah(active.typical || 0) }] : []),
          { name: lang === "en" ? "Sales" : "Transaksi", value: active.value === null ? "–" : String(active.orders) },
        ],
      }
    : null;

  return (
    <div className="viz" ref={ref}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={`${barName}${lineName ? `, ${lineName}` : ""}`}>
          {ticks.map((tick) => (
            <g key={tick}>
              <line className="viz-grid" x1={margin.left} x2={width - margin.right} y1={y(tick)} y2={y(tick)} />
              <text className="viz-tick" x={margin.left - 8} y={y(tick) + 4} textAnchor="end">
                {tick === 0 ? "0" : ringkas(tick, lang)}
              </text>
            </g>
          ))}
          {hover >= 0 && <rect className="viz-band" x={margin.left + band * hover} y={margin.top} width={band} height={plotH} />}
          {points.map((point, index) => {
            if (point.value === null || point.value <= 0) return null;
            const top = y(point.value);
            const h = margin.top + plotH - top;
            const r = Math.min(4, bar / 2, h);
            const left = x(index) - bar / 2;
            return <path key={point.label + index} d={`M${left} ${top + h}V${top + r}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}V${top + h}z`} fill={SERIES[0]} opacity={hover >= 0 && hover !== index ? 0.55 : 1} />;
          })}
          {average ? <line className="viz-ref" x1={margin.left} x2={width - margin.right} y1={y(average)} y2={y(average)} /> : null}
          {lineName && (
            <g>
              <path d={line} fill="none" stroke={SERIES[1]} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              {points.map((point, index) => (band > 22 || index === hover ? <circle key={index} cx={x(index)} cy={y(point.typical || 0)} r={index === hover ? 5 : 4} fill={SERIES[1]} stroke="#fffdf9" strokeWidth="2" /> : null))}
            </g>
          )}
          <line className="viz-axis" x1={margin.left} x2={width - margin.right} y1={margin.top + plotH} y2={margin.top + plotH} />
          {points.map((point, index) =>
            index % every === 0 ? (
              <text key={index} className="viz-tick" x={x(index)} y={height - 8} textAnchor="middle">
                {point.label}
              </text>
            ) : null,
          )}
          {points.map((point, index) => (
            <rect
              key={index}
              className="viz-hit"
              x={margin.left + band * index}
              y={margin.top}
              width={band}
              height={plotH + 20}
              tabIndex={0}
              aria-label={`${point.long}: ${point.value === null ? "–" : rupiah(point.value)}`}
              onPointerEnter={() => setHover(index)}
              onPointerMove={() => setHover(index)}
              onPointerLeave={() => setHover(-1)}
              onFocus={() => setHover(index)}
              onBlur={() => setHover(-1)}
            />
          ))}
        </svg>
      )}
      <Tooltip tip={tip} />
    </div>
  );
}

/** Satu batang utuh yang dibagi menurut porsinya. */
function Split({ title, parts, format }: { title: string; parts: { name: string; value: number }[]; format: (value: number) => string }) {
  const [hover, setHover] = useState(-1);
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  return (
    <div className="split">
      <p className="split-title">{title}</p>
      <div className="split-bar" role="img" aria-label={`${title}: ${parts.map((part) => `${part.name} ${total ? Math.round((part.value / total) * 100) : 0}%`).join(", ")}`}>
        {parts.map((part, index) => {
          const share = total ? part.value / total : 0;
          if (share <= 0) return null;
          return (
            <span key={part.name} style={{ flexGrow: share, background: SERIES[index], color: INSIDE[index] }} data-dim={hover >= 0 && hover !== index} tabIndex={0} onPointerEnter={() => setHover(index)} onPointerLeave={() => setHover(-1)} onFocus={() => setHover(index)} onBlur={() => setHover(-1)}>
              {share >= 0.12 ? `${Math.round(share * 100)}%` : ""}
            </span>
          );
        })}
      </div>
      <ul className="split-legend">
        {parts.map((part, index) => (
          <li key={part.name} data-on={hover === index}>
            <i style={{ background: SERIES[index] }} />
            {part.name}
            <b className="num">{hover === index || (total && part.value / total < 0.12) ? `${format(part.value)}${total ? ` · ${Math.round((part.value / total) * 100)}%` : ""}` : format(part.value)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Delta({ now, before, label }: { now: number; before: number; label: string }) {
  const lang = useLang();
  if (!before) return <p className="kpi-delta">{label}: –</p>;
  const change = (now - before) / before;
  const up = change >= 0;
  return (
    <p className="kpi-delta" data-up={up}>
      <span>
        {up ? "▲" : "▼"} {Math.abs(change * 100).toFixed(Math.abs(change) < 0.1 ? 1 : 0).replace(".", lang === "en" ? "." : ",")}%
      </span>{" "}
      {label}
    </p>
  );
}

function Card({ title, sub, children, action, wide }: { title: string; sub?: string; children: ReactNode; action?: ReactNode; wide?: boolean }) {
  return (
    <section className="dash-card card" data-wide={wide}>
      <header>
        <div>
          <h2>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

/** Lembar cetak: satu kartu QR untuk tiap meja, asli dan bisa dipindai. */
export function TableCodes({ onClose }: { onClose: () => void }) {
  const lang = useLang();
  const t = useT();
  const origin = useOrigin();
  const { session } = useLive();
  return (
    <Modal label={t("Kode QR meja", "Table QR codes")} onClose={onClose} className="modal-codes">
      <header className="modal-head">
        <div>
          <h2>{t("Kode QR meja", "Table QR codes")}</h2>
          <p>{t(`${TABLES.length} kartu, siap dicetak. Semuanya tersambung ke sesi ${session.code}.`, `${TABLES.length} cards, ready to print. They all connect to session ${session.code}.`)}</p>
        </div>
        <button className="icon-btn" type="button" onClick={onClose} aria-label={t("Tutup", "Close")}>
          <Icon name="close" />
        </button>
      </header>
      <div className="modal-body">
        <ul className="codes" data-print>
          {TABLES.map((table) => (
            <li key={table.id}>
              <span>ADFA CAFE</span>
              <Qr value={tableLink(origin, lang, session.code, table.id)} size={132} label={t(`Kode QR meja ${table.id}`, `QR code for table ${table.id}`)} />
              <b>
                {t("Meja", "Table")} {table.id}
              </b>
              <small>{t("Pindai, pesan, bayar", "Scan, order, pay")}</small>
            </li>
          ))}
        </ul>
      </div>
      <footer className="modal-foot">
        <button className="btn btn-ghost" type="button" onClick={onClose}>
          {t("Tutup", "Close")}
        </button>
        <button className="btn btn-primary" type="button" onClick={() => window.print()}>
          <Icon name="print" width={18} height={18} /> {t("Cetak", "Print")}
        </button>
      </footer>
    </Modal>
  );
}

const WORD_LABEL: Record<string, [string, string]> = { enak: ["Enak", "Tasty"], cepat: ["Cepat", "Quick"], ramah: ["Ramah", "Friendly"], bersih: ["Bersih", "Clean"], lama: ["Lama", "Slow"], "kurang-pas": ["Kurang pas", "Not quite right"] };

export function Dashboard() {
  const lang = useLang();
  const t = useT();
  const pick = lang === "en" ? 1 : 0;
  const store = useStore();
  const now = useClock(30_000);
  useScreen("dashboard");
  const { session, link } = useLive();
  // Angka awal dari server bukan pesanan baru, jadi belum dirayakan.
  const settled = link === "live" || link === "local";
  const origin = useOrigin();
  const [range, setRange] = useState<Range>("today");
  const [table, setTable] = useState(false);
  const [allStock, setAllStock] = useState(false);
  const [managing, setManaging] = useState(false);
  const [rankBy, setRankBy] = useState<"qty" | "revenue">("qty");
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    // Sebelum kafe buka belum ada angka hari ini, jadi yang dibuka lebih dulu laporan kemarin.
    const clock = wib(Date.now());
    if (clock.minutes < hoursFor(clock.weekday).open + 30) setRange("yesterday");
  }, []);

  const { orders, shift, reservations: booked } = store;
  const data = useMemo(() => {
    if (!now) return null;
    const clock = wib(now);
    const today = clock.key;
    const single = range === "today" || range === "yesterday";
    const count = single ? 1 : Number(range);
    const last = range === "yesterday" ? addDays(today, -1) : today;
    const days = lastDays(last, count);
    // Pembanding yang adil: periode sebelumnya dipotong pada jam yang sama dengan sekarang.
    const previousDays = lastDays(addDays(last, single ? -7 : -count), count);
    const cut = (key: string, sales: Sale[], last: boolean) => (last ? sales.filter((sale) => sale.at <= atWib(key, clock.hour, clock.minute)) : sales);
    const perDay = days.map((key) => ({ key, sales: salesOn({ orders, shift }, key, now) }));
    const sales = perDay.flatMap((day) => day.sales);
    const before = previousDays.flatMap((key, index) => cut(key, salesOn({ orders, shift }, key, now), range !== "yesterday" && index === previousDays.length - 1));
    const summary = summarize(sales);
    const previous = summarize(before);

    let points: Point[];
    let average = 0;
    if (single) {
      const hours = hoursFor(wib(atWib(last, 12)).weekday);
      // Garis pembanding: rata-rata hari yang sama pada empat minggu terakhir.
      const typical = new Array<number>(24).fill(0);
      for (let week = 1; week <= 4; week++) summarize(salesOn({ orders, shift }, addDays(last, -7 * week), now)).byHour.forEach((value, hour) => (typical[hour]! += value / 4));
      points = [];
      // Pesanan yang dicoba di luar jam buka tetap mendapat kolomnya sendiri.
      const busy = summary.ordersByHour.flatMap((value, hour) => (value > 0 ? [hour] : []));
      const first = Math.min(Math.floor(hours.open / 60), ...busy);
      const until = Math.max(Math.ceil(hours.close / 60), ...busy.map((hour) => hour + 1));
      for (let hour = first; hour < until; hour++) {
        points.push({ label: pad(hour), long: `${pad(hour)}${lang === "en" ? ":00" : ".00"}–${pad(hour + 1)}${lang === "en" ? ":00" : ".00"}`, value: range === "today" && hour > clock.hour ? null : summary.byHour[hour]!, orders: summary.ordersByHour[hour]!, typical: typical[hour]! });
      }
    } else {
      points = perDay.map((day) => {
        const one = summarize(day.sales);
        const date = wib(atWib(day.key, 12));
        return { label: count > 7 ? String(date.day) : dayName(date.weekday, lang, true), long: `${dayName(date.weekday, lang)}, ${shortDate(day.key, lang)}`, value: one.revenue, orders: one.orders };
      });
      const full = points.slice(0, -1);
      average = full.length ? full.reduce((sum, point) => sum + (point.value || 0), 0) / full.length : 0;
    }

    const todaySales = last === today ? perDay[perDay.length - 1]!.sales : salesOn({ orders, shift }, today, now);
    const hours = hoursFor(clock.weekday);
    const stock = stockToday(todaySales, now, hours.close).sort((a, b) => a.ratio - b.ratio);
    const top = topItems(summary, MENU.length);
    const week = summarize(lastDays(today, 7).flatMap((key) => salesOn({ orders, shift }, key, now)));
    const peak = summary.byHour.reduce((best, value, hour) => (value > summary.byHour[best]! ? hour : best), 0);
    const reservations = [...seedReservations(today).map((entry) => ({ ...entry, own: false })), ...booked.filter((entry) => entry.date === today && entry.status === "booked").map((entry) => ({ id: entry.id, date: entry.date, time: entry.time, pax: entry.pax, tableId: entry.tableId, name: entry.name, own: true }))].sort((a, b) => a.time.localeCompare(b.time));
    return { clock, today, sales, summary, previous, points, average, stock, top, slow: slowItems(week, 3), peak, reservations, days };
  }, [now, range, orders, shift, booked, lang]);

  if (!data) return <div className="dash"><div className="dash-skeleton card" aria-hidden="true" /></div>;

  const { summary, previous, clock } = data;
  const single = range === "today" || range === "yesterday";
  const weekday = wib(atWib(data.days[data.days.length - 1]!, 12)).weekday;
  const dayLabel = range === "yesterday" ? t("Kemarin", "Yesterday") : t("Hari ini", "Today");
  const compare = range === "today" ? t(`dari ${dayName(weekday, "id")} lalu, jam yang sama`, `vs last ${dayName(weekday, "en")}, same time`) : range === "yesterday" ? t(`dari ${dayName(weekday, "id")} sebelumnya`, `vs the ${dayName(weekday, "en")} before`) : t(`dari ${range} hari sebelumnya`, `vs the previous ${range} days`);
  const lowStock = data.stock.filter((row) => row.level !== "aman");
  const soonOut = data.stock.find((row) => row.runsOutAt !== null && row.level !== "habis");
  const best = data.top[0];
  const ranked = [...data.top].sort((a, b) => b[rankBy] - a[rankBy]).slice(0, 10);
  const rankMax = Math.max(1, ranked[0]?.[rankBy] || 0);
  const webShare = summary.revenue ? Math.round((summary.byChannel.web / summary.revenue) * 100) : 0;
  const stockRows = allStock ? data.stock : data.stock.slice(0, 7);
  const qris = qrisReport(data.sales);
  const rating = ratingReport(orders, data.sales);
  const starMax = Math.max(1, ...rating.stars);
  const upcoming = data.reservations.filter((entry) => entry.time >= `${pad(clock.hour)}:${pad(clock.minute)}`);

  const download = () => {
    const url = URL.createObjectURL(new Blob([`\ufeff${toCsv(data.sales)}`], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `adfa-cafe-penjualan-${single ? data.days[0] : `${data.days[0]}_${data.today}`}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast(t(`${data.sales.length} transaksi diunduh`, `${data.sales.length} sales downloaded`));
  };

  const insights: { icon: string; text: string }[] = [
    ...(summary.orders ? [{ icon: "clock", text: t(`Jam tersibuk ${pad(data.peak)}.00–${pad(data.peak + 1)}.00, menyumbang ${summary.revenue ? Math.round((summary.byHour[data.peak]! / summary.revenue) * 100) : 0}% omzet periode ini. Pastikan dua barista di bar pada jam itu.`, `The busiest hour is ${pad(data.peak)}:00–${pad(data.peak + 1)}:00, bringing in ${summary.revenue ? Math.round((summary.byHour[data.peak]! / summary.revenue) * 100) : 0}% of this period's revenue. Keep two baristas on the bar then.`) }] : [{ icon: "clock", text: t("Belum ada penjualan hari ini. Kafe buka pukul ", "No sales yet today. The cafe opens at ") + hm(hoursFor(clock.weekday).open, lang) + "." }]),
    ...(best ? [{ icon: "star", text: t(`${itemById(best.id)?.name.id} paling laku: ${best.qty} terjual, ${rupiah(best.revenue)}.`, `${itemById(best.id)?.name.en} sells best: ${best.qty} sold, ${rupiah(best.revenue)}.`) }] : []),
    { icon: "leaf", text: t(`Paling jarang dipesan 7 hari terakhir: ${data.slow.map((id) => itemById(id)?.name.id).join(", ")}. Coba jadikan paket dengan minuman terlaris.`, `Least ordered in the last 7 days: ${data.slow.map((id) => itemById(id)?.name.en).join(", ")}. Try bundling them with a best-selling drink.`) },
    ...(soonOut ? [{ icon: "bell", text: t(`${INGREDIENTS.find((entry) => entry.id === soonOut.id)?.name.id} diperkirakan habis sekitar pukul ${hm(soonOut.runsOutAt!, "id")}, sebelum tutup.`, `${INGREDIENTS.find((entry) => entry.id === soonOut.id)?.name.en} is likely to run out around ${hm(soonOut.runsOutAt!, "en")}, before closing.`) }] : []),
    ...(summary.orders ? [{ icon: "cart", text: t(`${webShare}% omzet datang dari pesanan web dan QR meja, ${summary.orders ? Math.round((summary.memberOrders / summary.orders) * 100) : 0}% transaksi dari member.`, `${webShare}% of revenue comes from web and table-QR orders, and ${summary.orders ? Math.round((summary.memberOrders / summary.orders) * 100) : 0}% of sales are by members.`) }] : []),
  ];

  return (
    <div className="dash">
      <div className="dash-filter">
        <div className="seg" role="group" aria-label={t("Rentang waktu", "Date range")}>
          {(["today", "yesterday", "7", "30"] as Range[]).map((entry) => (
            <button key={entry} type="button" aria-pressed={range === entry} onClick={() => setRange(entry)}>
              {entry === "today" ? t("Hari ini", "Today") : entry === "yesterday" ? t("Kemarin", "Yesterday") : t(`${entry} hari`, `${entry} days`)}
            </button>
          ))}
        </div>
        <p className="dash-range">{range === "today" ? `${dayName(clock.weekday, lang)}, ${shortDate(data.today, lang)} · ${t("sampai", "up to")} ${hm(clock.minutes, lang)}` : range === "yesterday" ? `${dayName(weekday, lang)}, ${shortDate(data.days[0]!, lang)} · ${t("seharian", "full day")}` : `${shortDate(data.days[0]!, lang)} – ${shortDate(data.today, lang)}`}</p>
        <button className="btn btn-ghost btn-sm dash-csv" type="button" onClick={download}>
          <Icon name="download" width={16} height={16} /> {t("Unduh CSV", "Download CSV")}
        </button>
      </div>

      <div className="kpis">
        <div className="kpi kpi-hero card">
          <p className="kpi-label">{t("Omzet", "Revenue")}</p>
          <Hero revenue={summary.revenue} live={range === "today" && settled} />
          <Delta now={summary.revenue} before={previous.revenue} label={compare} />
        </div>
        <div className="kpi card">
          <p className="kpi-label">{t("Transaksi", "Sales")}</p>
          <p className="kpi-value">{summary.orders.toLocaleString("id-ID")}</p>
          <Delta now={summary.orders} before={previous.orders} label={compare} />
        </div>
        <div className="kpi card">
          <p className="kpi-label">{t("Rata-rata per transaksi", "Average sale")}</p>
          <p className="kpi-value">{rupiah(summary.avg)}</p>
          <Delta now={summary.avg} before={previous.avg} label={compare} />
        </div>
        <div className="kpi card">
          <p className="kpi-label">{t("Item terjual", "Items sold")}</p>
          <p className="kpi-value">{summary.itemsSold.toLocaleString("id-ID")}</p>
          <Delta now={summary.itemsSold} before={previous.itemsSold} label={compare} />
        </div>
      </div>

      <div className="dash-live">
        <Card title={t("Aktivitas langsung", "Live activity")} sub={t("Dari HP tamu, kasir, dan dapur, begitu terjadi", "From guests' phones, the counter and the kitchen, as it happens")}>
          <FeedList limit={8} />
        </Card>
        <Card title={t("Pembayaran QRIS", "QRIS payments")} sub={t(`${qris.count.toLocaleString("id-ID")} pembayaran pada rentang ini`, `${qris.count.toLocaleString("id-ID")} payments in this range`)}>
          <dl className="qrisbox">
            <div className="qrisbox-main">
              <dt>{t("Diterima bersih", "Net received")}</dt>
              <dd className="num">{rupiah(qris.net)}</dd>
            </div>
            <div>
              <dt>{t("Dibayar tamu", "Paid by guests")}</dt>
              <dd className="num">{rupiah(qris.amount)}</dd>
            </div>
            <div>
              <dt>{t("Perkiraan biaya QRIS", "Estimated QRIS fee")}</dt>
              <dd className="num">−{rupiah(qris.fee)}</dd>
            </div>
          </dl>
          <p className="note">{t(`Dihitung dengan tarif usaha reguler sejak 1 Oktober 2026: gratis sampai ${rupiah(MDR.free)} per transaksi, 0,7% di atasnya. Biaya ini ditanggung kafe, bukan tamu.`, `Worked out with the regular merchant rate since 1 October 2026: free up to ${rupiah(MDR.free)} per payment, 0.7% above that. The cafe pays it, not the guest.`)}</p>
        </Card>
        <Card title={t("Penilaian tamu", "Guest ratings")} sub={t("Diisi dari HP setelah pesanan selesai", "Sent from the phone once an order is done")}>
          {rating.count === 0 ? (
            <p className="note">{t("Belum ada penilaian. Selesaikan satu pesanan, lalu beri bintang dari HP tamu.", "No ratings yet. Finish an order, then rate it from the guest's phone.")}</p>
          ) : (
            <div className="ratebox">
              <p className="ratebox-avg">
                <b className="num">{rating.average.toFixed(1).replace(".", lang === "en" ? "." : ",")}</b>
                <small>{t(`dari ${rating.count} penilaian`, `from ${rating.count} ${rating.count === 1 ? "rating" : "ratings"}`)}</small>
              </p>
              <ul>
                {[5, 4, 3, 2, 1].map((star) => (
                  <li key={star} title={t(`${star} bintang: ${rating.stars[star - 1]} penilaian`, `${star} stars: ${rating.stars[star - 1]} ratings`)}>
                    <span className="num">{star}</span>
                    <i>
                      <em style={{ width: `${(rating.stars[star - 1]! / starMax) * 100}%`, background: SERIES[0] }} />
                    </i>
                    <b className="num">{rating.stars[star - 1]}</b>
                  </li>
                ))}
              </ul>
              {rating.words.length > 0 && (
                <p className="ratebox-words">
                  {rating.words.slice(0, 4).map(([word, count]) => (
                    <span key={word} className="pill pill-line">
                      {WORD_LABEL[word]?.[pick] ?? word} <b className="num">{count}</b>
                    </span>
                  ))}
                </p>
              )}
            </div>
          )}
        </Card>
      </div>

      <div className="dash-grid">
        <Card
          wide
          title={single ? t("Omzet per jam", "Revenue by hour") : t("Omzet per hari", "Revenue by day")}
          sub={single ? t("Dibandingkan rata-rata hari yang sama dalam empat minggu terakhir", "Against the average of the same weekday over the last four weeks") : t("Rata-rata dihitung tanpa hari ini, yang masih berjalan", "The average leaves out today, which is still running")}
          action={
            <button className="link" type="button" onClick={() => setTable((value) => !value)} aria-pressed={table}>
              {table ? t("Lihat grafik", "Show chart") : t("Lihat tabel", "Show table")}
            </button>
          }
        >
          <ul className="viz-legend">
            <li>
              <i className="viz-key-bar" style={{ background: SERIES[0] }} /> {single ? dayLabel : t("Omzet harian", "Daily revenue")}
            </li>
            {single ? (
              <li>
                <i className="viz-key-line" style={{ background: SERIES[1] }} /> {t("Biasanya", "Typical")}
              </li>
            ) : (
              <li>
                <i className="viz-key-dash" /> {t("Rata-rata", "Average")} <b className="num">{rupiah(Math.round(data.average / 1000) * 1000)}</b>
              </li>
            )}
          </ul>
          {table ? (
            <div className="dash-table-wrap">
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>{single ? t("Jam", "Hour") : t("Tanggal", "Date")}</th>
                    <th className="right">{t("Omzet", "Revenue")}</th>
                    {single && <th className="right">{t("Biasanya", "Typical")}</th>}
                    <th className="right">{t("Transaksi", "Sales")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.points.map((point, index) => (
                    <tr key={index}>
                      <td>{point.long}</td>
                      <td className="num right">{point.value === null ? "–" : rupiah(point.value)}</td>
                      {single && <td className="num right">{rupiah(Math.round(point.typical || 0))}</td>}
                      <td className="num right">{point.value === null ? "–" : point.orders}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <TimeChart points={data.points} lang={lang} barName={single ? dayLabel : t("Omzet", "Revenue")} lineName={single ? t("Biasanya", "Typical") : undefined} average={single ? undefined : data.average} />
          )}
        </Card>

        <Card
          title={t("Menu terlaris", "Best sellers")}
          sub={rankBy === "qty" ? t("Diurutkan dari jumlah terjual", "Ranked by units sold") : t("Diurutkan dari omzet", "Ranked by revenue")}
          action={
            <div className="seg seg-sm" role="group" aria-label={t("Urutkan menurut", "Rank by")}>
              <button type="button" aria-pressed={rankBy === "qty"} onClick={() => setRankBy("qty")}>
                {t("Jumlah", "Units")}
              </button>
              <button type="button" aria-pressed={rankBy === "revenue"} onClick={() => setRankBy("revenue")}>
                {t("Omzet", "Revenue")}
              </button>
            </div>
          }
        >
          <ol className="rank" data-by={rankBy}>
            {ranked.map((entry) => {
              const item = itemById(entry.id);
              return (
                <li key={entry.id}>
                  <span className="rank-name">{item?.name[lang]}</span>
                  <span className="rank-track">
                    <i style={{ width: `${(entry[rankBy] / rankMax) * 100}%`, background: SERIES[0] }} />
                  </span>
                  <b className="num">{rankBy === "qty" ? entry.qty.toLocaleString("id-ID") : rupiah(entry.revenue)}</b>
                  <small className="num">{rankBy === "qty" ? rupiah(entry.revenue) : `${entry.qty.toLocaleString("id-ID")}×`}</small>
                </li>
              );
            })}
            {ranked.length === 0 && <li className="note">{t("Belum ada penjualan pada rentang ini.", "No sales in this range yet.")}</li>}
          </ol>
        </Card>

        <Card title={t("Dari mana dan dibayar dengan apa", "Where sales come from and how they're paid")} sub={t("Porsi omzet, kecuali jenis pesanan yang dihitung per transaksi", "Share of revenue, except order type, which counts sales")}>
          <div className="splits">
            <Split title={t("Kanal", "Channel")} format={rupiah} parts={[{ name: t("Kasir", "Counter"), value: summary.byChannel.kasir }, { name: t("Web & QR meja", "Web & table QR"), value: summary.byChannel.web }]} />
            <Split title={t("Cara bayar", "Payment")} format={rupiah} parts={[{ name: "QRIS", value: summary.byPay.qris }, { name: "Debit", value: summary.byPay.debit }, { name: t("Tunai", "Cash"), value: summary.byPay.tunai }, { name: t("Belum bayar", "Unpaid"), value: summary.byPay.nanti }]} />
            <Split title={t("Kategori", "Category")} format={rupiah} parts={CATEGORIES.map((entry) => ({ name: entry.name[lang], value: summary.byCategory[entry.id] }))} />
            <Split title={t("Jenis pesanan", "Order type")} format={(value) => `${value.toLocaleString("id-ID")}×`} parts={[{ name: t("Makan di sini", "Dine in"), value: summary.byMode.dinein }, { name: t("Bawa pulang", "Takeaway"), value: summary.byMode.takeaway }, { name: t("Ambil sendiri", "Pick-up"), value: summary.byMode.pickup }]} />
          </div>
        </Card>

        <Card
          title={t("Stok hari ini", "Stock today")}
          sub={lowStock.length ? t(`${lowStock.length} bahan perlu perhatian`, `${lowStock.length} ${lowStock.length === 1 ? "ingredient needs" : "ingredients need"} attention`) : t("Semua bahan aman", "Everything is well stocked")}
          action={
            <button className="link" type="button" onClick={() => setAllStock((value) => !value)}>
              {allStock ? t("Ringkas", "Fewer") : t(`Semua (${INGREDIENTS.length})`, `All (${INGREDIENTS.length})`)}
            </button>
          }
        >
          <ul className="stock">
            {stockRows.map((row) => {
              const ingredient = INGREDIENTS.find((entry) => entry.id === row.id)!;
              return (
                <li key={row.id} data-level={row.level}>
                  <span className="stock-name">{ingredient.name[lang]}</span>
                  <span className="stock-meter" role="img" aria-label={`${Math.round(row.ratio * 100)}%`}>
                    <i style={{ width: `${Math.max(2, row.ratio * 100)}%` }} />
                  </span>
                  <span className="stock-left num">
                    {row.left.toLocaleString("id-ID")} {lang === "en" ? UNIT_EN[ingredient.unit] || ingredient.unit : ingredient.unit}
                  </span>
                  <span className={`pill ${row.level === "aman" ? "pill-green" : row.level === "menipis" ? "pill-amber" : "pill-red"}`}>
                    <Icon name={row.level === "aman" ? "check" : row.level === "menipis" ? "bell" : "close"} width={12} height={12} />
                    {row.level === "aman" ? t("Aman", "OK") : row.level === "menipis" ? t("Menipis", "Low") : t("Habis", "Out")}
                  </span>
                  {row.runsOutAt !== null && row.level !== "habis" && <small>{t(`habis ± ${hm(row.runsOutAt, "id")}`, `out ≈ ${hm(row.runsOutAt, "en")}`)}</small>}
                </li>
              );
            })}
          </ul>
        </Card>

        <Card title={t("Catatan untuk pemilik", "Notes for the owner")} sub={t("Dihitung otomatis dari angka di atas", "Worked out automatically from the figures above")}>
          <ul className="insights">
            {insights.map((entry) => (
              <li key={entry.text}>
                <span>
                  <Icon name={entry.icon} width={18} height={18} />
                </span>
                {entry.text}
              </li>
            ))}
          </ul>
        </Card>

        <Card title={t("Reservasi hari ini", "Today's bookings")} sub={t(`${data.reservations.length} reservasi · ${data.reservations.reduce((sum, entry) => sum + entry.pax, 0)} tamu · ${TABLES.length} meja`, `${data.reservations.length} bookings · ${data.reservations.reduce((sum, entry) => sum + entry.pax, 0)} guests · ${TABLES.length} tables`)}>
          <ul className="bookings">
            {(upcoming.length ? upcoming : data.reservations).slice(0, 7).map((entry) => (
              <li key={entry.id} data-own={entry.own}>
                <b className="mono">{lang === "en" ? entry.time : entry.time.replace(":", ".")}</b>
                <span>
                  {entry.name}
                  {entry.own && <i className="pill pill-accent">{t("dari web ini", "from this site")}</i>}
                </span>
                <small>
                  {t(`${entry.pax} orang · meja ${entry.tableId}`, `${entry.pax} guests · table ${entry.tableId}`)}
                </small>
              </li>
            ))}
            {data.reservations.length === 0 && <li className="note">{t("Belum ada reservasi.", "No bookings yet.")}</li>}
          </ul>
        </Card>

        <div className="dash-stack">
        <Card title={t("Menu yang ditandai habis", "Items marked sold out")} sub={t("Berlaku seketika di web, HP tamu, dan kasir", "Applies at once on the web, guests' phones and the POS")}>
          <div className="sold">
            <button className="btn btn-dark btn-sm sold-open" type="button" onClick={() => setManaging(true)}>
              {t("Atur menu habis", "Manage sold-out items")}
            </button>
            {store.soldOut.length === 0 ? (
              <p className="note">{t("Semua menu tersedia. Tandai satu, dan tombol pesannya mati di HP tamu saat itu juga.", "Everything is available. Mark one, and its order button switches off on guests' phones right away.")}</p>
            ) : (
              <ul className="sold-list">
                {store.soldOut.map((id) => (
                  <li key={id}>
                    {itemById(id)?.name[lang]}
                    <button type="button" onClick={() => void send({ k: "soldout", item: id, on: false })}>
                      {t("Tersedia lagi", "Back in stock")}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card title={t("Kode QR meja", "Table QR codes")} sub={t("Tamu memindai, pesan, dan bayar tanpa berdiri", "Guests scan, order and pay without getting up")}>
          <div className="qr-card">
            <Qr value={tableLink(origin, lang, session.code, TABLES[0]!.id)} size={92} label={t(`Kode QR meja ${TABLES[0]!.id}`, `QR code for table ${TABLES[0]!.id}`)} />
            <div>
              <p>{t(`${TABLES.length} meja, satu kode per meja. Dicetak di kertas A4, tinggal digunting dan ditempel.`, `${TABLES.length} tables, one code each. Prints on A4: just cut and stick.`)}</p>
              <button className="btn btn-dark btn-sm" type="button" onClick={() => setSheet(true)}>
                <Icon name="print" width={16} height={16} /> {t("Lihat dan cetak semua", "Preview and print all")}
              </button>
            </div>
          </div>
        </Card>
        </div>
      </div>

      <p className="dash-foot">{t("Riwayat penjualan di dashboard ini adalah data contoh yang dibangkitkan dengan pola kafe sungguhan (ramai pagi, makan siang, dan sore). Pesanan yang dibuat di web, HP tamu, atau kasir pada sesi demo ini langsung ikut terhitung.", "The sales history here is sample data generated with real cafe patterns (busy mornings, lunch and late afternoon). Orders placed on the web, a guest's phone or the POS in this demo session are counted straight away.")}</p>
      {sheet && <TableCodes onClose={() => setSheet(false)} />}
      {managing && <SoldOutModal onClose={() => setManaging(false)} />}
    </div>
  );
}
