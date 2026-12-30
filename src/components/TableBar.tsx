"use client";

import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { useLang, useT } from "./Lang";
import { TABLES, tableById, ZONES } from "@/content/floor";
import { randomCode } from "@/lib/room";
import type { CallKind } from "@/lib/room";
import { setMeta } from "@/lib/store";
import { toast } from "@/lib/ui";
import { deviceId, send, update, useClock, useStore } from "@/lib/useStore";

export const CALL_LABEL: Record<CallKind, { icon: string; ask: [string, string]; done: [string, string] }> = {
  pelayan: { icon: "hand", ask: ["Panggil pelayan", "Call a waiter"], done: ["Pelayan dipanggil", "Waiter called"] },
  air: { icon: "drop", ask: ["Minta air putih", "Ask for water"], done: ["Air diminta", "Water requested"] },
  alat: { icon: "kitchen", ask: ["Alat makan", "Cutlery"], done: ["Alat makan diminta", "Cutlery requested"] },
  bon: { icon: "receipt", ask: ["Minta bon", "Ask for the bill"], done: ["Bon diminta", "Bill requested"] },
};

const KINDS: CallKind[] = ["pelayan", "air", "alat", "bon"];

/** Tombol panggilan dari meja. Kasir langsung menerima bunyi dan nomor mejanya. */
export function ServiceCalls({ table }: { table: string }) {
  const t = useT();
  const { calls } = useStore();
  const now = useClock(5000);
  const [sending, setSending] = useState<CallKind | null>(null);

  const call = async (kind: CallKind) => {
    setSending(kind);
    const ack = await send({ k: "call", id: `c${randomCode(10).toLowerCase()}`, table, kind });
    setSending(null);
    if (ack.ok) toast(t(`${CALL_LABEL[kind].done[0]}. Staf melihat nomor meja ${table}.`, `${CALL_LABEL[kind].done[1]}. The staff can see table ${table}.`));
    else toast(t("Panggilan belum terkirim. Coba lagi sebentar.", "The call didn't go through. Try again in a moment."), "warn");
  };

  return (
    <div className="calls" role="group" aria-label={t("Bantuan di meja", "Help at your table")}>
      {KINDS.map((kind) => {
        const last = calls.find((entry) => entry.table === table && entry.kind === kind && entry.by === deviceId());
        const waiting = Boolean(last && !last.doneAt) || sending === kind;
        const coming = Boolean(last?.doneAt && now && now - last.doneAt < 90_000);
        const label = CALL_LABEL[kind];
        return (
          <button key={kind} type="button" className="call" data-state={waiting ? "waiting" : coming ? "coming" : "idle"} disabled={waiting} onClick={() => call(kind)}>
            <Icon name={coming ? "check" : label.icon} width={17} height={17} />
            {waiting ? t(...label.done) : coming ? t("Staf menuju meja", "On the way") : t(...label.ask)}
          </button>
        );
      })}
    </div>
  );
}

/** Nomor meja di atas daftar menu: dari QR, atau dipilih sendiri. */
export function TableBar() {
  const lang = useLang();
  const t = useT();
  const { meta, ready } = useStore();
  const [picking, setPicking] = useState(false);
  const table = meta.mode === "dinein" ? tableById(meta.table) : undefined;

  useEffect(() => setPicking(false), [meta.table]);

  const pick = (id: string) => {
    update((state) => setMeta(state, id ? { mode: "dinein", table: id } : { table: "" }));
    if (id) void send({ k: "seat", table: id });
  };

  const chooser = (
    <select className="select tablebar-select" value={table?.id ?? ""} onChange={(event) => pick(event.target.value)} aria-label={t("Pilih nomor meja", "Choose a table")}>
      <option value="">{t("Pilih meja", "Choose a table")}</option>
      {(Object.keys(ZONES) as (keyof typeof ZONES)[]).map((zone) => (
        <optgroup key={zone} label={ZONES[zone].name[lang]}>
          {TABLES.filter((entry) => entry.zone === zone).map((entry) => (
            <option key={entry.id} value={entry.id}>
              {t(`Meja ${entry.id} · ${entry.seats} kursi`, `Table ${entry.id} · ${entry.seats} seats`)}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );

  if (!ready) return <div className="tablebar" aria-hidden="true" data-empty="true" />;

  return (
    <div className="tablebar" data-set={Boolean(table)}>
      {table ? (
        <>
          <span className="tablebar-no" aria-hidden="true">
            {table.id}
          </span>
          <div className="tablebar-main">
            <p>
              <b>{t(`Anda di meja ${table.id}`, `You're at table ${table.id}`)}</b>
              <small>
                {ZONES[table.zone].name[lang]} · {t(`${table.seats} kursi`, `${table.seats} seats`)}
                {" · "}
                <button type="button" className="link" onClick={() => setPicking((value) => !value)}>
                  {t("Ganti", "Change")}
                </button>
              </small>
            </p>
            {picking && chooser}
          </div>
          <ServiceCalls table={table.id} />
        </>
      ) : (
        <>
          <span className="tablebar-no" aria-hidden="true">
            <Icon name="qr" />
          </span>
          <div className="tablebar-main">
            <p>
              <b>{t("Duduk di kafe?", "Sitting in the cafe?")}</b>
              <small>{t("Pasang nomor meja, pesanan diantar ke sana. Lewat QR di meja, nomornya terisi sendiri.", "Set your table and we'll bring the order there. The QR on the table fills it in for you.")}</small>
            </p>
          </div>
          {chooser}
        </>
      )}
    </div>
  );
}
