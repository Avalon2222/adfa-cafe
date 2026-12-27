"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./Icon";
import { useLang, useT } from "./Lang";
import { CATEGORIES, GROUPS, MENU, itemById } from "@/content/menu";
import type { Allergen, Item } from "@/content/menu";
import { rupiah } from "@/lib/i18n";
import { defaultOpts, unitPrice } from "@/lib/pricing";
import type { Opts } from "@/lib/pricing";
import { useLayer } from "@/lib/layer";
import { addToCart, replaceCartLine } from "@/lib/store";
import { closeProduct, openProduct, toast, useUi } from "@/lib/ui";
import { update, useStore } from "@/lib/useStore";

const ALLERGEN: Record<Allergen, [string, string]> = { susu: ["Susu", "Milk"], gluten: ["Gluten", "Gluten"], telur: ["Telur", "Egg"], kacang: ["Kacang", "Nuts"], kedelai: ["Kedelai", "Soy"] };

/** Dua teman yang cocok: minuman ditemani pastry, makanan dan pastry ditemani minuman. */
function pairings(item: Item): Item[] {
  const wanted = item.station === "bar" ? ["croissant", "basque-cheesecake", "cookie", "banana-bread", "almond-croissant"] : ["kopi-susu-aren", "cappuccino", "es-americano", "lychee-tea", "latte"];
  const start = item.id.length % wanted.length;
  return [wanted[start]!, wanted[(start + 2) % wanted.length]!].map((id) => itemById(id)!).filter((entry) => entry.id !== item.id);
}

export function ProductView() {
  const ui = useUi();
  const item = ui.product ? itemById(ui.product) : undefined;
  return item ? <Sheet key={`${item.id}:${ui.line || ""}`} item={item} lineKey={ui.line} /> : null;
}

/** Layar produk. Dengan `lineKey`, isinya pilihan dari baris keranjang itu dan tombolnya menyimpan perubahan. */
function Sheet({ item, lineKey }: { item: Item; lineKey: string | null }) {
  const lang = useLang();
  const t = useT();
  const store = useStore();
  const line = lineKey ? store.cart.find((entry) => entry.key === lineKey) : undefined;
  const [opts, setOpts] = useState<Opts>(() => line?.opts ?? defaultOpts(item));
  const [qty, setQty] = useState(line?.qty ?? 1);
  const [note, setNote] = useState(line?.note ?? "");
  const layerRef = useRef<HTMLDivElement>(null);
  const soldOut = store.soldOut.includes(item.id);
  const unit = unitPrice(item, opts);
  const category = CATEGORIES.find((entry) => entry.id === item.cat)!;
  const siblings = useMemo(() => MENU.filter((entry) => entry.cat === item.cat), [item.cat]);
  const position = siblings.findIndex((entry) => entry.id === item.id);
  const previous = siblings[(position - 1 + siblings.length) % siblings.length]!;
  const next = siblings[(position + 1) % siblings.length]!;

  useLayer(layerRef, closeProduct);

  useEffect(() => {
    if (lineKey) return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.target as Element).matches?.("input, textarea")) return;
      if (event.key === "ArrowRight") openProduct(next.id);
      if (event.key === "ArrowLeft") openProduct(previous.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lineKey, next.id, previous.id]);

  const choose = (groupId: string, choiceId: string) => {
    const group = GROUPS[groupId]!;
    setOpts((current) => {
      if (group.kind === "one") return { ...current, [groupId]: [choiceId] };
      const picked = current[groupId] || [];
      return { ...current, [groupId]: picked.includes(choiceId) ? picked.filter((id) => id !== choiceId) : [...picked, choiceId] };
    });
  };

  const add = () => {
    if (lineKey) {
      update((state) => replaceCartLine(state, lineKey, qty, opts, note));
      toast(t("Pesanan di keranjang diperbarui", "Your cart has been updated"));
      closeProduct();
      return;
    }
    update((state) => addToCart(state, item.id, qty, opts, note));
    toast(t(`${qty} × ${item.name.id} masuk keranjang`, `${qty} × ${item.name.en} added to your cart`));
    closeProduct();
  };

  return (
    <div className="pv" role="dialog" aria-modal="true" aria-label={item.name[lang]} ref={layerRef}>
      <div className="pv-media">
        <img src={`/menu/${item.id}-l.webp`} alt={item.name[lang]} style={{ objectPosition: `${item.focus[0]}% ${item.focus[1]}%` }} decoding="async" />
        {!lineKey && (
          <div className="pv-nav">
            <button type="button" onClick={() => openProduct(previous.id)} aria-label={t(`Sebelumnya: ${previous.name.id}`, `Previous: ${previous.name.en}`)}>
              <Icon name="arrow" style={{ transform: "scaleX(-1)" }} />
            </button>
            <span className="mono">
              {String(position + 1).padStart(2, "0")} / {String(siblings.length).padStart(2, "0")}
            </span>
            <button type="button" onClick={() => openProduct(next.id)} aria-label={t(`Berikutnya: ${next.name.id}`, `Next: ${next.name.en}`)}>
              <Icon name="arrow" />
            </button>
          </div>
        )}
      </div>
      <div className="pv-panel">
        <button className="pv-close icon-btn" type="button" onClick={closeProduct} aria-label={t("Tutup", "Close")}>
          <Icon name="close" />
        </button>
        <div className="pv-scroll">
          <p className="eyebrow">{category.name[lang]}</p>
          <h2 className="display pv-title">{item.name[lang]}</h2>
          <p className="pv-price mono">{rupiah(item.price)}</p>
          <p className="pv-desc">{item.desc[lang]}</p>
          <div className="pv-meta">
            <span className="chip">
              <Icon name="clock" width={15} height={15} /> {t(`± ${item.prep} menit`, `≈ ${item.prep} min`)}
            </span>
            {item.allergens.length > 0 ? (
              <span className="chip">
                <Icon name="info" width={15} height={15} /> {t("Mengandung", "Contains")}: {item.allergens.map((entry) => ALLERGEN[entry][lang === "en" ? 1 : 0].toLowerCase()).join(", ")}
              </span>
            ) : (
              <span className="chip">{t("Tanpa alergen utama", "No major allergens")}</span>
            )}
          </div>

          {item.groups.map((id) => {
            const group = GROUPS[id]!;
            return (
              <fieldset className="pv-group" key={id}>
                <legend>
                  {group.name[lang]}
                  {group.kind === "many" && <small>{t("boleh lebih dari satu", "pick any")}</small>}
                </legend>
                <div className="pv-choices">
                  {group.choices.map((choice) => {
                    const on = (opts[id] || []).includes(choice.id);
                    return (
                      <button key={choice.id} type="button" className="pv-choice" aria-pressed={on} onClick={() => choose(id, choice.id)}>
                        {choice.name[lang]}
                        {choice.price ? <small className="num">+{rupiah(choice.price).replace("Rp ", "")}</small> : null}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}

          <label className="field pv-note">
            <span>{t("Catatan untuk barista atau dapur", "A note for the barista or kitchen")}</span>
            <input className="input" value={note} maxLength={80} onChange={(event) => setNote(event.target.value)} placeholder={t("Contoh: gelasnya dipisah", "E.g. extra hot, sauce on the side")} />
          </label>

          {!lineKey && (
            <div className="pv-pair">
              <p className="label">{t("Sering dipesan bersama", "Often ordered with")}</p>
              <div>
                {pairings(item).map((entry) => (
                  <button key={entry.id} type="button" onClick={() => openProduct(entry.id)}>
                    <img src={`/menu/${entry.id}.webp`} alt="" width={96} height={96} loading="lazy" />
                    <span>
                      {entry.name[lang]}
                      <small className="num">{rupiah(entry.price)}</small>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="pv-bar">
          <div className="stepper" role="group" aria-label={t("Jumlah", "Quantity")}>
            <button type="button" onClick={() => setQty((value) => Math.max(1, value - 1))} aria-label={t("Kurangi", "Decrease")}>
              −
            </button>
            <span>{qty}</span>
            <button type="button" onClick={() => setQty((value) => Math.min(20, value + 1))} aria-label={t("Tambah", "Increase")}>
              +
            </button>
          </div>
          <button className="btn btn-primary pv-add" type="button" onClick={add} disabled={soldOut}>
            {soldOut ? t("Habis hari ini", "Sold out today") : `${lineKey ? t("Simpan", "Save") : t("Tambah", "Add")} · ${rupiah(unit * qty)}`}
          </button>
        </div>
      </div>
    </div>
  );
}
