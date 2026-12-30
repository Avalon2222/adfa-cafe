/**
 * Alur otomatis untuk panggung demo. Tombol yang ditekan sama persis dengan yang ditekan pengunjung,
 * di HP simulasi maupun di panel dapur, jadi yang terlihat di layar memang benar-benar terjadi.
 */

export class Halt extends Error {}

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

type Finger = { doc: Document; dot: HTMLElement };

/** Titik jari yang bergerak ke tombol sebelum menekannya. Gayanya ditulis di sini karena dipasang di dua dokumen. */
function fingerIn(doc: Document): Finger {
  doc.getElementById("jari")?.remove();
  const dot = doc.createElement("i");
  dot.id = "jari";
  dot.setAttribute("aria-hidden", "true");
  dot.style.cssText = `position:fixed;z-index:999;left:0;top:0;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;pointer-events:none;background:rgba(224,169,74,.42);border:2.5px solid #fff;box-shadow:0 2px 14px rgba(0,0,0,.38);opacity:0;transition:transform .55s cubic-bezier(.4,0,.2,1),opacity .25s;transform:translate(${doc.defaultView!.innerWidth / 2}px,${doc.defaultView!.innerHeight * 0.8}px)`;
  doc.body.append(dot);
  return { doc, dot };
}

export class Show {
  private fingers: Finger[] = [];

  constructor(
    private readonly frame: () => HTMLIFrameElement | null,
    private readonly alive: () => boolean,
  ) {}

  private check() {
    if (!this.alive()) throw new Halt("stop");
  }

  async rest(ms: number) {
    await wait(ms);
    this.check();
  }

  /** Menunggu elemen muncul. Halaman di HP boleh berganti di tengah jalan. */
  async find(where: "hp" | "kafe", selector: string, limit = 9000): Promise<HTMLElement> {
    const until = Date.now() + limit;
    while (Date.now() < until) {
      this.check();
      const doc = where === "kafe" ? document : this.frame()?.contentDocument;
      const element = doc?.readyState === "complete" ? doc.querySelector<HTMLElement>(selector) : null;
      if (element && element.getClientRects().length > 0 && !(element as HTMLButtonElement).disabled) return element;
      await wait(120);
    }
    throw new Error(selector);
  }

  private finger(doc: Document): HTMLElement {
    let entry = this.fingers.find((item) => item.doc === doc && item.dot.isConnected);
    if (!entry) {
      entry = fingerIn(doc);
      this.fingers.push(entry);
    }
    return entry.dot;
  }

  /** Menggulir sampai elemennya terlihat, mengarahkan jari, lalu menekannya. */
  async tap(where: "hp" | "kafe", selector: string, { slide = false, limit = 9000 } = {}): Promise<void> {
    let element = await this.find(where, selector, limit);
    const view = element.ownerDocument.defaultView!;
    const box = element.getBoundingClientRect();
    if (where === "hp" && (box.top < 90 || box.bottom > view.innerHeight - 90) && !element.closest("[data-pinned], .cartbar, .drawer-foot, .pv-bar, .pw-foot")) {
      element.scrollIntoView({ block: "center", behavior: "smooth" });
      await this.rest(750);
    }
    // Daftarnya mungkin digambar ulang selagi menggulir.
    element = await this.find(where, selector, 3000);
    const at = element.getBoundingClientRect();
    const dot = this.finger(element.ownerDocument);
    const x = slide ? at.left + 32 : at.left + at.width / 2;
    const y = at.top + at.height / 2;
    dot.style.opacity = "1";
    dot.style.transform = `translate(${x}px,${y}px)`;
    await this.rest(640);
    if (slide) {
      dot.style.transform = `translate(${at.right - 32}px,${y}px)`;
      element.click();
      await this.rest(520);
    } else {
      dot.style.transform = `translate(${x}px,${y}px) scale(.72)`;
      await this.rest(150);
      element.click();
      dot.style.transform = `translate(${x}px,${y}px)`;
    }
    window.setTimeout(() => (dot.style.opacity = "0"), 420);
    await this.rest(260);
  }

  end() {
    for (const { dot } of this.fingers) dot.remove();
    this.fingers = [];
  }
}

/** Satu pesanan dari scan sampai bintang. */
export async function playShow(show: Show, open: () => void): Promise<void> {
  open();
  await show.find("hp", ".mcard:not([data-sold='true']) .mcard-add", 15_000);
  await show.rest(1500);

  // Pilih menu: satu dengan pilihan ukuran, satu lagi dari pastry.
  await show.tap("hp", await pick(show, ["kopi-susu-aren", "latte", "es-latte", "cappuccino"]));
  await show.find("hp", ".pv-add");
  await show.rest(500);
  await show.tap("hp", ".pv-group .pv-choice[aria-pressed='false']", { limit: 1500 }).catch(skip);
  await show.tap("hp", ".pv-add");
  await show.rest(500);
  await show.tap("hp", await pick(show, ["croissant", "pain-au-chocolat", "banana-bread"]));
  await show.tap("hp", ".pv-add", { limit: 1500 }).catch(skip);

  // Keranjang, detail, bayar.
  await show.tap("hp", ".cartbar");
  await show.rest(900);
  await show.tap("hp", ".drawer-foot .btn-primary");
  await show.rest(700);
  await show.tap("hp", ".drawer-foot .btn-primary");
  await show.rest(900);
  await show.tap("hp", ".drawer-foot .btn-primary");
  await show.find("hp", ".paycard", 15_000);
  await show.rest(2200);
  await show.tap("hp", ".paycard-actions .btn-primary");
  await show.find("hp", ".pw-slide", 12_000);
  await show.rest(1300);
  await show.tap("hp", ".pw-slide", { slide: true });
  await show.find("hp", ".pw-done", 15_000);
  await show.rest(2800);
  await show.tap("hp", ".pw-actions .pw-btn");
  await show.rest(1400);

  // Dapur menekan tiga tombolnya, HP tamu ikut berubah.
  await show.tap("kafe", ".panel .mini[data-real='true'] button");
  await show.rest(3200);
  await show.tap("kafe", ".panel section[data-status='making'] .mini[data-real='true'] button");
  await show.rest(3200);
  await show.tap("kafe", ".panel section[data-status='ready'] .mini[data-real='true'] button");
  await show.rest(1300);

  await show.tap("hp", ".rate-stars button:last-child");
  await show.tap("hp", ".rate-words .chip:nth-child(1)");
  await show.tap("hp", ".rate-words .chip:nth-child(2)");
  await show.tap("hp", ".rate .btn-dark");
  await show.rest(900);
}

function skip(error: unknown) {
  if (error instanceof Halt) throw error;
}

/** Menu pertama di daftar yang belum habis. */
async function pick(show: Show, ids: string[]): Promise<string> {
  for (const id of ids) {
    const selector = `#menu-${id}:not([data-sold='true']) .mcard-add`;
    const found = await show.find("hp", selector, 400).catch((error) => {
      skip(error);
      return null;
    });
    if (found) return selector;
  }
  return ".mcard:not([data-sold='true']) .mcard-add";
}
