#!/usr/bin/env python3
"""Membangun film scroll dari rekaman sumber.

Setiap adegan dipotong dari satu rekaman, diambil N frame berjarak rata, lalu disimpan
sebagai WebP dalam dua ukuran: "lg" untuk laptop dan "sm" untuk ponsel. Frame satu adegan
digabung menjadi dua berkas: paket "a" berisi tiap frame keempat (cukup untuk mulai
menggulir), paket "b" sisanya. Letak tiap frame di dalam paket dicatat di
src/film/manifest.json.

Pemakaian:  python3 tools/film.py <folder-rekaman>
Rekaman sumber tidak ikut di repo; daftar dan lisensinya ada di KREDIT.md.
"""
import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "film"
MANIFEST = ROOT / "src" / "film" / "manifest.json"

# Rekaman kafe siang hari dibuat sedikit lebih hangat supaya senada dengan adegan susu.
WARM = "colortemperature=temperature=5600:mix=0.6,eq=saturation=1.06:contrast=1.03"
PLAIN = "eq=saturation=1.03"

# id, berkas, mulai (detik), selesai, jumlah frame, gradasi, potongan lg, potongan sm
SCENES = [
    ("hero", "coverr-making-a-coffee-4614.mp4", 0.3, 16.5, 64, WARM,
     ("scale=1920:1080:flags=lanczos", 1920, 1080), ("crop=810:1080:555:0", 810, 1080)),
    ("biji", "coverr-close-up-of-a-coffee-beans-being-put-in-the-paper-bag-9823.mp4", 0.0, 3.3, 36, WARM,
     ("crop=1080:1080:612:0", 1080, 1080), ("crop=1080:1080:612:0,scale=720:720:flags=lanczos", 720, 720)),
    ("giling", "coverr-coffee-grinding-process-5264.mp4", 1.8, 15.7, 44, WARM,
     ("crop=1080:1080:420:0", 1080, 1080), ("crop=1080:1080:420:0,scale=720:720:flags=lanczos", 720, 720)),
    ("padat", "coverr-close-up-of-the-tamping-process-6214.mp4", 0.3, 9.4, 40, WARM,
     ("crop=1080:1080:420:0", 1080, 1080), ("crop=1080:1080:420:0,scale=720:720:flags=lanczos", 720, 720)),
    ("seduh", "coverr-filling-up-glasses-with-coffee-7393.mp4", 0.5, 23.0, 40, WARM,
     ("crop=1080:1080:478:0", 1080, 1080), ("crop=1080:1080:478:0,scale=720:720:flags=lanczos", 720, 720)),
    ("tuang", "px-6769796.mp4", 1.0, 93.0, 64, PLAIN,
     ("crop=1080:1080:840:0", 1080, 1080), ("crop=1080:1080:840:0,scale=720:720:flags=lanczos", 720, 720)),
]

QUALITY = {"lg": 72, "sm": 70}
STEP = 4  # paket "a" berisi frame 0, 4, 8, ...


def extract(src: Path, start: float, end: float, count: int, grade: str, lg: str, sm: str, work: Path) -> int:
    duration = end - start
    for name in ("lg", "sm"):
        (work / name).mkdir(parents=True, exist_ok=True)
    graph = f"[0:v]fps={count}/{duration:.3f},{grade},split=2[a][b];[a]{lg}[lg];[b]{sm}[sm]"
    command = ["ffmpeg", "-v", "error", "-y", "-ss", f"{start}", "-t", f"{duration:.3f}", "-i", str(src), "-filter_complex", graph]
    for name in ("lg", "sm"):
        command += ["-map", f"[{name}]", "-c:v", "libwebp", "-quality", str(QUALITY[name]), "-compression_level", "5", str(work / name / "%03d.webp")]
    subprocess.run(command, check=True)
    return min(len(list((work / "lg").glob("*.webp"))), len(list((work / "sm").glob("*.webp"))), count)


def pack(frames: list[Path], order: list[int], target_stem: str) -> dict:
    blob = bytearray()
    offsets = [0]
    for index in order:
        blob += frames[index].read_bytes()
        offsets.append(len(blob))
    digest = hashlib.sha256(blob).hexdigest()[:8]
    name = f"{target_stem}.{digest}.bin"
    (OUT / name).write_bytes(blob)
    return {"file": name, "frames": order, "offsets": offsets}


def main() -> None:
    source = Path(sys.argv[1])
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.bin"):
        old.unlink()
    manifest: dict = {"step": STEP, "scenes": {}}
    total = {"lg": 0, "sm": 0}
    for scene, file, start, end, count, grade, lg, sm in SCENES:
        with tempfile.TemporaryDirectory() as tmp:
            work = Path(tmp)
            n = extract(source / file, start, end, count, grade, lg[0], sm[0], work)
            entry: dict = {"n": n}
            for name, spec in (("lg", lg), ("sm", sm)):
                frames = sorted((work / name).glob("*.webp"))[:n]
                coarse = list(range(0, n, STEP))
                if coarse[-1] != n - 1:
                    coarse.append(n - 1)
                fine = [i for i in range(n) if i not in coarse]
                entry[name] = {
                    "w": spec[1],
                    "h": spec[2],
                    "a": pack(frames, coarse, f"{scene}-{name}-a"),
                    "b": pack(frames, fine, f"{scene}-{name}-b"),
                }
                total[name] += entry[name]["a"]["offsets"][-1] + entry[name]["b"]["offsets"][-1]
                # Gambar diam untuk sebelum film termuat dan untuk pengunjung yang mematikan animasi.
                poster = OUT / f"{scene}-{name}.webp"
                poster.write_bytes(frames[0 if scene == "hero" else n - 1].read_bytes())
            manifest["scenes"][scene] = entry
            print(scene, n, {k: round((entry[k]["a"]["offsets"][-1] + entry[k]["b"]["offsets"][-1]) / 1024) for k in ("lg", "sm")}, "KB")
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST.write_text(json.dumps(manifest, separators=(",", ":")) + "\n")
    print("total", {k: f"{v / 1048576:.1f} MB" for k, v in total.items()})


if __name__ == "__main__":
    main()
