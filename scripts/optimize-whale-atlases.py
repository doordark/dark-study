"""Downscale and optimize the 11 desktop/in-app whale pet sprite atlases to crisp 144x192 PNG-8.

Preserves exact 1px transparent borders per cell, unique frame hashes per row,
cleans near-transparent RGB/alpha dust, syncs Android debug overlay assets,
and updates whale entries in assets/animation-sources/atlas-metrics.json.
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
WHALE_DIR = ROOT / "assets" / "whale"
DEBUG_OVERLAY_DIR = ROOT / "android" / "app" / "src" / "debug" / "assets" / "whale-overlay"
MAIN_OVERLAY_DIR = ROOT / "android" / "app" / "src" / "main" / "assets" / "whale-overlay"
METRICS_PATH = ROOT / "assets" / "animation-sources" / "atlas-metrics.json"

TARGET_CELL_W = 144
TARGET_CELL_H = 192

SHEETS: list[tuple[str, int, int]] = [
    ("pet-idle-v3.png", 8, 4),
    ("pet-walk-v3.png", 8, 6),
    ("pet-greet-v3.png", 8, 6),
    ("pet-care-v3.png", 8, 8),
    ("pet-rest-v3.png", 8, 9),
    ("pet-danceidol-v3.png", 9, 4),
    ("pet-dancewiggle-v3.png", 9, 4),
    ("pet-dancewaltz-v3.png", 9, 4),
    ("pet-spin-v3.png", 8, 6),
    ("pet-emote-v3.png", 8, 9),
    ("pet-chill-v3.png", 11, 8),
]


def process_sheet(name: str, cols: int, rows: int) -> tuple[int, int, int, int]:
    """Optimize a single sprite sheet to 144x192 per cell and return (old_bytes, new_bytes, w, h)."""
    path = WHALE_DIR / name
    old_bytes = path.stat().st_size
    target_w = cols * TARGET_CELL_W
    target_h = rows * TARGET_CELL_H

    with Image.open(path) as src_im:
        src_rgba = src_im.convert("RGBA")
        src_w, src_h = src_rgba.size

        if (src_w, src_h) == (target_w, target_h) and src_im.mode == "P":
            print(f"[SKIP RESAMPLE] {name}: already {target_w}x{target_h} PNG-8")
        else:
            if src_w % cols != 0 or src_h % rows != 0:
                raise ValueError(f"{name}: size {src_w}x{src_h} not divisible by {cols}x{rows}")
            cw_in = src_w // cols
            ch_in = src_h // rows

            canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
            for r in range(rows):
                for c in range(cols):
                    cell = src_rgba.crop((c * cw_in, r * ch_in, (c + 1) * cw_in, (r + 1) * ch_in))
                    resized = (
                        cell
                        if (cw_in, ch_in) == (TARGET_CELL_W, TARGET_CELL_H)
                        else cell.resize((TARGET_CELL_W, TARGET_CELL_H), Image.Resampling.LANCZOS)
                    )
                    arr = np.array(resized, dtype=np.uint8)
                    # Clean low-alpha dust and zero out RGB under transparent pixels
                    arr[arr[:, :, 3] < 16] = 0
                    # Force clean 1px transparent border on all 4 edges of each cell
                    arr[0, :, :] = 0
                    arr[-1, :, :] = 0
                    arr[:, 0, :] = 0
                    arr[:, -1, :] = 0
                    clean_cell = Image.fromarray(arr, mode="RGBA")
                    canvas.paste(clean_cell, (c * TARGET_CELL_W, r * TARGET_CELL_H))

            quantized = canvas.quantize(
                colors=96,
                method=Image.Quantize.FASTOCTREE,
                dither=Image.Dither.NONE,
            )
            tmp_path = path.with_suffix(".tmp.png")
            quantized.save(tmp_path, format="PNG", optimize=True, compress_level=9)
            os.replace(tmp_path, path)

    verify_sheet(path, cols, rows, target_w, target_h)
    new_bytes = path.stat().st_size
    return old_bytes, new_bytes, target_w, target_h


def verify_sheet(path: Path, cols: int, rows: int, expected_w: int, expected_h: int) -> None:
    """Assert 1px transparent padding, fill/transparency bounds, and unique row hashes."""
    with Image.open(path) as im:
        rgba = im.convert("RGBA")
        if rgba.size != (expected_w, expected_h):
            raise AssertionError(f"{path.name}: expected {expected_w}x{expected_h}, got {rgba.size}")
        arr = np.array(rgba, dtype=np.uint8)
        cw = expected_w // cols
        ch = expected_h // rows
        for r in range(rows):
            row_hashes: set[str] = set()
            for c in range(cols):
                tile = arr[r * ch : (r + 1) * ch, c * cw : (c + 1) * cw]
                alpha = tile[:, :, 3]
                if (
                    np.any(alpha[0, :] != 0)
                    or np.any(alpha[-1, :] != 0)
                    or np.any(alpha[:, 0] != 0)
                    or np.any(alpha[:, -1] != 0)
                ):
                    raise AssertionError(f"{path.name} cell ({r},{c}) has non-zero 1px border")
                opaque = int(np.sum(alpha >= 200))
                transparent = int(np.sum(alpha == 0))
                area = cw * ch
                if opaque <= area * 0.08:
                    raise AssertionError(f"{path.name} cell ({r},{c}) opaque too small: {opaque}/{area}")
                if transparent <= area * 0.15:
                    raise AssertionError(f"{path.name} cell ({r},{c}) transparent too small: {transparent}/{area}")
                row_hashes.add(hashlib.sha256(tile.tobytes()).hexdigest())
            if len(row_hashes) != cols:
                raise AssertionError(f"{path.name} row {r} has duplicate cell hashes ({len(row_hashes)}/{cols})")


def sync_android_debug(name: str) -> None:
    """Copy optimized atlas to Android debug assets and ensure main assets copy is absent."""
    src = WHALE_DIR / name
    DEBUG_OVERLAY_DIR.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src, DEBUG_OVERLAY_DIR / name)
    stale_main = MAIN_OVERLAY_DIR / name
    if stale_main.exists():
        stale_main.unlink()


def update_atlas_metrics(results: dict[str, tuple[int, int, int]]) -> None:
    """Update only whale pet entries in atlas-metrics.json."""
    metrics = json.loads(METRICS_PATH.read_text(encoding="utf-8"))
    for entry in metrics:
        rel_path = entry.get("path", "")
        if rel_path.startswith("assets/whale/"):
            name = Path(rel_path).name
            if name in results:
                w, h, b = results[name]
                entry["width"] = w
                entry["height"] = h
                entry["bytes"] = b
                entry["rgbaMiB"] = round((w * h * 4) / (1024 * 1024), 4)
    METRICS_PATH.write_text(json.dumps(metrics, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    total_old = 0
    total_new = 0
    results: dict[str, tuple[int, int, int]] = {}

    for name, cols, rows in SHEETS:
        old_b, new_b, w, h = process_sheet(name, cols, rows)
        sync_android_debug(name)
        total_old += old_b
        total_new += new_b
        results[name] = (w, h, new_b)
        pct = (new_b / old_b - 1.0) * 100.0
        print(f"OK {name:18s} {w}x{h} | {old_b/1024:6.1f} KB -> {new_b/1024:6.1f} KB ({pct:+5.1f}%)")

    update_atlas_metrics(results)
    total_pct = (total_new / total_old - 1.0) * 100.0
    print(f"TOTAL: {total_old/1024:.1f} KB -> {total_new/1024:.1f} KB ({total_pct:+.1f}%)")


if __name__ == "__main__":
    main()
