import io

import numpy as np
import pytest
from PIL import Image

from app.jobs.cutout import CutoutError, run_cutout
from app.media import UnsafePathError


def fake_remove(foreground: float):
    """Pretend background removal: keep a centred box covering `foreground` of the image."""

    def remove(image: Image.Image, model: str) -> Image.Image:
        rgba = image.convert("RGBA")
        alpha = np.zeros((rgba.height, rgba.width), dtype=np.uint8)
        h = int(rgba.height * foreground)
        alpha[:h, :] = 255
        rgba.putalpha(Image.fromarray(alpha))
        return rgba

    return remove


def write_jpeg(path, size=(300, 200), orientation=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    img = Image.new("RGB", size, (120, 40, 40))
    exif = Image.Exif()
    if orientation:
        exif[0x0112] = orientation
    img.save(path, format="JPEG", exif=exif)


def test_writes_png_cutout_and_reports_foreground(tmp_path):
    write_jpeg(tmp_path / "originals" / "abc.jpg")
    result = run_cutout(
        {"image_path": "originals/abc.jpg", "output_path": "cutouts/abc.png"},
        "isnet-general-use",
        media_dir=str(tmp_path),
        max_side=2048,
        remove=fake_remove(0.5),
    )
    # Cropped to the kept top half plus a 1% margin; foreground is measured on the whole photo.
    assert result == {"cutout_path": "cutouts/abc.png", "width": 300, "height": 103, "foreground_ratio": 0.5, "garment_only": False}
    with Image.open(tmp_path / "cutouts" / "abc.png") as out:
        assert out.mode == "RGBA"


def test_applies_exif_rotation_and_downscales(tmp_path):
    write_jpeg(tmp_path / "originals" / "rot.jpg", size=(400, 100), orientation=6)  # rotate 90°
    result = run_cutout(
        {"image_path": "originals/rot.jpg", "output_path": "cutouts/rot.png"},
        "m",
        media_dir=str(tmp_path),
        max_side=200,
        remove=fake_remove(1.0),  # keep everything, so no crop: size shows rotation + downscale only
    )
    assert (result["width"], result["height"]) == (50, 200)


def test_rejects_empty_cutouts(tmp_path):
    write_jpeg(tmp_path / "originals" / "x.jpg")
    with pytest.raises(CutoutError, match="no garment"):
        run_cutout(
            {"image_path": "originals/x.jpg", "output_path": "cutouts/x.png"},
            "m",
            media_dir=str(tmp_path),
            max_side=2048,
            remove=fake_remove(0.0),
        )
    assert not (tmp_path / "cutouts" / "x.png").exists()


def test_missing_original_and_unsafe_paths(tmp_path):
    with pytest.raises(CutoutError, match="missing"):
        run_cutout({"image_path": "originals/nope.jpg", "output_path": "cutouts/n.png"}, "m", media_dir=str(tmp_path), max_side=10, remove=fake_remove(1))
    with pytest.raises(UnsafePathError):
        run_cutout({"image_path": "../etc/passwd", "output_path": "cutouts/n.png"}, "m", media_dir=str(tmp_path), max_side=10, remove=fake_remove(1))
    write_jpeg(tmp_path / "originals" / "y.jpg")
    with pytest.raises(CutoutError, match="cutouts"):
        run_cutout({"image_path": "originals/y.jpg", "output_path": "originals/y2.png"}, "m", media_dir=str(tmp_path), max_side=10, remove=fake_remove(1))


def test_firm_mask_fills_unsure_fabric_but_keeps_soft_edges():
    from app.jobs.cutout import firm_mask

    soft = np.array([[0, 40, 255], [0, 120, 200]], dtype=np.uint8)
    # Pretend firming made the unsure middle solid but cut the soft edge pixel.
    firmed = np.array([[0, 0, 255], [0, 255, 255]], dtype=np.uint8)
    out = firm_mask(soft, lambda m: firmed)
    assert out.tolist() == [[0, 40, 255], [0, 255, 255]]
    assert out.dtype == np.uint8


def test_rembg_firm_mask_on_real_post_process():
    from rembg.bg import post_process

    from app.jobs.cutout import firm_mask

    soft = np.zeros((40, 40), dtype=np.uint8)
    soft[5:35, 5:35] = 255
    soft[15:25, 15:25] = 170  # a partly see-through patch inside the garment
    soft[36:39, 36:39] = 60  # faint noise outside it
    out = firm_mask(soft, post_process)
    assert out[20, 20] == 255  # filled in
    assert out[0, 0] == 0  # background stays clear
    assert out[37, 37] == 60  # faint areas are never made more solid than ISNet said


# ---- garment only --------------------------------------------------------------------------

from app.jobs.cutout import content_box, crop_to_content, garment_alpha  # noqa: E402


def person_with_shirt(h=200, w=100):
    """Whole-person cut-out (alpha) with a shirt band in rows 60–120 and trousers 120–200."""
    alpha = np.zeros((h, w), dtype=np.uint8)
    alpha[10:200, 30:70] = 255  # head to toe
    upper = np.zeros_like(alpha)
    upper[60:120, 20:80] = 255  # clothing mask is a little wider than the body cut-out
    lower = np.zeros_like(alpha)
    lower[120:200, 30:70] = 255
    return alpha, {"upper": upper, "lower": lower, "full": np.zeros_like(alpha)}


def test_garment_alpha_keeps_only_the_shirt():
    alpha, parts = person_with_shirt()
    out = garment_alpha(alpha, parts, "upper")
    assert out is not None
    assert out[30, 50] == 0  # head gone
    assert out[160, 50] == 0  # trousers gone
    assert out[90, 50] == 255  # shirt kept
    assert out[90, 25] == 0  # never wider than the original cut-out


def test_garment_alpha_unions_parts_for_long_kurtas():
    alpha, parts = person_with_shirt()
    parts["full"][120:160, 30:70] = 255  # the kurta's long hem reads as "full"
    out = garment_alpha(alpha, parts, "long_top")
    assert out[140, 50] == 255 and out[190, 50] == 0


def test_garment_alpha_keeps_plain_cutout_without_a_wearer_or_a_garment():
    alpha, parts = person_with_shirt()
    nothing = {k: np.zeros_like(alpha) for k in parts}
    assert garment_alpha(alpha, nothing, "upper") is None  # flat lay the model didn't read
    everything = {k: np.full_like(alpha, 255) for k in parts}
    assert garment_alpha(alpha, everything, "upper") is None  # no wearer to remove
    assert garment_alpha(alpha, parts, "socks") is None


def test_garment_alpha_drops_specks():
    alpha, parts = person_with_shirt()
    parts["upper"][15:16, 45:46] = 255  # a one-pixel "shirt" on the forehead
    out = garment_alpha(alpha, parts, "upper")
    assert out[15, 45] == 0


def test_crop_to_content_keeps_a_small_margin():
    rgba = Image.new("RGBA", (200, 200), (0, 0, 0, 0))
    rgba.paste((10, 20, 30, 255), (50, 60, 150, 160))
    out = crop_to_content(rgba, pad=0.1)
    assert out.size == (120, 120)


def test_run_cutout_garment_mode_removes_wearer_and_crops(tmp_path):
    write_jpeg(tmp_path / "originals" / "worn.jpg", size=(100, 200))
    alpha, parts = person_with_shirt()

    def remove(image, model):
        rgba = image.convert("RGBA")
        rgba.putalpha(Image.fromarray(alpha))
        return rgba

    result = run_cutout(
        {"image_path": "originals/worn.jpg", "output_path": "cutouts/worn.png", "garment": "upper"},
        "isnet-general-use",
        media_dir=str(tmp_path),
        max_side=2048,
        remove=remove,
        segment_cloth=lambda image: parts,
    )
    assert result["garment_only"] is True
    assert result["height"] < 100  # cropped to the shirt band, not the whole person


def test_run_cutout_ignores_garment_without_segmenter(tmp_path):
    write_jpeg(tmp_path / "originals" / "a.jpg")
    result = run_cutout(
        {"image_path": "originals/a.jpg", "output_path": "cutouts/a.png", "garment": "upper"},
        "m",
        media_dir=str(tmp_path),
        max_side=2048,
        remove=fake_remove(0.5),
    )
    assert result["garment_only"] is False


def test_transparent_pixels_are_blanked(tmp_path):
    write_jpeg(tmp_path / "originals" / "b.jpg")
    run_cutout({"image_path": "originals/b.jpg", "output_path": "cutouts/b.png"}, "m", media_dir=str(tmp_path), max_side=2048, remove=fake_remove(0.5))
    with Image.open(tmp_path / "cutouts" / "b.png") as out:
        assert out.size == (300, 103)  # kept top half + a 3 px transparent margin below it
        assert out.getpixel((0, 102)) == (0, 0, 0, 0)
        assert out.getpixel((0, 0))[3] == 255


def test_content_box_ignores_specks_and_watermarks():
    alpha = np.zeros((200, 200), dtype=np.uint8)
    alpha[60:140, 50:150] = 255
    alpha[190:193, 190:193] = 255  # a corner sparkle
    assert content_box(alpha) == (50, 60, 150, 140)
    assert content_box(np.zeros((10, 10), dtype=np.uint8)) is None


def test_every_cutout_is_cropped_tightly(tmp_path):
    """A shoe in the middle of a wide photo comes out as just the shoe, not the whole frame."""
    write_jpeg(tmp_path / "originals" / "shoe.jpg", size=(400, 300))

    def remove(image, model):
        rgba = image.convert("RGBA")
        alpha = np.zeros((rgba.height, rgba.width), dtype=np.uint8)
        alpha[120:180, 100:300] = 255  # the shoe: 200 x 60 in a 400 x 300 photo
        rgba.putalpha(Image.fromarray(alpha))
        return rgba

    result = run_cutout(
        {"image_path": "originals/shoe.jpg", "output_path": "cutouts/shoe.png"},
        "m",
        media_dir=str(tmp_path),
        max_side=2048,
        remove=remove,
    )
    assert (result["width"], result["height"]) == (204, 64)  # shoe + 2 px margin each side
    assert result["foreground_ratio"] == 0.1


# ---- Uploads that are already cut out ------------------------------------------------------


def never_remove(image, model):
    raise AssertionError("an upload that is already cut out must not go through background removal")


def write_transparent(path, box=(50, 40, 150, 260), size=(200, 300), speck=None):
    """A beige garment on clear pixels whose hidden colour is black, as image editors save them."""
    path.parent.mkdir(parents=True, exist_ok=True)
    px = np.zeros((size[1], size[0], 4), dtype=np.uint8)
    left, top, right, bottom = box
    px[top:bottom, left:right] = (220, 210, 190, 255)
    if speck:
        x, y = speck
        px[y : y + 4, x : x + 4] = (255, 255, 255, 255)
    Image.fromarray(px, "RGBA").save(path, format="WEBP", lossless=True, exact=True)


def test_transparent_upload_keeps_its_own_edges_without_black(tmp_path):
    write_transparent(tmp_path / "originals" / "t.webp", speck=(140, 270))
    result = run_cutout(
        {"image_path": "originals/t.webp", "output_path": "cutouts/t.png"}, "m", media_dir=str(tmp_path), max_side=2048, remove=never_remove
    )
    with Image.open(tmp_path / "cutouts" / "t.png") as out:
        px = np.asarray(out)
    solid = px[px[..., 3] > 0]
    assert len(solid) == 100 * 220  # the garment only: no background, no watermark speck
    assert solid[:, :3].min() >= 190  # nothing black came through
    assert result["garment_only"] is False


@pytest.mark.parametrize(("cloth_rows", "garment_only"), [(0.85, False), (0.4, True)])
def test_transparent_upload_only_loses_a_real_wearer(tmp_path, cloth_rows, garment_only):
    write_transparent(tmp_path / "originals" / "w.webp")

    def segment(image):
        upper = np.zeros((image.height, image.width), dtype=np.uint8)
        upper[40 : 40 + round(220 * cloth_rows), :] = 255
        return {"upper": upper, "lower": np.zeros_like(upper), "full": np.zeros_like(upper)}

    result = run_cutout(
        {"image_path": "originals/w.webp", "output_path": "cutouts/w.png", "garment": "upper"},
        "m", media_dir=str(tmp_path), max_side=2048, remove=never_remove, segment_cloth=segment,
    )
    assert result["garment_only"] is garment_only


def test_nearly_opaque_upload_still_has_its_background_removed_on_white(tmp_path):
    write_transparent(tmp_path / "originals" / "r.webp", box=(0, 0, 200, 297))  # 1% clear
    seen = []

    def remove(image, model):
        seen.append(image.getpixel((100, 299)))
        return fake_remove(0.5)(image, model)

    run_cutout({"image_path": "originals/r.webp", "output_path": "cutouts/r.png"}, "m", media_dir=str(tmp_path), max_side=2048, remove=remove)
    assert seen == [(255, 255, 255)]
