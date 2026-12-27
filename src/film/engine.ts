import manifest from "./manifest.json";

/**
 * Film scroll: rekaman asli yang maju mundur mengikuti guliran halaman.
 *
 * Tiap adegan adalah deretan frame WebP. Frame diunduh per paket (paket "a" kasar, paket "b"
 * melengkapi), diubah menjadi bitmap hanya di sekitar posisi yang sedang dilihat, lalu digambar
 * ke satu kanvas. Saat bergerak dua frame bertetangga dibaurkan supaya gerakannya halus;
 * saat berhenti yang digambar frame terdekat supaya gambarnya tajam.
 */
type Pack = { file: string; frames: number[]; offsets: number[] };
type FrameSet = { w: number; h: number; a: Pack; b: Pack };
type SceneFiles = { n: number; lg: FrameSet; sm: FrameSet };

export type SceneId = "hero" | "biji" | "giling" | "padat" | "seduh" | "tuang";

/** Panjang tiap adegan dalam satuan tinggi layar, dan titik fokus horizontal saat dipotong. */
export const TIMELINE: { id: SceneId; span: number; focus: number }[] = [
  { id: "hero", span: 1.3, focus: 0.5 },
  { id: "biji", span: 1.1, focus: 0.5 },
  { id: "giling", span: 1.2, focus: 0.5 },
  { id: "padat", span: 1.1, focus: 0.5 },
  { id: "seduh", span: 1.2, focus: 0.5 },
  { id: "tuang", span: 1.5, focus: 0.5 },
];

export const TOTAL = TIMELINE.reduce((sum, scene) => sum + scene.span, 0);
const STARTS = TIMELINE.map((_, i) => TIMELINE.slice(0, i).reduce((sum, scene) => sum + scene.span, 0));

/** Bagian akhir tiap adegan yang dipakai untuk melebur ke adegan berikutnya. */
const DISSOLVE = 0.12;
/** Adegan terakhir menahan frame penutupnya di sisa guliran. */
const LAST_HOLD = 0.2;
/** Jendela film mulai mengecil setelah separuh adegan pembuka. */
const MORPH_FROM = 0.42;
const MORPH_TO = 0.92;
/** Judul pembuka memudar di sepertiga pertama satuan layar. */
const HERO_FADE = 0.34;
/** Lama lompatan dari satu bagian film ke bagian lain, dalam milidetik. */
const LEAP_MS = 620;
const LEAP_IMAGE_MS = 420;

export type Layout = "split" | "stack";
export type Rect = { x: number; y: number; w: number; h: number; r: number };

export type FilmState = {
  /** Posisi dalam satuan tinggi layar, 0 sampai TOTAL. */
  p: number;
  scene: number;
  /** Kemajuan di dalam adegan, 0 sampai 1. */
  t: number;
  /** 0 = film memenuhi layar, 1 = film sudah menjadi jendela. */
  morph: number;
  /** Seberapa jelas judul pembuka terlihat, 1 sampai 0. */
  hero: number;
  /** Guliran sudah melewati film: panggungnya mulai naik meninggalkan layar. */
  past: boolean;
  layout: Layout;
  window: Rect;
};

/** Lompatan: gambar lama melebur ke gambar tujuan sambil jendela film menyesuaikan ukurannya. */
type Leap = { scene: number; frame: number; morph: number; hero: number; start: number; imageAt: number };

type Scene = {
  id: SceneId;
  n: number;
  set: FrameSet;
  focus: number;
  blobs: (Blob | null)[];
  bitmaps: Map<number, ImageBitmap>;
  pending: Set<number>;
  packs: { a: "idle" | "loading" | "done"; b: "idle" | "loading" | "done" };
};

const smooth = (value: number) => {
  const x = Math.min(1, Math.max(0, value));
  return x * x * (3 - 2 * x);
};

export function sceneAt(p: number): { scene: number; t: number } {
  const clamped = Math.min(TOTAL, Math.max(0, p));
  let scene = TIMELINE.length - 1;
  for (let i = 0; i < TIMELINE.length; i++) {
    if (clamped < STARTS[i]! + TIMELINE[i]!.span) {
      scene = i;
      break;
    }
  }
  return { scene, t: Math.min(1, (clamped - STARTS[scene]!) / TIMELINE[scene]!.span) };
}

export function sceneStart(index: number): number {
  return STARTS[index] ?? 0;
}

export class Film {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private stage: HTMLElement;
  private section: HTMLElement;
  private scenes: Scene[];
  private small: boolean;
  private budget: number;
  private pixels = 0;
  private target = 0;
  private pos = 0;
  private last = 0;
  private raf = 0;
  private visible = true;
  private asleep = false;
  /** Posisi film dikunci dan tidak mengikuti guliran, dipakai saat halaman digulir melewati film. */
  private held = false;
  private leap: Leap | null = null;
  private dead = false;
  private drawn = false;
  private dpr = 1;
  private cssW = 0;
  private cssH = 0;
  private uiH = 0;
  private headerH = 72;
  private listener: (state: FilmState) => void;
  private onFirstDraw: () => void;
  private queue: Promise<void> = Promise.resolve();
  private saveData: boolean;
  private observer: IntersectionObserver | null = null;

  constructor(options: { canvas: HTMLCanvasElement; stage: HTMLElement; section: HTMLElement; onState: (state: FilmState) => void; onFirstDraw: () => void }) {
    this.canvas = options.canvas;
    this.stage = options.stage;
    this.section = options.section;
    this.listener = options.onState;
    this.onFirstDraw = options.onFirstDraw;
    this.ctx = this.canvas.getContext("2d", { alpha: true })!;
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.small = width < 760 || (height > width && width < 900);
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    this.saveData = Boolean(connection?.saveData);
    // Batas bitmap yang disimpan, dalam megapiksel: ponsel lebih hemat.
    this.budget = (this.small ? 16 : 30) * 1_000_000;
    const files = manifest.scenes as unknown as Record<SceneId, SceneFiles>;
    this.scenes = TIMELINE.map((entry) => {
      const file = files[entry.id];
      // Adegan pembuka memakai potongan tegak di layar tegak, melintang di layar melintang.
      const set = entry.id === "hero" ? (height > width ? file.sm : file.lg) : this.small ? file.sm : file.lg;
      return { id: entry.id, n: file.n, set, focus: entry.focus, blobs: new Array<Blob | null>(file.n).fill(null), bitmaps: new Map(), pending: new Set(), packs: { a: "idle", b: "idle" } };
    });

    this.resize = this.resize.bind(this);
    this.onScroll = this.onScroll.bind(this);
    this.frame = this.frame.bind(this);
    window.addEventListener("resize", this.resize);
    window.addEventListener("scroll", this.onScroll, { passive: true });
    this.observer = new IntersectionObserver(
      (entries) => {
        this.visible = entries[entries.length - 1]!.isIntersecting;
        this.kick();
      },
      { rootMargin: "200px 0px" },
    );
    this.observer.observe(this.section);
    this.resize();
    this.target = this.pos = this.readScroll();
    this.load(0, "a");
    this.load(0, "b");
    this.load(1, "a");
    this.kick();
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("scroll", this.onScroll);
    this.observer?.disconnect();
    for (const scene of this.scenes) {
      for (const bitmap of scene.bitmaps.values()) bitmap.close();
      scene.bitmaps.clear();
    }
  }

  /** Posisi guliran (dalam piksel halaman) tempat sebuah adegan dimulai. */
  scrollFor(p: number): number {
    const { start, end } = this.range();
    return start + (Math.min(TOTAL, Math.max(0, p)) / TOTAL) * (end - start);
  }

  private readScroll(): number {
    return this.positionAt(window.scrollY);
  }

  /** Rentang guliran film di halaman: dari panggung menempel sampai panggung dilepas. */
  range(): { start: number; end: number } {
    const start = this.section.offsetTop;
    return { start, end: start + Math.max(0, this.section.offsetHeight - this.stage.offsetHeight) };
  }

  /**
   * Mengunci film. Tanpa posisi, gambar yang sekarang ditahan. Dengan posisi guliran, film langsung
   * menampilkan bagian itu: melebur halus kalau sedang terlihat, seketika kalau di luar layar.
   */
  hold(scroll?: number) {
    this.held = true;
    if (scroll === undefined) {
      this.target = this.pos;
      return;
    }
    this.goto(this.positionAt(scroll));
  }

  /** Film kembali mengikuti guliran halaman. */
  release() {
    if (!this.held) return;
    this.held = false;
    const wanted = this.readScroll();
    if (Math.abs(wanted - this.pos) > 0.05) this.goto(wanted);
    else this.target = wanted;
    this.kick();
  }

  /** Berpindah ke sebuah posisi tanpa memutar adegan di antaranya. */
  private goto(p: number) {
    const from = this.state(this.pos);
    if (this.onScreen() && this.drawn && Math.abs(p - this.pos) > 0.02) {
      this.leap = { scene: from.scene, frame: Math.round(this.frameIndex(from.scene, from.t)), morph: from.morph, hero: from.hero, start: 0, imageAt: 0 };
    } else {
      this.leap = null;
    }
    this.pos = this.target = p;
    if (this.leap) {
      this.kick();
      return;
    }
    const state = this.state(p);
    this.want(state, 0);
    this.draw(state, false);
    this.listener(state);
    this.kick();
  }

  private onScreen(): boolean {
    const rect = this.section.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < window.innerHeight;
  }

  private positionAt(scroll: number): number {
    const { start, end } = this.range();
    if (end <= start) return 0;
    return Math.min(TOTAL, Math.max(0, ((scroll - start) / (end - start)) * TOTAL));
  }

  private onScroll() {
    if (!this.held) this.target = this.readScroll();
    this.kick();
  }

  private resize() {
    const rect = this.stage.getBoundingClientRect();
    this.cssW = Math.max(1, Math.round(rect.width));
    this.cssH = Math.max(1, Math.round(rect.height));
    // Lapisan teks setinggi layar yang benar-benar terlihat (bilah browser ponsel tidak dihitung).
    const ui = this.stage.querySelector<HTMLElement>("[data-film-ui]");
    this.uiH = ui ? ui.offsetHeight : this.cssH;
    const header = document.querySelector<HTMLElement>("[data-site-header]");
    this.headerH = header ? header.offsetHeight : 64;
    const cap = Math.sqrt(3_600_000 / (this.cssW * this.cssH));
    this.dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, cap));
    const width = Math.round(this.cssW * this.dpr);
    const height = Math.round(this.cssH * this.dpr);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    if (!this.held) this.target = this.readScroll();
    this.kick();
  }

  layout(): Layout {
    return this.cssW >= 960 && this.cssW / this.cssH >= 1.2 ? "split" : "stack";
  }

  /** Letak jendela film ketika sudah mengecil penuh. */
  private windowRect(): Rect {
    if (this.layout() === "split") {
      const margin = Math.round(Math.min(32, Math.max(16, this.cssW * 0.02)));
      const top = this.headerH + 4;
      const h = this.uiH - top - margin;
      const w = Math.round(Math.min(this.cssW * 0.56, h * 1.18));
      return { x: this.cssW - margin - w, y: top, w, h, r: 22 };
    }
    // Di layar pendek jendelanya mengalah, supaya judul dan isi bab di bawahnya tetap muat.
    const room = this.uiH - this.headerH - 264;
    const h = Math.round(Math.max(this.uiH * 0.36, Math.min(this.uiH * 0.52, this.cssW * 1.12, room)));
    return { x: 0, y: this.headerH, w: this.cssW, h, r: 0 };
  }

  private rectAt(morph: number): Rect {
    const win = this.windowRect();
    const mix = (from: number, to: number) => from + (to - from) * morph;
    return { x: mix(0, win.x), y: mix(0, win.y), w: mix(this.cssW, win.w), h: mix(this.cssH, win.h), r: mix(0, win.r) };
  }

  private state(p: number): FilmState {
    const { scene, t } = sceneAt(p);
    const morph = scene === 0 ? smooth((t - MORPH_FROM) / (MORPH_TO - MORPH_FROM)) : 1;
    return { p, scene, t, morph, hero: Math.max(0, 1 - p / HERO_FADE), past: this.readScroll() >= TOTAL - 0.002, layout: this.layout(), window: this.rectAt(morph) };
  }

  private kick() {
    if (this.dead) return;
    if (!this.raf) {
      this.last = 0;
      this.raf = requestAnimationFrame(this.frame);
    }
  }

  private frame(now: number) {
    this.raf = 0;
    if (this.dead) return;
    if (!this.visible) {
      // Di luar layar tidak ada yang digambar. Posisinya langsung disamakan supaya saat film
      // terlihat lagi gambarnya sudah benar, dan header mendapat kabar terakhir.
      if (this.asleep) return;
      this.asleep = true;
      this.leap = null;
      this.pos = this.target;
      this.listener(this.state(this.pos));
      return;
    }
    this.asleep = false;
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0.016;
    this.last = now;
    const gap = this.target - this.pos;
    const moving = Math.abs(gap) > 0.0008;
    // Mengejar posisi guliran secara halus, tidak bergantung pada kecepatan layar.
    this.pos = moving ? this.pos + gap * (1 - Math.exp(-dt / 0.085)) : this.target;
    const state = this.state(this.pos);
    this.want(state, gap);
    if (this.leap) this.drawLeap(state, moving, now);
    else {
      this.draw(state, moving);
      this.listener(state);
    }
    // Saat diam, gambar berikutnya dipicu oleh guliran atau oleh frame yang selesai dimuat.
    if (moving || this.leap) this.raf = requestAnimationFrame(this.frame);
  }

  /** Satu langkah lompatan. Selesai setelah jendelanya sampai dan gambar tujuannya tampil penuh. */
  private drawLeap(state: FilmState, moving: boolean, now: number) {
    const leap = this.leap!;
    if (!leap.start) leap.start = now;
    const move = smooth((now - leap.start) / LEAP_MS);
    const mix = (from: number, to: number) => from + (to - from) * move;
    const morph = mix(leap.morph, state.morph);
    // Judul pembuka baru muncul setelah teks bab yang lama hampir hilang.
    const hero = leap.hero + (state.hero - leap.hero) * smooth((move - 0.35) / 0.65);
    const blended: FilmState = { ...state, morph, hero, window: this.rectAt(morph) };
    const ready = Boolean(this.nearest(this.scenes[state.scene]!, Math.round(this.frameIndex(state.scene, state.t))));
    if (ready && !leap.imageAt) leap.imageAt = now;
    const image = leap.imageAt ? smooth((now - leap.imageAt) / LEAP_IMAGE_MS) : 0;
    this.draw(blended, moving, { bitmap: this.nearest(this.scenes[leap.scene]!, leap.frame), focus: this.scenes[leap.scene]!.focus, mix: image });
    this.listener(blended);
    if (move >= 1 && image >= 1) {
      this.leap = null;
      this.evict();
    }
  }

  // ---------- Memuat ----------

  private load(index: number, which: "a" | "b") {
    const scene = this.scenes[index];
    if (!scene || scene.packs[which] !== "idle") return;
    if (which === "b" && this.saveData) return;
    scene.packs[which] = "loading";
    const pack = scene.set[which];
    // Satu paket sekali jalan supaya tidak berebut jaringan dengan gambar lain di halaman.
    this.queue = this.queue.then(async () => {
      if (this.dead) return;
      try {
        const response = await fetch(`/film/${pack.file}`);
        if (!response.ok) throw new Error(String(response.status));
        const buffer = await response.arrayBuffer();
        pack.frames.forEach((frame, i) => {
          scene.blobs[frame] = new Blob([buffer.slice(pack.offsets[i]!, pack.offsets[i + 1]!)], { type: "image/webp" });
        });
        scene.packs[which] = "done";
        this.kick();
      } catch {
        scene.packs[which] = "idle";
      }
    });
  }

  /** Menentukan paket dan bitmap yang dibutuhkan di sekitar posisi sekarang. */
  private want(state: FilmState, gap: number) {
    const index = state.scene;
    this.load(index, "a");
    this.load(index, "b");
    this.load(index + 1, "a");
    if (state.t > 0.35) this.load(index + 1, "b");
    if (state.t < 0.2) this.load(index - 1, "a");

    const scene = this.scenes[index]!;
    const f = this.frameIndex(index, state.t);
    const centre = Math.round(f);
    const ahead = gap >= 0 ? 1 : -1;
    for (const step of [0, ahead, -ahead, 2 * ahead, 3 * ahead, -2 * ahead, 4 * ahead, 5 * ahead, 6 * ahead]) this.decode(scene, centre + step);
    const next = this.scenes[index + 1];
    if (next && state.t > 0.75) for (let i = 0; i < 3; i++) this.decode(next, i);
    const previous = this.scenes[index - 1];
    if (previous && state.t < 0.15 && ahead < 0) for (let i = 1; i <= 3; i++) this.decode(previous, previous.n - i);
  }

  private frameIndex(index: number, t: number): number {
    const scene = this.scenes[index]!;
    const last = index === this.scenes.length - 1;
    const progress = last ? Math.min(1, t / (1 - LAST_HOLD)) : t;
    return progress * (scene.n - 1);
  }

  private decode(scene: Scene, frame: number) {
    if (frame < 0 || frame >= scene.n || scene.bitmaps.has(frame) || scene.pending.has(frame)) return;
    const blob = scene.blobs[frame];
    if (!blob) return;
    scene.pending.add(frame);
    createImageBitmap(blob)
      .then((bitmap) => {
        scene.pending.delete(frame);
        if (this.dead) {
          bitmap.close();
          return;
        }
        scene.bitmaps.set(frame, bitmap);
        this.pixels += bitmap.width * bitmap.height;
        this.evict();
        this.kick();
      })
      .catch(() => {
        scene.pending.delete(frame);
      });
  }

  /** Membuang bitmap yang paling jauh dari posisi sekarang kalau memori melewati batas. */
  private evict() {
    // Selama lompatan, gambar asalnya masih dipakai walaupun letaknya jauh.
    if (this.pixels <= this.budget || this.leap) return;
    const { scene: current, t } = sceneAt(this.pos);
    const here = this.frameIndex(current, t);
    const all: { scene: Scene; frame: number; distance: number }[] = [];
    this.scenes.forEach((scene, index) => {
      for (const frame of scene.bitmaps.keys()) {
        // Gambar pembuka selalu disimpan: klik logo dari mana pun langsung menampilkannya.
        if (index === 0 && frame === 0) continue;
        const distance = index === current ? Math.abs(frame - here) : 1000 * Math.abs(index - current) + (index < current ? scene.n - frame : frame);
        all.push({ scene, frame, distance });
      }
    });
    all.sort((a, b) => b.distance - a.distance);
    for (const entry of all) {
      if (this.pixels <= this.budget * 0.85) break;
      const bitmap = entry.scene.bitmaps.get(entry.frame)!;
      this.pixels -= bitmap.width * bitmap.height;
      bitmap.close();
      entry.scene.bitmaps.delete(entry.frame);
    }
  }

  // ---------- Menggambar ----------

  private nearest(scene: Scene, frame: number): ImageBitmap | null {
    const centre = Math.min(scene.n - 1, Math.max(0, frame));
    for (let step = 0; step <= scene.n; step++) {
      const a = scene.bitmaps.get(centre - step);
      if (a) return a;
      const b = scene.bitmaps.get(centre + step);
      if (b) return b;
    }
    return null;
  }

  private cover(bitmap: ImageBitmap, rect: Rect, focus: number, alpha: number) {
    const scale = Math.max(rect.w / bitmap.width, rect.h / bitmap.height);
    const sw = rect.w / scale;
    const sh = rect.h / scale;
    const sx = Math.min(bitmap.width - sw, Math.max(0, focus * bitmap.width - sw / 2));
    const sy = (bitmap.height - sh) / 2;
    this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(bitmap, sx, sy, sw, sh, rect.x * this.dpr, rect.y * this.dpr, rect.w * this.dpr, rect.h * this.dpr);
  }

  private draw(state: FilmState, moving: boolean, under?: { bitmap: ImageBitmap | null; focus: number; mix: number }) {
    const scene = this.scenes[state.scene]!;
    const f = this.frameIndex(state.scene, state.t);
    const low = Math.floor(f);
    const high = Math.min(scene.n - 1, low + 1);
    const exact = Math.round(f);
    const base = moving ? scene.bitmaps.get(low) || this.nearest(scene, low) : scene.bitmaps.get(exact) || this.nearest(scene, exact);
    if (!base && !under?.bitmap) return;

    const ctx = this.ctx;
    const rect = state.window;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.save();
    if (state.morph > 0) {
      ctx.beginPath();
      if (rect.r > 0.5 && typeof ctx.roundRect === "function") ctx.roundRect(rect.x * this.dpr, rect.y * this.dpr, rect.w * this.dpr, rect.h * this.dpr, rect.r * this.dpr);
      else ctx.rect(rect.x * this.dpr, rect.y * this.dpr, rect.w * this.dpr, rect.h * this.dpr);
      ctx.clip();
    }
    const shown = under?.bitmap ? under.mix : 1;
    if (under?.bitmap) this.cover(under.bitmap, rect, under.focus, 1);
    if (base && shown > 0) {
      this.cover(base, rect, scene.focus, shown);
      const top = scene.bitmaps.get(high);
      if (moving && top && high !== low && f - low > 0.02) this.cover(top, rect, scene.focus, (f - low) * shown);

      const next = this.scenes[state.scene + 1];
      const span = TIMELINE[state.scene]!.span;
      const into = (state.t * span - (span - DISSOLVE)) / DISSOLVE;
      if (next && into > 0) {
        const first = next.bitmaps.get(0) || this.nearest(next, 0);
        if (first) this.cover(first, rect, next.focus, smooth(into) * shown);
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    if (!this.drawn) {
      this.drawn = true;
      this.onFirstDraw();
    }
  }
}
