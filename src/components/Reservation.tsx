"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FloorPlan } from "./FloorPlan";
import { Icon } from "./Icon";
import { useLang, useT } from "./Lang";
import { Qr } from "./Qr";
import { SLOTS, SLOT_MINUTES, TABLES, ZONES, tableById, toMinutes } from "@/content/floor";
import type { Table } from "@/content/floor";
import { site } from "@/content/site";
import { glideTo } from "@/lib/nav";
import { addReservation, busyTables, cancelReservation, tableFree } from "@/lib/store";
import type { Reservation as Booking } from "@/lib/store";
import { addDays, atWib, dayName, hoursFor, longDate, monthName, wib } from "@/lib/time";
import { toast } from "@/lib/ui";
import { update, useStore } from "@/lib/useStore";

const DAYS_AHEAD = 14;

/** Jam yang bisa dipilih: di dalam jam buka, dan untuk hari ini paling cepat 30 menit lagi. */
function slotsOn(date: string, now: number): string[] {
  const clock = wib(now);
  const hours = hoursFor(wib(atWib(date, 12)).weekday);
  return SLOTS.filter((slot) => {
    const minutes = toMinutes(slot);
    if (minutes < hours.open + 30 || minutes > hours.close - SLOT_MINUTES) return false;
    return date !== clock.key || minutes >= clock.minutes + 30;
  });
}

function icsTime(at: number): string {
  return new Date(at).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function calendarFile(booking: Booking, lang: "id" | "en"): string {
  const [hour, minute] = booking.time.split(":").map(Number) as [number, number];
  const start = atWib(booking.date, hour, minute);
  const address = `${site.address.street}, ${site.address.area}, ${site.address.city} ${site.address.postal}`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ADFA Cafe//Reservasi//ID",
    "BEGIN:VEVENT",
    `UID:${booking.id}@adfa-cafe`,
    `DTSTAMP:${icsTime(booking.at)}`,
    `DTSTART:${icsTime(start)}`,
    `DTEND:${icsTime(start + SLOT_MINUTES * 60_000)}`,
    `SUMMARY:${lang === "en" ? `ADFA Cafe table for ${booking.pax}` : `Reservasi ADFA Cafe untuk ${booking.pax} orang`}`,
    `LOCATION:${address.replace(/,/g, "\\,")}`,
    `DESCRIPTION:${lang === "en" ? `Code ${booking.code}\\, table ${booking.tableId}. Concept demo\\, not a real booking.` : `Kode ${booking.code}\\, meja ${booking.tableId}. Demo konsep\\, bukan reservasi sungguhan.`}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.join("\r\n");
}

export function Reservation() {
  const lang = useLang();
  const t = useT();
  const store = useStore();
  const [now, setNow] = useState(0);
  const [date, setDate] = useState("");
  const [pax, setPax] = useState(2);
  const [time, setTime] = useState("");
  const [tableId, setTableId] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [done, setDone] = useState<Booking | null>(null);
  const doneRef = useRef<HTMLElement>(null);

  // "Hari ini" baru dihitung di browser, supaya halaman statis tidak membawa tanggal saat build.
  useEffect(() => {
    const at = Date.now();
    const today = wib(at).key;
    setNow(at);
    // Malam hari, saat reservasi hari itu sudah ditutup, tanggalnya langsung besok.
    setDate(slotsOn(today, at).length ? today : addDays(today, 1));
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    // Bara atau tautan lain bisa mengisi dulu formulirnya: ?orang=4&jam=19:00&hari=1.
    const fill = (query: string) => {
      const params = new URLSearchParams(query);
      const people = Number(params.get("orang"));
      if (people >= 1 && people <= 8) setPax(people);
      const day = Number(params.get("hari"));
      if (params.has("hari") && day >= 0 && day < DAYS_AHEAD) setDate(addDays(today, day));
      const hour = params.get("jam") || "";
      if (/^\d{2}:\d{2}$/.test(hour)) setTime(hour);
    };
    if (location.search) {
      fill(location.search);
      history.replaceState(history.state, "", location.pathname + location.hash);
    }
    const onFill = (event: Event) => fill(String((event as CustomEvent<string>).detail || ""));
    window.addEventListener("adfa:reservasi", onFill);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("adfa:reservasi", onFill);
    };
  }, []);

  useEffect(() => {
    if (store.member) {
      setName((current) => current || store.member!.name);
      setPhone((current) => current || store.member!.phone);
    }
  }, [store.member]);

  const today = now ? wib(now) : null;
  const dates = useMemo(() => (today ? Array.from({ length: DAYS_AHEAD }, (_, index) => addDays(today.key, index)) : []), [today?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const busy = useMemo(() => (date ? busyTables(store, date) : []), [store, date]);

  const slots = useMemo(() => {
    if (!date || !now) return [];
    return slotsOn(date, now).map((slot) => ({ slot, free: TABLES.some((table) => table.seats >= pax && tableFree(busy, table.id, slot)) }));
  }, [date, now, busy, pax]);

  useEffect(() => {
    if (!slots.length) {
      if (time) setTime("");
      return;
    }
    if (!slots.some((entry) => entry.slot === time && entry.free)) {
      const evening = slots.find((entry) => entry.free && toMinutes(entry.slot) >= 12 * 60) || slots.find((entry) => entry.free);
      setTime(evening ? evening.slot : "");
    }
  }, [slots, time]);

  const stateOf = (table: Table): "free" | "small" | "taken" => {
    if (!time || !tableFree(busy, table.id, time)) return "taken";
    return table.seats < pax ? "small" : "free";
  };

  useEffect(() => {
    const table = tableById(tableId);
    if (table && stateOf(table) !== "free") setTableId("");
  }, [time, pax, date, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  // Koordinat denah ditulis mendatar; di HP sumbu x dan y ditukar.

  const selected = tableById(tableId);
  const freeCount = TABLES.filter((table) => stateOf(table) === "free").length;

  const pick = (table: Table) => {
    const state = stateOf(table);
    if (state === "taken") {
      toast(time ? t(`Meja ${table.id} sudah dipesan sekitar pukul ${time.replace(":", ".")}.`, `Table ${table.id} is already booked around ${time}.`) : t("Pilih jam dulu.", "Pick a time first."), "info");
      return;
    }
    if (state === "small") {
      toast(t(`Meja ${table.id} hanya untuk ${table.seats} orang.`, `Table ${table.id} only seats ${table.seats}.`), "info");
      return;
    }
    setTableId(table.id === tableId ? "" : table.id);
  };

  const suggest = () => {
    const best = TABLES.filter((table) => stateOf(table) === "free").sort((a, b) => a.seats - b.seats)[0];
    if (best) setTableId(best.id);
    else toast(t("Tidak ada meja kosong di jam itu. Coba jam lain.", "No free table at that time. Try another slot."), "info");
  };

  const confirm = () => {
    const result = { booking: null as Booking | null, error: "" };
    update((state) => {
      const out = addReservation(state, { name, phone, date, time, pax, tableId, note }, Date.now());
      result.booking = out.reservation;
      result.error = out.error || "";
      return out.state;
    });
    if (!result.booking) {
      toast(result.error === "taken" ? t("Meja itu baru saja terisi. Pilih meja lain.", "That table was just taken. Pick another.") : t("Lengkapi nama dan pilih meja dulu.", "Add a name and pick a table first."), "warn");
      return;
    }
    setDone(result.booking);
    setTableId("");
    setNote("");
    requestAnimationFrame(() => {
      if (doneRef.current) glideTo(doneRef.current);
    });
  };

  const download = (booking: Booking) => {
    const url = URL.createObjectURL(new Blob([calendarFile(booking, lang)], { type: "text/calendar" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `adfa-cafe-${booking.code.toLowerCase()}.ics`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const shareText = (booking: Booking) =>
    t(
      `Reservasi ADFA Cafe (demo)\n${longDate(booking.date, "id")} pukul ${booking.time.replace(":", ".")}\n${booking.pax} orang, meja ${booking.tableId}\nKode ${booking.code}\n${site.address.street}, ${site.address.area}`,
      `ADFA Cafe booking (demo)\n${longDate(booking.date, "en")} at ${booking.time}\n${booking.pax} guests, table ${booking.tableId}\nCode ${booking.code}\n${site.address.street}, ${site.address.area}`,
    );

  const mine = store.reservations.filter((entry) => entry.status === "booked" && (!today || entry.date >= today.key));
  const ready = Boolean(name.trim() && phone.replace(/\D/g, "").length >= 8 && selected && time);

  if (!today) return <div className="track-skeleton card" aria-hidden="true" />;

  return (
    <div className="rsv">
      {done && (
        <section className="rsv-done card" aria-live="polite" ref={doneRef}>
          <Qr value={`ADFA CAFE ${done.code} ${done.date} ${done.time} ${done.tableId}`} size={132} label={t("Kode QR reservasi", "Booking QR code")} />
          <div>
            <p className="pill pill-green">
              <Icon name="check" width={13} height={13} /> {t("Meja dipegang untuk Anda", "Your table is held")}
            </p>
            <h2 className="display">
              {longDate(done.date, lang)}, {lang === "en" ? done.time : done.time.replace(":", ".")}
            </h2>
            <p className="rsv-done-meta">
              {t(`${done.pax} orang · meja ${done.tableId} (${ZONES[tableById(done.tableId)!.zone].name.id}) · kode `, `${done.pax} guests · table ${done.tableId} (${ZONES[tableById(done.tableId)!.zone].name.en}) · code `)}
              <b className="mono">{done.code}</b>
            </p>
            <p className="note">{t("Meja ditahan 15 menit dari jam reservasi dan dipakai paling lama 90 menit. Ini demo konsep: tidak ada reservasi sungguhan yang tercatat.", "We hold the table for 15 minutes and it is yours for up to 90. This is a concept demo: no real booking is made.")}</p>
            <div className="rsv-done-actions">
              <button className="btn btn-dark btn-sm" type="button" onClick={() => download(done)}>
                <Icon name="calendar" width={16} height={16} /> {t("Simpan ke kalender", "Add to calendar")}
              </button>
              <a className="btn btn-ghost btn-sm" href={`${site.whatsapp}${encodeURIComponent(shareText(done))}`} target="_blank" rel="noopener noreferrer">
                <Icon name="send" width={16} height={16} /> {t("Bagikan lewat WhatsApp", "Share on WhatsApp")}
              </a>
              <button className="btn btn-ghost btn-sm" type="button" onClick={() => setDone(null)}>
                {t("Tutup", "Dismiss")}
              </button>
            </div>
          </div>
        </section>
      )}

      <div className="rsv-grid">
        <div className="rsv-form">
          <fieldset className="rsv-step">
            <legend>
              <span className="mono">1</span> {t("Tanggal", "Date")}
            </legend>
            <div className="rsv-dates" role="listbox" aria-label={t("Pilih tanggal", "Choose a date")}>
              {dates.map((key, index) => {
                const day = wib(atWib(key, 12));
                return (
                  <button key={key} type="button" role="option" aria-selected={date === key} onClick={() => setDate(key)}>
                    <small>{index === 0 ? t("Hari ini", "Today") : dayName(day.weekday, lang, true)}</small>
                    <b>{day.day}</b>
                    <small>{monthName(day.month, lang, true)}</small>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="rsv-step">
            <legend>
              <span className="mono">2</span> {t("Jumlah orang", "Party size")}
            </legend>
            <div className="rsv-pax">
              <div className="stepper" role="group" aria-label={t("Jumlah orang", "Party size")}>
                <button type="button" onClick={() => setPax((value) => Math.max(1, value - 1))} aria-label={t("Kurangi", "Fewer")}>
                  −
                </button>
                <span>{pax}</span>
                <button type="button" onClick={() => setPax((value) => Math.min(8, value + 1))} aria-label={t("Tambah", "More")}>
                  +
                </button>
              </div>
              <p className="note">{pax >= 6 ? t("6 sampai 8 orang paling nyaman di ruang rapat (M1).", "Groups of 6 to 8 fit best in the meeting room (M1).") : t("Lebih dari 8 orang? Tulis di catatan, kami gabungkan meja.", "More than 8? Add a note and we'll join tables.")}</p>
            </div>
          </fieldset>

          <fieldset className="rsv-step">
            <legend>
              <span className="mono">3</span> {t("Jam datang", "Arrival time")}
            </legend>
            {slots.length === 0 ? (
              <p className="note note-warn">{t("Reservasi untuk hari ini sudah ditutup. Pilih tanggal lain.", "Bookings for today are closed. Pick another date.")}</p>
            ) : (
              <div className="rsv-slots">
                {slots.map((entry) => (
                  <button key={entry.slot} type="button" aria-pressed={time === entry.slot} disabled={!entry.free} onClick={() => setTime(entry.slot)}>
                    {lang === "en" ? entry.slot : entry.slot.replace(":", ".")}
                  </button>
                ))}
              </div>
            )}
          </fieldset>

          <fieldset className="rsv-step">
            <legend>
              <span className="mono">4</span> {t("Data pemesan", "Your details")}
            </legend>
            <div className="rsv-fields">
              <label className="field">
                <span>{t("Nama", "Name")}</span>
                <input className="input" value={name} maxLength={40} autoComplete="name" onChange={(event) => setName(event.target.value)} />
              </label>
              <label className="field">
                <span>{t("Nomor WhatsApp", "WhatsApp number")}</span>
                <input className="input" value={phone} maxLength={20} inputMode="tel" autoComplete="tel" placeholder="08…" onChange={(event) => setPhone(event.target.value.replace(/[^\d+\- ]/g, ""))} />
              </label>
              <label className="field rsv-wide">
                <span>{t("Catatan (opsional)", "Note (optional)")}</span>
                <input className="input" value={note} maxLength={120} placeholder={t("Contoh: bawa kue ulang tahun, perlu kursi bayi", "E.g. bringing a birthday cake, need a high chair")} onChange={(event) => setNote(event.target.value)} />
              </label>
            </div>
          </fieldset>
        </div>

        <div className="rsv-plan card">
          <header>
            <div>
              <p className="eyebrow">{t("Pilih meja di denah", "Pick a table on the plan")}</p>
              <p className="rsv-plan-sub">
                {time ? t(`${freeCount} meja kosong untuk ${pax} orang pukul ${time.replace(":", ".")}`, `${freeCount} tables free for ${pax} at ${time}`) : t("Pilih jam untuk melihat meja kosong", "Pick a time to see free tables")}
              </p>
            </div>
            <button className="btn btn-ghost btn-sm" type="button" onClick={suggest}>
              <Icon name="spark" width={15} height={15} /> {t("Pilihkan", "Pick for me")}
            </button>
          </header>

          <FloorPlan
            stateOf={(table) => (table.id === tableId ? "picked" : stateOf(table))}
            pressed={tableId}
            onPick={pick}
            labelOf={(table) => {
              const state = stateOf(table);
              const seats = t(`Meja ${table.id}, ${table.seats} kursi`, `Table ${table.id}, ${table.seats} seats`);
              if (table.id === tableId) return `${seats}, ${t("dipilih", "selected")}`;
              return `${seats}, ${state === "taken" ? t("sudah dipesan", "booked") : state === "small" ? t("terlalu kecil", "too small") : t("kosong", "free")}`;
            }}
          />

          <ul className="plan-legend" aria-hidden="true">
            <li data-state="free">{t("Kosong", "Free")}</li>
            <li data-state="picked">{t("Pilihan Anda", "Your pick")}</li>
            <li data-state="small">{t("Terlalu kecil", "Too small")}</li>
            <li data-state="taken">{t("Sudah dipesan", "Booked")}</li>
          </ul>

          <footer className="rsv-confirm">
            <p>
              {selected ? (
                <>
                  <b>
                    {t("Meja", "Table")} {selected.id}
                  </b>{" "}
                  · {ZONES[selected.zone].name[lang]} · {ZONES[selected.zone].note[lang]}
                </>
              ) : (
                t("Belum ada meja yang dipilih.", "No table picked yet.")
              )}
            </p>
            <button className="btn btn-primary" type="button" disabled={!ready} onClick={confirm}>
              {t("Pesan meja", "Book the table")} <Icon name="arrow" />
            </button>
            {!ready && <p className="note">{!selected ? t("Ketuk meja yang kosong di denah.", "Tap a free table on the plan.") : t("Isi nama dan nomor WhatsApp.", "Add your name and WhatsApp number.")}</p>}
          </footer>
        </div>
      </div>

      {mine.length > 0 && (
        <section className="history">
          <h2 className="display">{t("Reservasi Anda", "Your bookings")}</h2>
          <ul>
            {mine.map((entry) => (
              <li key={entry.id} className="card">
                <div>
                  <p className="mono history-when">{entry.code}</p>
                  <p className="history-items">
                    {longDate(entry.date, lang)}, {lang === "en" ? entry.time : entry.time.replace(":", ".")} · {t(`${entry.pax} orang · meja ${entry.tableId}`, `${entry.pax} guests · table ${entry.tableId}`)}
                  </p>
                </div>
                <div className="history-side">
                  <button className="btn btn-ghost btn-sm" type="button" onClick={() => download(entry)}>
                    <Icon name="calendar" width={15} height={15} /> {t("Kalender", "Calendar")}
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    type="button"
                    onClick={() => {
                      update((state) => cancelReservation(state, entry.id));
                      if (done?.id === entry.id) setDone(null);
                      toast(t(`Reservasi ${entry.code} dibatalkan`, `Booking ${entry.code} cancelled`), "info");
                    }}
                  >
                    {t("Batalkan", "Cancel")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
