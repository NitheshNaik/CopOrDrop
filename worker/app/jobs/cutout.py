"""Background removal: original photo -> transparent PNG cut-out."""

from __future__ import annotations

import io
from typing import Any, Callable

import numpy as np
from PIL import Image, ImageFilter, ImageOps

from ..media import atomic_write, resolve

MIN_FOREGROUND = 0.02

# ---- Garment only: take the wearer out of a worn photo ------------------------------------
# u2net_cloth_seg labels worn clothing as upper body, lower body or full body (dresses,
# long kurtas). The general cut-out keeps the whole person; intersecting it with the
# garment's clothing mask keeps the clean cut-out edges but drops skin, hair and the
# clothes that aren't this item.
CLOTH_MODEL = "u2net_cloth_seg"
CLOTH_PARTS = ("upper", "lower", "full")
# Which clothing labels make up each garment kind (sent by the app as job input "garment").
GARMENT_PARTS: dict[str, tuple[str, ...]] = {
    "upper": ("upper",),
    "lower": ("lower",),
    "long_top": ("upper", "full"),  # kurtas: a long kurta often reads as full-body
    "any": CLOTH_PARTS,  # dupattas drape across everything
}
# Below this share of the cut-out, the clothing model found no worn garment (flat lay,
# hanger, odd angle): keep the plain cut-out rather than shred it.
MIN_GARMENT_SHARE = 0.15
# Below this share of non-garment pixels there's no wearer to remove.
MIN_WEARER_SHARE = 0.08
# Specks of "garment" smaller than this share of the garment are dropped.
MIN_PIECE_SHARE = 0.01
# ---- Already cut out: uploads with their own transparency ----------------------------------
# A photo with at least this share of clear pixels was cut out before it was uploaded. Its own
# edges are kept: the models would only punch holes in pale or checked cloth.
MIN_CLEAR_SHARE = 0.05
# On such an upload the clothing model must find this much non-garment before anything is
# removed: a real wearer is most of the figure, a misread flat lay only loses patches (~15%).
MIN_WEARER_SHARE_CUT = 0.3
# ---- Tight crop: every cut-out is cropped to the garment ----------------------------------
# Background removal keeps the photo's whole frame, so a shoe shot from a metre away would be a
# small shoe inside a big transparent canvas. Every cut-out is cropped to what's left.
# Transparent margin kept around the garment, as a share of its longer side.
CROP_PAD = 0.01
# A row or column counts as garment only if this share of it is solid: a stray speck or a
# corner watermark can't stretch the crop.
MIN_LINE_SHARE = 0.02


class CutoutError(RuntimeError):
    pass


def load_upright_rgba(path) -> Image.Image:
    with Image.open(path) as im:
        im = ImageOps.exif_transpose(im)  # phone photos are often rotated via EXIF
        return im.convert("RGBA")


def on_white(rgba: Image.Image) -> Image.Image:
    """Flatten onto white. A plain convert("RGB") exposes the black hidden under clear pixels."""
    canvas = Image.new("RGB", rgba.size, (255, 255, 255))
    canvas.paste(rgba, mask=rgba.getchannel("A"))
    return canvas


def load_upright(path) -> Image.Image:
    return on_white(load_upright_rgba(path))


def own_alpha(rgba: Image.Image) -> np.ndarray | None:
    """The upload's own transparency without stray specks, or None if it isn't already cut out."""
    from scipy import ndimage

    alpha = np.asarray(rgba.getchannel("A"))
    if (alpha < 16).mean() < MIN_CLEAR_SHARE:
        return None
    pieces, count = ndimage.label(alpha >= 16)
    if count == 0:
        return None
    sizes = np.bincount(pieces.ravel())
    sizes[0] = 0  # the clear background
    keep = sizes >= max(1, MIN_PIECE_SHARE * sizes.max())
    return np.where(keep[pieces], alpha, 0).astype(np.uint8)


ClothSegmenter = Callable[[Image.Image], dict[str, np.ndarray]]


def garment_alpha(
    alpha: np.ndarray, parts: dict[str, np.ndarray], garment: str, min_wearer_share: float = MIN_WEARER_SHARE
) -> np.ndarray | None:
    """The cut-out's alpha restricted to the garment, or None to keep the plain cut-out.

    `parts` maps "upper" / "lower" / "full" to 0–255 masks the size of `alpha`.
    """
    from scipy import ndimage

    labels = GARMENT_PARTS.get(garment)
    if not labels:
        return None
    fg = alpha >= 128
    n_fg = int(fg.sum())
    if n_fg == 0:
        return None
    cloth = np.zeros(alpha.shape, dtype=bool)
    for label in labels:
        cloth |= parts[label] >= 128
    garment_px = fg & cloth
    garment_share = garment_px.sum() / n_fg
    if garment_share < MIN_GARMENT_SHARE or 1 - garment_share < min_wearer_share:
        return None

    # Drop stray specks (a patch of similar colour elsewhere), keep every real piece.
    pieces, count = ndimage.label(cloth)
    if count > 1:
        sizes = ndimage.sum(garment_px, pieces, index=range(1, count + 1))
        keep = [i + 1 for i, size in enumerate(sizes) if size >= MIN_PIECE_SHARE * garment_px.sum()]
        cloth = np.isin(pieces, keep)

    # The clothing mask is coarse (768 px model): soften it slightly, then let the general
    # cut-out's finer edge win wherever it is the tighter of the two.
    radius = max(1.0, max(alpha.shape) / 768)
    soft = np.asarray(Image.fromarray((cloth * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(radius)))
    return np.minimum(alpha, soft).astype(np.uint8)


def clear_hidden(rgba: Image.Image, alpha: np.ndarray) -> Image.Image:
    """Blank fully transparent pixels: the background stays out of the file (smaller PNGs)."""
    px = np.asarray(rgba).copy()
    px[alpha == 0] = 0
    return Image.fromarray(px, "RGBA")


def content_box(alpha: np.ndarray, line_share: float = MIN_LINE_SHARE) -> tuple[int, int, int, int] | None:
    """(left, top, right, bottom) of the garment, ignoring rows/columns with only a few solid pixels."""
    solid = alpha >= 16
    height, width = solid.shape
    rows = np.flatnonzero(solid.sum(axis=1) >= max(1, round(width * line_share)))
    cols = np.flatnonzero(solid.sum(axis=0) >= max(1, round(height * line_share)))
    if rows.size == 0 or cols.size == 0:
        return None
    return int(cols[0]), int(rows[0]), int(cols[-1]) + 1, int(rows[-1]) + 1


def crop_to_content(rgba: Image.Image, pad: float = CROP_PAD) -> Image.Image:
    """Crop to the garment plus a small transparent margin."""
    box = content_box(np.asarray(rgba.getchannel("A")))
    if not box:
        return rgba
    left, top, right, bottom = box
    margin = round(max(right - left, bottom - top) * pad)
    return rgba.crop((max(0, left - margin), max(0, top - margin), min(rgba.width, right + margin), min(rgba.height, bottom + margin)))


def run_cutout(
    job_input: dict[str, Any],
    model: str,
    *,
    media_dir: str,
    max_side: int,
    remove: Callable[[Image.Image, str], Image.Image],
    segment_cloth: ClothSegmenter | None = None,
) -> dict[str, Any]:
    src = resolve(media_dir, str(job_input["image_path"]))
    dst = resolve(media_dir, str(job_input["output_path"]))
    if not dst.parts[-2] == "cutouts":
        raise CutoutError("output must be in cutouts/")
    if not src.is_file():
        raise CutoutError("original photo is missing")

    upload = load_upright_rgba(src)
    upload.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    image = on_white(upload)
    alpha = own_alpha(upload)
    if alpha is None:
        rgba = remove(image, model).convert("RGBA")
    else:
        rgba = upload
        rgba.putalpha(Image.fromarray(alpha))

    garment = job_input.get("garment")
    garment_only = False
    if isinstance(garment, str) and garment in GARMENT_PARTS and segment_cloth is not None:
        restricted = garment_alpha(np.asarray(rgba.getchannel("A")), segment_cloth(image), garment, MIN_WEARER_SHARE if alpha is None else MIN_WEARER_SHARE_CUT)
        if restricted is not None:
            rgba.putalpha(Image.fromarray(restricted))
            garment_only = True

    # Share of the whole photo that is garment: judged before cropping, so the check means the same.
    foreground = float((np.asarray(rgba.getchannel("A")) >= 128).mean())
    if foreground < MIN_FOREGROUND:
        raise CutoutError("no garment found in the photo")
    rgba = crop_to_content(rgba)
    rgba = clear_hidden(rgba, np.asarray(rgba.getchannel("A")))

    buf = io.BytesIO()
    rgba.save(buf, format="PNG", optimize=True)
    atomic_write(dst, buf.getvalue())
    return {
        "cutout_path": str(job_input["output_path"]),
        "width": rgba.width,
        "height": rgba.height,
        "foreground_ratio": round(foreground, 4),
        "garment_only": garment_only,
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


def rembg_cloth_segmenter(sessions) -> ClothSegmenter:
    """Upper / lower / full clothing masks from u2net_cloth_seg, one model run."""

    def segment(image: Image.Image) -> dict[str, np.ndarray]:
        masks = sessions.get(CLOTH_MODEL).predict(image)
        return {part: np.asarray(m.convert("L")) for part, m in zip(CLOTH_PARTS, masks)}

    return segment
