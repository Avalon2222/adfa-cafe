"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon, Mark } from "./Icon";
import { useHref, useLang, useT } from "./Lang";
import { Qr } from "./Qr";
import { rupiah } from "@/lib/i18n";
import { REWARD_CAP, STAMPS_PER_REWARD } from "@/lib/pricing";
import { joinMember, leaveMember, myOrders, updateMember } from "@/lib/store";
import { clock, longDate, monthName, wib } from "@/lib/time";
import { toast } from "@/lib/ui";
import { deviceId, update, useStore } from "@/lib/useStore";

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

/** Foto dikecilkan di browser dan hanya disimpan di perangkat ini. */
function shrinkPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const size = 192;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const side = Math.min(image.naturalWidth, image.naturalHeight);
      const context = canvas.getContext("2d");
      if (!context) return reject(new Error("canvas"));
      context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("image"));
    };
    image.src = url;
  });
}

function Benefits() {
  const t = useT();
  const rows: [string, string, string][] = [
    ["cup", t("Satu minuman, satu stempel", "One drink, one stamp"), t("Berlaku untuk pesanan di web maupun di kasir.", "Counts for orders on the web and at the counter.")],
    ["gift", t(`${STAMPS_PER_REWARD} stempel jadi satu minuman gratis`, `${STAMPS_PER_REWARD} stamps make one free drink`), t(`Minuman apa saja sampai ${rupiah(REWARD_CAP)}, dipakai saat memesan.`, `Any drink up to ${rupiah(REWARD_CAP)}, redeemed when you order.`)],
    ["spark", t("Stempel pertama langsung terisi", "Your first stamp is on us"), t("Hadiah selamat datang begitu kartu dibuat.", "A welcome gift the moment your card is made.")],
  ];
  return (
    <ul className="mem-benefits">
      {rows.map(([icon, title, body]) => (
        <li key={title}>
          <span>
            <Icon name={icon} />
          </span>
          <div>
            <b>{title}</b>
            <p>{body}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Join() {
  const lang = useLang();
  const t = useT();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [birthMonth, setBirthMonth] = useState(0);
  const ok = name.trim().length > 1 && phone.replace(/\D/g, "").length >= 8;

  return (
    <div className="mem-join">
      <div className="mem-join-copy">
        <Benefits />
        <form
          className="mem-form card"
          onSubmit={(event) => {
            event.preventDefault();
            if (!ok) return;
            update((state) => joinMember(state, { name, phone, birthMonth }, Date.now()));
            toast(t("Kartu member dibuat. Stempel pertama sudah terisi.", "Your card is ready, with the first stamp on it."));
          }}
        >
          <label className="field">
            <span>{t("Nama di kartu", "Name on the card")}</span>
            <input className="input" value={name} maxLength={40} autoComplete="name" onChange={(event) => setName(event.target.value)} required />
          </label>
          <label className="field">
            <span>{t("Nomor WhatsApp", "WhatsApp number")}</span>
            <input className="input" value={phone} maxLength={20} inputMode="tel" autoComplete="tel" placeholder="08…" onChange={(event) => setPhone(event.target.value.replace(/[^\d+\- ]/g, ""))} required />
          </label>
          <label className="field">
            <span>{t("Bulan lahir (opsional)", "Birth month (optional)")}</span>
            <select className="select" value={birthMonth} onChange={(event) => setBirthMonth(Number(event.target.value))}>
              <option value={0}>{t("Tidak diisi", "Prefer not to say")}</option>
              {MONTHS.map((month) => (
                <option key={month} value={month}>
                  {monthName(month, lang)}
                </option>
              ))}
            </select>
          </label>
          <button className="btn btn-primary btn-block" type="submit" disabled={!ok}>
            {t("Buat kartu member", "Create my card")}
          </button>
          <p className="note">{t("Demo konsep: data hanya disimpan di browser Anda, tidak dikirim ke mana pun.", "Concept demo: your details stay in this browser and are not sent anywhere.")}</p>
        </form>
      </div>
      <div className="mem-preview" aria-hidden="true">
        <div className="mem-card mem-card-ghost">
          <div className="mem-card-top">
            <Mark width={30} height={30} />
            <span className="mono">MEMBER</span>
          </div>
          <p className="display mem-card-name">{name.trim() || t("Nama Anda", "Your name")}</p>
          <div className="mem-card-foot">
            <span className="mono">ADFA-····</span>
            <span className="mono">1 / {STAMPS_PER_REWARD}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Member() {
  const lang = useLang();
  const t = useT();
  const href = useHref();
  const store = useStore();
  const member = store.member;
  const [editing, setEditing] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [draft, setDraft] = useState({ name: "", phone: "", birthMonth: 0 });
  const [month, setMonth] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMonth(wib(Date.now()).month);
  }, []);

  if (!store.ready) return <div className="track-skeleton card" aria-hidden="true" />;
  if (!member) return <Join />;

  const left = STAMPS_PER_REWARD - member.stamps;
  const startEdit = () => {
    setDraft({ name: member.name, phone: member.phone, birthMonth: member.birthMonth });
    setEditing(true);
  };

  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      const photo = await shrinkPhoto(file);
      update((state) => updateMember(state, { photo }));
      toast(t("Foto kartu diperbarui", "Card photo updated"));
    } catch {
      toast(t("Foto itu tidak bisa dibaca. Coba file JPG atau PNG.", "That photo couldn't be read. Try a JPG or PNG."), "warn");
    }
  };

  return (
    <div className="mem">
      <div className="mem-main">
        <div className="mem-card">
          <div className="mem-card-top">
            <Mark width={30} height={30} />
            <span className="mono">MEMBER</span>
          </div>
          <div className="mem-card-id">
            <button className="mem-photo" type="button" onClick={() => fileRef.current?.click()} aria-label={t("Ganti foto", "Change photo")}>
              {member.photo ? <img src={member.photo} alt="" width={64} height={64} /> : <span className="display">{member.name.slice(0, 1).toUpperCase()}</span>}
              <i>
                <Icon name="plus" width={12} height={12} />
              </i>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(event) => {
                void onPhoto(event.target.files?.[0]);
                // Dikosongkan supaya foto yang sama bisa dipilih lagi setelah dihapus.
                event.target.value = "";
              }}
            />
            <div>
              <p className="display mem-card-name">{member.name}</p>
              <p className="mem-card-since">{t(`Member sejak ${longDate(wib(member.joinedAt).key, "id", false)}`, `Member since ${longDate(wib(member.joinedAt).key, "en", false)}`)}</p>
            </div>
          </div>
          <div className="mem-card-foot">
            <div>
              <span className="mono">{member.id}</span>
              <span className="mem-card-count">
                {t(`${member.lifetime} stempel sepanjang waktu`, `${member.lifetime} ${member.lifetime === 1 ? "stamp" : "stamps"} all time`)}
              </span>
            </div>
            <Qr value={`ADFA CAFE MEMBER ${member.id}`} size={84} label={t("Kode QR kartu member", "Member card QR code")} />
          </div>
        </div>

        <section className="mem-stamps card" aria-label={t("Kartu stempel", "Stamp card")}>
          <header>
            <h2 className="display">{t("Kartu stempel", "Stamp card")}</h2>
            <span className="mono">
              {member.stamps} / {STAMPS_PER_REWARD}
            </span>
          </header>
          <ol>
            {Array.from({ length: STAMPS_PER_REWARD }, (_, index) => (
              <li key={index} data-on={index < member.stamps} data-last={index === STAMPS_PER_REWARD - 1}>
                {index === STAMPS_PER_REWARD - 1 && index >= member.stamps ? <Icon name="gift" /> : <Mark width={26} height={26} />}
              </li>
            ))}
          </ol>
          <p className="mem-stamps-note">{t(`${left} stempel lagi untuk satu minuman gratis.`, `${left} more ${left === 1 ? "stamp" : "stamps"} for a free drink.`)}</p>
          {member.rewards > 0 && (
            <div className="mem-reward">
              <Icon name="gift" />
              <p>
                <b>{t(`${member.rewards} minuman gratis siap dipakai`, `${member.rewards} free ${member.rewards === 1 ? "drink" : "drinks"} ready to use`)}</b>
                <br />
                {t(`Centang "Pakai 1 minuman gratis" saat mengisi detail pesanan. Berlaku sampai ${rupiah(REWARD_CAP)}.`, `Tick "Use 1 free drink" in the order details. Worth up to ${rupiah(REWARD_CAP)}.`)}
              </p>
              <Link className="btn btn-primary btn-sm" href={href("/menu")}>
                {t("Pesan", "Order")}
              </Link>
            </div>
          )}
          {month > 0 && month === member.birthMonth && (
            <div className="mem-reward mem-birthday">
              <Icon name="spark" />
              <p>
                <b>{t("Selamat bulan lahir!", "Happy birthday month!")}</b>
                <br />
                {t("Tunjukkan kartu ini di kasir untuk satu pastry gratis bulan ini.", "Show this card at the counter for one free pastry this month.")}
              </p>
            </div>
          )}
        </section>
      </div>

      <aside className="mem-side">
        <section className="card mem-box">
          <h2 className="label">{t("Cara menambah stempel", "How to earn stamps")}</h2>
          <p>{t("Pesan minuman dari halaman menu di perangkat ini: stempel masuk begitu pesanan lunas. Di kasir, sebutkan nomor WhatsApp Anda.", "Order drinks from the menu on this device: stamps land once the order is paid. At the counter, give your WhatsApp number.")}</p>
          <Link className="btn btn-dark btn-sm" href={href("/menu?kategori=kopi")}>
            {t("Pesan minuman", "Order a drink")} <Icon name="arrow" width={16} height={16} />
          </Link>
        </section>

        <section className="card mem-box">
          <header className="mem-box-head">
            <h2 className="label">{t("Profil", "Profile")}</h2>
            {!editing && (
              <button className="link" type="button" onClick={startEdit}>
                {t("Ubah", "Edit")}
              </button>
            )}
          </header>
          {editing ? (
            <form
              className="mem-edit"
              onSubmit={(event) => {
                event.preventDefault();
                update((state) => updateMember(state, draft));
                setEditing(false);
                toast(t("Profil disimpan", "Profile saved"));
              }}
            >
              <label className="field">
                <span>{t("Nama", "Name")}</span>
                <input className="input" value={draft.name} maxLength={40} onChange={(event) => setDraft({ ...draft, name: event.target.value })} required />
              </label>
              <label className="field">
                <span>{t("Nomor WhatsApp", "WhatsApp number")}</span>
                <input className="input" value={draft.phone} maxLength={20} inputMode="tel" onChange={(event) => setDraft({ ...draft, phone: event.target.value.replace(/[^\d+\- ]/g, "") })} />
              </label>
              <label className="field">
                <span>{t("Bulan lahir", "Birth month")}</span>
                <select className="select" value={draft.birthMonth} onChange={(event) => setDraft({ ...draft, birthMonth: Number(event.target.value) })}>
                  <option value={0}>{t("Tidak diisi", "Prefer not to say")}</option>
                  {MONTHS.map((entry) => (
                    <option key={entry} value={entry}>
                      {monthName(entry, lang)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="foot-row">
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => setEditing(false)}>
                  {t("Batal", "Cancel")}
                </button>
                <button className="btn btn-primary btn-sm" type="submit">
                  {t("Simpan", "Save")}
                </button>
              </div>
            </form>
          ) : (
            <dl className="mem-profile">
              <div>
                <dt>{t("Nama", "Name")}</dt>
                <dd>{member.name}</dd>
              </div>
              <div>
                <dt>WhatsApp</dt>
                <dd>{member.phone || "–"}</dd>
              </div>
              <div>
                <dt>{t("Bulan lahir", "Birth month")}</dt>
                <dd>{member.birthMonth ? monthName(member.birthMonth, lang) : "–"}</dd>
              </div>
              <div>
                <dt>{t("Foto", "Photo")}</dt>
                <dd>
                  <button className="link" type="button" onClick={() => fileRef.current?.click()}>
                    {member.photo ? t("Ganti foto", "Change photo") : t("Tambah foto", "Add a photo")}
                  </button>
                  {member.photo && (
                    <>
                      {" · "}
                      <button className="link" type="button" onClick={() => update((state) => updateMember(state, { photo: "" }))}>
                        {t("Hapus", "Remove")}
                      </button>
                    </>
                  )}
                </dd>
              </div>
            </dl>
          )}
        </section>

        <section className="card mem-box">
          <h2 className="label">{t("Riwayat stempel", "Stamp history")}</h2>
          <ul className="mem-log">
            {member.log.slice(0, 8).map((entry, index) => {
              const order = myOrders(store, deviceId()).find((candidate) => candidate.id === entry.ref);
              const what = entry.ref === "welcome" ? t("Hadiah selamat datang", "Welcome gift") : entry.kind === "redeem" ? t(`Minuman gratis dipakai${order ? ` di pesanan #${order.no}` : ""}`, `Free drink used${order ? ` on order #${order.no}` : ""}`) : t(`Pesanan${order ? ` #${order.no}` : ""}`, `Order${order ? ` #${order.no}` : ""}`);
              return (
                <li key={`${entry.at}-${index}`}>
                  <span>
                    {what}
                    <small>
                      {longDate(wib(entry.at).key, lang, false)}, {clock(entry.at, lang)}
                    </small>
                  </span>
                  <b className={entry.kind === "redeem" ? "mem-minus" : "mem-plus"}>{entry.kind === "redeem" ? t("−1 hadiah", "−1 reward") : `+${entry.n}`}</b>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="mem-leave">
          {confirmLeave ? (
            <p>
              {t("Kartu, stempel, dan hadiah di perangkat ini akan dihapus.", "The card, stamps and rewards on this device will be removed.")}{" "}
              <button
                className="link"
                type="button"
                onClick={() => {
                  update(leaveMember);
                  setConfirmLeave(false);
                  toast(t("Data member dihapus", "Member data removed"), "info");
                }}
              >
                {t("Ya, hapus", "Yes, remove it")}
              </button>{" "}
              ·{" "}
              <button className="link" type="button" onClick={() => setConfirmLeave(false)}>
                {t("Batal", "Cancel")}
              </button>
            </p>
          ) : (
            <button className="link" type="button" onClick={() => setConfirmLeave(true)}>
              <Icon name="trash" width={15} height={15} /> {t("Hapus data member saya", "Remove my member data")}
            </button>
          )}
        </section>
      </aside>
    </div>
  );
}
