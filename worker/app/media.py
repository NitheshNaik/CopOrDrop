"""Safe media paths: only known folders, no traversal (mirrors src/lib/media/paths.ts)."""

import os
import re
from pathlib import Path

FOLDERS = {"originals", "cutouts", "references", "candidates"}
_SEGMENT = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")


class UnsafePathError(ValueError):
    pass


def resolve(media_dir: str, relative: str) -> Path:
    parts = relative.split("/")
    if len(parts) < 2 or parts[0] not in FOLDERS or not all(_SEGMENT.match(p) and p not in {".", ".."} for p in parts):
        raise UnsafePathError("unsafe media path")
    root = Path(media_dir).resolve()
    path = root.joinpath(*parts).resolve()
    if root not in path.parents:
        raise UnsafePathError("unsafe media path")
    return path


def atomic_write(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)
