import pytest

from app.media import UnsafePathError, resolve


def test_resolves_known_folders(tmp_path):
    assert resolve(str(tmp_path), "cutouts/a.png") == (tmp_path / "cutouts" / "a.png").resolve()


@pytest.mark.parametrize("bad", ["../x", "originals/../../x", "backups/a", "originals", "originals/.env", "originals/a/../../b"])
def test_blocks_unsafe_paths(tmp_path, bad):
    with pytest.raises(UnsafePathError):
        resolve(str(tmp_path), bad)
