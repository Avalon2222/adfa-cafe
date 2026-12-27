/**
 * Pembuat kode QR kecil (mode byte, koreksi galat tingkat M, versi 1 sampai 6) untuk
 * QR meja, kartu member, dan simulasi pembayaran. Cukup untuk teks sampai 106 byte.
 */
const SPEC: Record<number, { ec: number; blocks: number; data: number }> = {
  1: { ec: 10, blocks: 1, data: 16 },
  2: { ec: 16, blocks: 1, data: 28 },
  3: { ec: 26, blocks: 1, data: 44 },
  4: { ec: 18, blocks: 2, data: 32 },
  5: { ec: 24, blocks: 2, data: 43 },
  6: { ec: 16, blocks: 4, data: 27 },
};

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
  let value = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = value;
    LOG[value] = i;
    value <<= 1;
    if (value & 0x100) value ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]!;
}

function mul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : EXP[LOG[a]! + LOG[b]!]!;
}

function errorCorrection(data: number[], length: number): number[] {
  let generator = [1];
  for (let i = 0; i < length; i++) {
    const next = new Array<number>(generator.length + 1).fill(0);
    for (let j = 0; j < generator.length; j++) {
      next[j]! ^= generator[j]!;
      next[j + 1]! ^= mul(generator[j]!, EXP[i]!);
    }
    generator = next;
  }
  const remainder = new Array<number>(length).fill(0);
  for (const byte of data) {
    const factor = byte ^ remainder[0]!;
    remainder.shift();
    remainder.push(0);
    for (let i = 0; i < length; i++) remainder[i]! ^= mul(generator[i + 1]!, factor);
  }
  return remainder;
}

const MASKS: ((row: number, col: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** Mengembalikan matriks modul: true = gelap. Melempar galat kalau teksnya terlalu panjang. */
export function qrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  let version = 0;
  for (let v = 1; v <= 6; v++) {
    if (bytes.length <= SPEC[v]!.blocks * SPEC[v]!.data - 2) {
      version = v;
      break;
    }
  }
  if (!version) throw new Error("Teks terlalu panjang untuk kode QR ini");
  const spec = SPEC[version]!;
  const capacity = spec.blocks * spec.data;

  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, 8);
  for (const byte of bytes) push(byte, 8);
  for (let i = 0; i < 4 && bits.length < capacity * 8; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j]!;
    data.push(byte);
  }
  for (let padding = 0xec; data.length < capacity; padding ^= 0xec ^ 0x11) data.push(padding);

  const blocks: number[][] = [];
  const corrections: number[][] = [];
  for (let b = 0; b < spec.blocks; b++) {
    const block = data.slice(b * spec.data, (b + 1) * spec.data);
    blocks.push(block);
    corrections.push(errorCorrection(block, spec.ec));
  }
  const codewords: number[] = [];
  for (let i = 0; i < spec.data; i++) for (const block of blocks) codewords.push(block[i]!);
  for (let i = 0; i < spec.ec; i++) for (const block of corrections) codewords.push(block[i]!);
  const stream: number[] = [];
  for (const word of codewords) for (let i = 7; i >= 0; i--) stream.push((word >> i) & 1);

  const size = 17 + 4 * version;
  const dark: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const fixed: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const set = (row: number, col: number, value: boolean) => {
    if (row < 0 || col < 0 || row >= size || col >= size) return;
    dark[row]![col] = value;
    fixed[row]![col] = true;
  };

  for (const [top, left] of [[0, 0], [0, size - 7], [size - 7, 0]] as const) {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const ring = r === 0 || r === 6 || c === 0 || c === 6;
        const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        set(top + r, left + c, r >= 0 && r <= 6 && c >= 0 && c <= 6 && (ring || core));
      }
    }
  }
  for (let i = 8; i < size - 8; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  if (version >= 2) {
    const centre = size - 7;
    for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) set(centre + r, centre + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
  }
  // Tempat informasi format dicadangkan dulu, diisi setelah pola penutup dipilih.
  for (let i = 0; i <= 8; i++) {
    if (!fixed[8]![i]) set(8, i, false);
    if (!fixed[i]![8]) set(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    set(8, size - 1 - i, false);
    set(size - 1 - i, 8, false);
  }
  set(size - 8, 8, true);

  let index = 0;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col = 5;
    for (let n = 0; n < size; n++) {
      const row = upward ? size - 1 - n : n;
      for (const c of [col, col - 1]) {
        if (fixed[row]![c]) continue;
        dark[row]![c] = index < stream.length && stream[index] === 1;
        index++;
      }
    }
    upward = !upward;
  }

  let best: boolean[][] | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const grid = dark.map((row) => row.slice());
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (!fixed[r]![c] && MASKS[mask]!(r, c)) grid[r]![c] = !grid[r]![c];
    const format = formatBits(mask);
    const bit = (i: number) => ((format >> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) grid[i]![8] = bit(i);
    grid[7]![8] = bit(6);
    grid[8]![8] = bit(7);
    grid[8]![7] = bit(8);
    for (let i = 9; i < 15; i++) grid[8]![14 - i] = bit(i);
    for (let i = 0; i < 8; i++) grid[8]![size - 1 - i] = bit(i);
    for (let i = 8; i < 15; i++) grid[size - 15 + i]![8] = bit(i);
    grid[size - 8]![8] = true;
    const score = penalty(grid);
    if (score < bestScore) {
      bestScore = score;
      best = grid;
    }
  }
  return best!;
}

function formatBits(mask: number): number {
  const data = mask; // tingkat M bernilai 00
  let remainder = data;
  for (let i = 0; i < 10; i++) remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537);
  return ((data << 10) | remainder) ^ 0x5412;
}

function penalty(grid: boolean[][]): number {
  const size = grid.length;
  let score = 0;
  let darkCount = 0;
  for (let r = 0; r < size; r++) {
    let runRow = 1;
    let runCol = 1;
    for (let c = 0; c < size; c++) {
      if (grid[r]![c]) darkCount++;
      if (c > 0) {
        if (grid[r]![c] === grid[r]![c - 1]) runRow++;
        else {
          if (runRow >= 5) score += runRow - 2;
          runRow = 1;
        }
        if (grid[c]![r] === grid[c - 1]![r]) runCol++;
        else {
          if (runCol >= 5) score += runCol - 2;
          runCol = 1;
        }
      }
      if (r > 0 && c > 0 && grid[r]![c] === grid[r - 1]![c] && grid[r]![c] === grid[r]![c - 1] && grid[r]![c] === grid[r - 1]![c - 1]) score += 3;
    }
    if (runRow >= 5) score += runRow - 2;
    if (runCol >= 5) score += runCol - 2;
  }
  score += Math.floor(Math.abs((darkCount * 100) / (size * size) - 50) / 5) * 10;
  return score;
}

/** Jalur SVG untuk semua modul gelap, dengan tepi kosong 4 modul. */
export function qrPath(text: string): { size: number; d: string } {
  const grid = qrMatrix(text);
  const quiet = 4;
  let d = "";
  grid.forEach((row, r) => {
    let start = -1;
    for (let c = 0; c <= row.length; c++) {
      if (c < row.length && row[c]) {
        if (start < 0) start = c;
      } else if (start >= 0) {
        d += `M${start + quiet} ${r + quiet}h${c - start}v1h-${c - start}z`;
        start = -1;
      }
    }
  });
  return { size: grid.length + quiet * 2, d };
}
