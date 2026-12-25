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
    assert result == {"cutout_path": "cutouts/abc.png", "width": 300, "height": 200, "foreground_ratio": 0.5}
    with Image.open(tmp_path / "cutouts" / "abc.png") as out:
        assert out.mode == "RGBA"


def test_applies_exif_rotation_and_downscales(tmp_path):
    write_jpeg(tmp_path / "originals" / "rot.jpg", size=(400, 100), orientation=6)  # rotate 90°
    result = run_cutout(
        {"image_path": "originals/rot.jpg", "output_path": "cutouts/rot.png"},
        "m",
        media_dir=str(tmp_path),
        max_side=200,
        remove=fake_remove(0.8),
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
