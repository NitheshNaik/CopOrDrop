"""Background removal: original photo -> transparent PNG cut-out."""

from __future__ import annotations

import io
from typing import Any, Callable

import numpy as np
from PIL import Image, ImageOps

from ..media import atomic_write, resolve

MIN_FOREGROUND = 0.02


class CutoutError(RuntimeError):
    pass


def load_upright(path) -> Image.Image:
    with Image.open(path) as im:
        im = ImageOps.exif_transpose(im)  # phone photos are often rotated via EXIF
        return im.convert("RGB")


def run_cutout(
    job_input: dict[str, Any],
    model: str,
    *,
    media_dir: str,
    max_side: int,
    remove: Callable[[Image.Image, str], Image.Image],
) -> dict[str, Any]:
    src = resolve(media_dir, str(job_input["image_path"]))
    dst = resolve(media_dir, str(job_input["output_path"]))
    if not dst.parts[-2] == "cutouts":
        raise CutoutError("output must be in cutouts/")
    if not src.is_file():
        raise CutoutError("original photo is missing")

    image = load_upright(src)
    image.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    rgba = remove(image, model).convert("RGBA")

    alpha = np.asarray(rgba.getchannel("A"))
    foreground = float((alpha >= 128).mean())
    if foreground < MIN_FOREGROUND:
        raise CutoutError("no garment found in the photo")

    buf = io.BytesIO()
    rgba.save(buf, format="PNG", optimize=True)
    atomic_write(dst, buf.getvalue())
    return {
        "cutout_path": str(job_input["output_path"]),
        "width": rgba.width,
        "height": rgba.height,
        "foreground_ratio": round(foreground, 4),
    }


def firm_mask(soft: np.ndarray, firm: Callable[[np.ndarray], np.ndarray]) -> np.ndarray:
    """Keep the soft mask's smooth edges but fill in fabric the model was unsure about.

    ISNet turns dark, low-contrast fabric (e.g. brown corduroy on a wood floor) partly
    see-through (alpha roughly 130–230). A firmed-up (morphological + threshold) copy of the same mask is solid
    there but jagged at the edges; taking the more solid of the two per pixel keeps both
    strengths. Costs one extra filter pass, not a second model run.
    """
    return np.maximum(soft, firm(soft)).astype(np.uint8)


def rembg_remover(sessions) -> Callable[[Image.Image, str], Image.Image]:
    def remove(image: Image.Image, model: str) -> Image.Image:
        from rembg import remove as rembg_remove
        from rembg.bg import post_process

        soft = np.asarray(rembg_remove(image, session=sessions.get(model), only_mask=True).convert("L"))
        rgba = image.convert("RGBA")
        rgba.putalpha(Image.fromarray(firm_mask(soft, post_process)))
        return rgba

    return remove
