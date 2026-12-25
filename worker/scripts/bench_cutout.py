"""Compare background-removal models on your own photos.

Usage (inside the worker container):
  python -m scripts.bench_cutout /media/candidates/bench-in isnet-general-use birefnet-general-lite

Each model runs in its own process so peak memory is measured separately.
Cut-outs are written to /media/candidates/bench-out/<model>/ for side-by-side viewing.
"""

from __future__ import annotations

import json
import resource
import subprocess
import sys
import time
from pathlib import Path


def run_one(model: str, folder: str) -> None:
    from PIL import Image, ImageOps
    from rembg import new_session, remove

    out = Path("/media/candidates/bench-out") / model
    out.mkdir(parents=True, exist_ok=True)
    t0 = time.monotonic()
    session = new_session(model, providers=["CPUExecutionProvider"])
    load_s = time.monotonic() - t0
    times = []
    for path in sorted(Path(folder).iterdir()):
        if path.suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp"}:
            continue
        with Image.open(path) as im:
            img = ImageOps.exif_transpose(im).convert("RGB")
        img.thumbnail((2048, 2048))
        t = time.monotonic()
        remove(img, session=session).save(out / f"{path.stem}.png")
        times.append(round(time.monotonic() - t, 2))
    peak_mb = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024
    print(json.dumps({"model": model, "load_s": round(load_s, 1), "per_image_s": times, "peak_mb": round(peak_mb)}))


def main() -> None:
    folder, *models = sys.argv[1:]
    for model in models:
        proc = subprocess.run([sys.executable, "-m", "scripts.bench_cutout", "--one", model, folder], capture_output=True, text=True)
        line = proc.stdout.strip().splitlines()[-1] if proc.stdout.strip() else ""
        if proc.returncode != 0:
            killed = proc.returncode in (-9, 137)
            reason = "killed, likely out of memory" if killed else f"exit {proc.returncode}"
            print(json.dumps({"model": model, "error": reason, "stderr": proc.stderr[-300:]}))
        else:
            print(line)


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--one":
        run_one(sys.argv[2], sys.argv[3])
    else:
        main()
