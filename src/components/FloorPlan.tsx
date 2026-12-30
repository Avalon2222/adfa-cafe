"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useT } from "./Lang";
import { TABLES } from "@/content/floor";
import type { Table } from "@/content/floor";
import "./plan.css";

/** Kursi digambar di sekeliling meja supaya denah terbaca seperti denah, bukan kotak-kotak. */
function chairs(table: Table): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const gap = 15;
  if (table.round) {
    return [
      { x: table.x - gap, y: table.y + table.h / 2 },
      { x: table.x + table.w + gap, y: table.y + table.h / 2 },
    ];
  }
  if (table.zone === "jendela") {
    for (let i = 0; i < table.seats; i++) out.push({ x: table.x + ((i + 0.5) * table.w) / table.seats, y: table.y + table.h + gap });
    return out;
  }
  let seats = table.seats;
  if (seats >= 8) {
    out.push({ x: table.x - gap, y: table.y + table.h / 2 }, { x: table.x + table.w + gap, y: table.y + table.h / 2 });
    seats -= 2;
  }
  const top = Math.ceil(seats / 2);
  const bottom = seats - top;
  for (let i = 0; i < top; i++) out.push({ x: table.x + ((i + 0.5) * table.w) / top, y: table.y - gap });
  for (let i = 0; i < bottom; i++) out.push({ x: table.x + ((i + 0.5) * table.w) / bottom, y: table.y + table.h + gap });
  return out;
}

type Props = {
  stateOf: (table: Table) => string;
  labelOf: (table: Table) => string;
  onPick: (table: Table) => void;
  pressed?: string;
  /** Tulisan kecil di bawah nomor meja. Tanpa ini yang tampil jumlah kursinya. */
  noteOf?: (table: Table) => string;
  /** Hiasan di atas meja, digambar dalam koordinat denah. */
  children?: (table: Table, top: { x: number; y: number; width: number; height: number }) => ReactNode;
};

/** Denah kafe. Di layar sempit denahnya diputar tegak supaya mejanya tetap mudah ditekan. */
export function FloorPlan({ stateOf, labelOf, onPick, pressed = "", noteOf, children }: Props) {
  const t = useT();
  const [portrait, setPortrait] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 640px)");
    const apply = () => setPortrait(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  const box = (x: number, y: number, width: number, height: number) => (portrait ? { x: y, y: x, width: height, height: width } : { x, y, width, height });
  const line = (x1: number, y1: number, x2: number, y2: number) => (portrait ? { x1: y1, y1: x1, x2: y2, y2: x2 } : { x1, y1, x2, y2 });

  return (
    <svg className="plan" data-portrait={portrait} viewBox={portrait ? "0 0 620 1000" : "0 0 1000 620"} role="group" aria-label={t("Denah ADFA Cafe", "ADFA Cafe floor plan")}>
      <defs>
        <pattern id="plan-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="8" height="8" fill="#ece6dc" />
          <rect width="2.4" height="8" fill="#d6ccbd" />
        </pattern>
      </defs>
      {/* Ruang dalam, ruang rapat, dan teras. */}
      <rect className="plan-room" {...box(24, 20, 640, 580)} rx="10" />
      <rect className="plan-room" {...box(706, 20, 270, 186)} rx="10" />
      <rect className="plan-terrace" {...box(706, 250, 270, 350)} rx="10" />
      <line className="plan-window" {...line(236, 20, 632, 20)} />
      <rect className="plan-bar" {...box(44, 56, 150, 270)} rx="8" />
      <line className="plan-door" {...line(330, 600, 440, 600)} />
      {(
        [
          [119, 186, "BAR", "BAR", true],
          [119, 208, "& KASIR", "& COUNTER", true],
          [432, 138, "JENDELA", "WINDOW", false],
          [432, 462, "RUANG TENGAH", "MAIN ROOM", false],
          [119, 351, "SOFA", "SOFA", false],
          [841, 40, "RUANG RAPAT", "MEETING ROOM", false, { x: 113, y: 716 }],
          [841, 578, "TERAS", "TERRACE", false],
          [385, 588, "PINTU", "ENTRANCE", false],
        ] as [number, number, string, string, boolean, { x: number; y: number }?][]
      ).map(([x, y, id, en, onBar, upright]) => {
        // Pada denah tegak, dua baris tulisan di bar tetap bertumpuk ke bawah.
        const at = portrait ? upright ?? (onBar ? { x: 191, y: 112 + (y - 186) } : { x: y, y: x }) : { x, y };
        return (
          <text key={id} className="plan-label" data-bar={onBar} x={at.x} y={at.y + (portrait && !onBar ? 5 : 0)} textAnchor="middle">
            {t(id, en)}
          </text>
        );
      })}

      {TABLES.map((table) => {
        const top = box(table.x, table.y, table.w, table.h);
        const tall = Math.min(top.width, top.height) > 50;
        const note = noteOf ? noteOf(table) : `${table.seats} ${t("kursi", "seats")}`;
        return (
          <g
            key={table.id}
            className="plan-table"
            data-state={stateOf(table)}
            role="button"
            tabIndex={0}
            aria-label={labelOf(table)}
            aria-pressed={pressed === table.id}
            onClick={() => onPick(table)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onPick(table);
              }
            }}
          >
            <rect className="plan-hit" x={top.x - 9} y={top.y - 9} width={top.width + 18} height={top.height + 18} />
            {chairs(table).map((chair, index) => (
              <circle key={index} className="plan-chair" cx={portrait ? chair.y : chair.x} cy={portrait ? chair.x : chair.y} r="8.5" />
            ))}
            <rect className="plan-top" {...top} rx={table.round ? top.width / 2 : 10} />
            <text className="plan-id" x={top.x + top.width / 2} y={top.y + top.height / 2 + (tall && note ? -1 : 7)} textAnchor="middle">
              {table.id}
            </text>
            {tall && note && (
              <text className="plan-seats" x={top.x + top.width / 2} y={top.y + top.height / 2 + 20} textAnchor="middle">
                {note}
              </text>
            )}
            {children?.(table, top)}
          </g>
        );
      })}
    </svg>
  );
}
