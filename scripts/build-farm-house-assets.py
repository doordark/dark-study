"""Build and optimize all Stardew-style multi-room farm-house assets.

Outputs to assets/images/farm-house/:
- house-floorplan-day.webp (1920x1280 WebP)
- house-floorplan-night.webp (1920x1280 WebP, pixel-aligned with day)
- photo-yujie.webp, photo-xiaoba.webp, photo-weigang.webp (720px WebP, ~24-30 KB each)
- yujie-clutter-clothes.png (5x1 PNG-8 indexed, 1px transparent cell border)
- house-photo-frames.png (3x1 PNG-8 indexed, transparent center windows)
- house-dynamic-props.png (5x3 PNG-8 indexed)
- house-furniture-fg.png (4x2 PNG-8 indexed)
- house-actors-sit.png (8x6 PNG-8 indexed)
- house-actors-eat.png (8x6 PNG-8 indexed)
- house-actors-specialty.png (8x6 PNG-8 indexed)
- house-actors-sleep.png (8x5 PNG-8 indexed)
- house-chicken-nap.png (8x1 PNG-8 indexed)
- house-layout-calibration.json (exact 480x320 logical rects & atlas metadata)
"""

from __future__ import annotations

import hashlib
import json
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageOps
from scipy.ndimage import binary_dilation, label

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "images" / "farm-house"
BRAIN_DIR = Path(r"C:\Users\door\.gemini\antigravity\brain\8599e9d2-84ad-402e-86f0-128f5e302f63")
UPLOADED_DIR = BRAIN_DIR / ".user_uploaded"

RAW_SOURCES = {
    "floorplan_day": BRAIN_DIR / "floorplan_day_final_1796440120617.jpg",
    "floorplan_night": BRAIN_DIR / "floorplan_night_final_1796440202456.jpg",
    "clutter_frames": BRAIN_DIR / "clutter_and_frames_ortho_1796440088589.jpg",
    "dynamic_props": BRAIN_DIR / "dynamic_props_1796440049730.jpg",
    "furniture_fg": BRAIN_DIR / "foreground_occlusion_props_clean_1796440228896.jpg",
    "sit_part1": BRAIN_DIR / "sit_part1_1796440053550.jpg",
    "sit_part2": BRAIN_DIR / "sit_part2_1796440076225.jpg",
    "eat_part1": BRAIN_DIR / "eat_part1_1796440056444.jpg",
    "eat_part2": BRAIN_DIR / "eat_part2_final_1796440118385.jpg",
    "specialty_part1": BRAIN_DIR / "farm_people_family_home_actions_v1_1796440205523.jpg",
    "specialty_part2": BRAIN_DIR / "family_activity_sheet_yujie_weigang_1796440200753.jpg",
    "sleep_part1": BRAIN_DIR / "farm_people_family_sleep_v2_1796440224790.jpg",
    "sleep_part2": BRAIN_DIR / "farm_people_family_sleep_v2_1796440231665.jpg",
    "chicken_nap": BRAIN_DIR / "chicken_nap_spritesheet_8x1_1796440199987.jpg",
    "yujie_hero_fix": BRAIN_DIR / "yujie_hero_tv_eat_spritesheet_v3_1796440266673.jpg",
}


def is_white_bg(rgb: np.ndarray, thresh: int = 232, chroma: int = 26) -> np.ndarray:
    cmin = rgb.min(axis=2)
    cmax = rgb.max(axis=2)
    return (cmin >= thresh) & ((cmax - cmin) <= chroma)


def matte_white_exterior(rgb: np.ndarray, thresh: int = 232, chroma: int = 26, punch_inner_holes: bool = False) -> np.ndarray:
    """Flood-fill exterior white background so interior white clothes/eyes/pillows stay opaque."""
    h, w = rgb.shape[:2]
    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = rgb
    rgba[:, :, 3] = 255

    cand = is_white_bg(rgb, thresh=thresh, chroma=chroma)
    vis = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()

    for x in range(w):
        if cand[0, x]:
            vis[0, x] = True
            q.append((0, x))
        if cand[h - 1, x] and not vis[h - 1, x]:
            vis[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if cand[y, 0] and not vis[y, 0]:
            vis[y, 0] = True
            q.append((y, 0))
        if cand[y, w - 1] and not vis[y, w - 1]:
            vis[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not vis[ny, nx] and cand[ny, nx]:
                vis[ny, nx] = True
                q.append((ny, nx))

    if punch_inner_holes:
        # Punch large pure-white enclosed rectangular windows (e.g. inside photo frames).
        interior_white = cand & (~vis)
        labeled, num = label(interior_white)
        for idx in range(1, num + 1):
            area = int((labeled == idx).sum())
            if area > 400:
                vis |= (labeled == idx)

    rgba[vis, 3] = 0
    rgba[vis, :3] = 0

    # Soft defringe 1px border adjacent to transparent background
    fg = ~vis
    edge = binary_dilation(vis, iterations=1) & fg
    lum = rgb.mean(axis=2)
    sat = rgb.max(axis=2).astype(np.int16) - rgb.min(axis=2).astype(np.int16)
    fringe = edge & (lum > 205) & (sat < 28)
    rgba[fringe, 3] = 0
    rgba[fringe, :3] = 0
    return rgba


def keep_main_component(rgba: np.ndarray, min_area_ratio: float = 0.05) -> np.ndarray:
    """Drop tiny stray edge fragments from neighboring sprite cells."""
    alpha_mask = rgba[:, :, 3] > 0
    if not alpha_mask.any():
        return rgba
    labeled, num = label(binary_dilation(alpha_mask, iterations=1))
    if num <= 1:
        return rgba
    counts = [(int((labeled == i).sum()), i) for i in range(1, num + 1)]
    counts.sort(reverse=True)
    max_area = counts[0][0]
    h, w = rgba.shape[:2]
    cx_img = w / 2.0
    keep = np.zeros((h, w), dtype=bool)
    for area, idx in counts:
        comp = labeled == idx
        ys, xs = np.where(comp)
        comp_cx = float(xs.mean())
        # Keep components that are substantial or close to the cell center
        if area >= max_area * min_area_ratio and abs(comp_cx - cx_img) < w * 0.44:
            keep |= comp
    out = rgba.copy()
    drop = ~keep
    out[drop] = 0
    return out


def split_row_seam(strip_rgb: np.ndarray, cols: int) -> list[np.ndarray]:
    """Split a horizontal sprite strip into `cols` frames using 2D DP seam carving (zero neighbor bleed)."""
    h, w = strip_rgb.shape[:2]
    fg = ~is_white_bg(strip_rgb, thresh=232, chroma=26)
    lum = strip_rgb.mean(axis=2)
    col_cost = fg.sum(axis=0).astype(np.float32)

    seams: list[np.ndarray] = [np.zeros(h, dtype=np.int32)]
    for c in range(1, cols):
        mid = int(round(c * w / cols))
        lo = max(1, mid - int(w / cols * 0.22))
        hi = min(w - 1, mid + int(w / cols * 0.22))
        window = col_cost[lo:hi]
        best_rel = int(np.argmin(window))
        if window[best_rel] == 0:
            zeros = np.where(window == 0)[0]
            best_rel = int(zeros[np.argmin(np.abs((lo + zeros) - mid))])
            seams.append(np.full(h, lo + best_rel, dtype=np.int32))
        else:
            # 2D DP seam carving through bright white valleys between wide hat brims / props
            sub_fg = fg[:, lo:hi]
            sub_lum = lum[:, lo:hi]
            sw = hi - lo
            cost = np.where(sub_fg, 1200.0 + (255.0 - sub_lum) * 12.0, 0.0)
            # Small quadratic bias toward mid so white gaps cut smoothly down the center
            xs_grid = np.arange(sw, dtype=np.float32) + lo
            cost += ((xs_grid - mid) ** 2) * 0.015
            dp = np.zeros_like(cost)
            back = np.zeros((h, sw), dtype=np.int32)
            dp[0] = cost[0]
            for y in range(1, h):
                for x in range(sw):
                    x0 = max(0, x - 1)
                    x1 = min(sw, x + 2)
                    prev_idx = x0 + int(np.argmin(dp[y - 1, x0:x1]))
                    dp[y, x] = cost[y, x] + dp[y - 1, prev_idx]
                    back[y, x] = prev_idx
            seam = np.zeros(h, dtype=np.int32)
            seam[-1] = int(np.argmin(dp[-1]))
            for y in range(h - 2, -1, -1):
                seam[y] = back[y + 1, seam[y + 1]]
            seams.append(seam + lo)
    seams.append(np.full(h, w, dtype=np.int32))

    cells: list[np.ndarray] = []
    yy = np.arange(h)[:, None]
    for c in range(cols):
        left_s = seams[c]
        right_s = seams[c + 1]
        x0 = int(left_s.min())
        x1 = int(right_s.max())
        sub = strip_rgb[:, x0:x1].copy()
        sub_w = x1 - x0
        xx = np.arange(sub_w)[None, :] + x0
        outside = (xx < left_s[:, None]) | (xx >= right_s[:, None])
        sub[outside] = 255
        rgba = matte_white_exterior(sub)
        rgba = keep_main_component(rgba)
        cells.append(rgba)
    return cells


def extract_grid_rows(path: Path, cols: int, rows: int) -> list[list[np.ndarray]]:
    im = Image.open(path).convert("RGB")
    arr = np.array(im, dtype=np.uint8)
    h, w = arr.shape[:2]
    fg = ~is_white_bg(arr, thresh=232, chroma=26)
    row_dens = fg.sum(axis=1)
    row_cuts = [0]
    for r in range(1, rows):
        mid = int(round(r * h / rows))
        lo = max(1, mid - int(h / rows * 0.16))
        hi = min(h - 1, mid + int(h / rows * 0.16))
        best = lo + int(np.argmin(row_dens[lo:hi]))
        row_cuts.append(best)
    row_cuts.append(h)

    out_rows: list[list[np.ndarray]] = []
    for r in range(rows):
        strip = arr[row_cuts[r]:row_cuts[r + 1], :]
        out_rows.append(split_row_seam(strip, cols))
    return out_rows


def bbox_of_rgba(rgba: np.ndarray) -> tuple[int, int, int, int] | None:
    ys, xs = np.where(rgba[:, :, 3] > 0)
    if len(xs) == 0:
        return None
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def fit_rgba_into_cell(
    rgba: np.ndarray,
    cell_w: int,
    cell_h: int,
    pad_x: int = 4,
    pad_top: int = 4,
    foot_pad_bottom: int = 5,
    mode: str = "foot",
    scale_override: float | None = None,
) -> tuple[Image.Image, float]:
    """Scale tightly cropped sprite into (cell_w, cell_h) preserving 1px+ transparent border."""
    bb = bbox_of_rgba(rgba)
    if bb is None:
        return Image.new("RGBA", (cell_w, cell_h), (0, 0, 0, 0)), 1.0
    crop = Image.fromarray(rgba[bb[1]:bb[3], bb[0]:bb[2]], mode="RGBA")
    cw, ch = crop.size
    avail_w = cell_w - pad_x * 2
    avail_h = cell_h - pad_top - foot_pad_bottom
    scale = scale_override if scale_override is not None else min(avail_w / cw, avail_h / ch)
    nw = max(1, min(avail_w, int(round(cw * scale))))
    nh = max(1, min(avail_h, int(round(ch * scale))))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)
    cell = Image.new("RGBA", (cell_w, cell_h), (0, 0, 0, 0))
    px = (cell_w - nw) // 2
    if mode == "foot":
        py = cell_h - foot_pad_bottom - nh
    else:
        py = pad_top + (avail_h - nh) // 2
    cell.paste(resized, (px, py), resized)
    return cell, scale


def pack_uniform_row_atlas(
    rows_rgba: list[list[np.ndarray]],
    cell_w: int,
    cell_h: int,
    mode: str = "foot",
    foot_pad_bottom: int = 5,
    pad_top: int = 5,
    pad_x: int = 5,
) -> Image.Image:
    """Pack rows with shared per-row scale so character proportions never wobble across 8 frames."""
    n_rows = len(rows_rgba)
    n_cols = len(rows_rgba[0])
    sheet = Image.new("RGBA", (cell_w * n_cols, cell_h * n_rows), (0, 0, 0, 0))
    avail_w = cell_w - pad_x * 2
    avail_h = cell_h - pad_top - foot_pad_bottom

    for r_idx, row in enumerate(rows_rgba):
        # Compute shared row scale from max bbox width/height across the 8 frames
        max_w, max_h = 1, 1
        for cell_rgba in row:
            bb = bbox_of_rgba(cell_rgba)
            if bb is not None:
                max_w = max(max_w, bb[2] - bb[0])
                max_h = max(max_h, bb[3] - bb[1])
        row_scale = min(avail_w / max_w, avail_h / max_h)
        for c_idx, cell_rgba in enumerate(row):
            cell_im, _ = fit_rgba_into_cell(
                cell_rgba,
                cell_w,
                cell_h,
                pad_x=pad_x,
                pad_top=pad_top,
                foot_pad_bottom=foot_pad_bottom,
                mode=mode,
                scale_override=row_scale,
            )
            sheet.paste(cell_im, (c_idx * cell_w, r_idx * cell_h))
    return sheet


def quantize_and_save_png8(im: Image.Image, out_path: Path, cols: int, rows: int) -> None:
    """Enforce alpha<16->0, 1px transparent cell border, unique hashes per row, and PNG-8 indexed save."""
    arr = np.array(im.convert("RGBA"), dtype=np.uint8)
    arr[arr[:, :, 3] < 16] = 0
    cw = im.width // cols
    ch = im.height // rows
    # Hard-enforce 1px transparent cell borders
    for r in range(rows):
        y0, y1 = r * ch, (r + 1) * ch
        arr[y0, :, :] = 0
        arr[y1 - 1, :, :] = 0
    for c in range(cols):
        x0, x1 = c * cw, (c + 1) * cw
        arr[:, x0, :] = 0
        arr[:, x1 - 1, :] = 0

    clean = Image.fromarray(arr, mode="RGBA")
    q = clean.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    q.save(out_path, format="PNG", optimize=True)

    # Verify post-save PNG-8 integrity
    check = Image.open(out_path)
    assert check.mode == "P", f"{out_path.name}: expected mode P, got {check.mode}"
    rgba_check = np.array(check.convert("RGBA"), dtype=np.uint8)
    for r in range(rows):
        hashes = set()
        for c in range(cols):
            tile = rgba_check[r * ch : (r + 1) * ch, c * cw : (c + 1) * cw]
            assert (tile[0, :, 3] == 0).all() and (tile[-1, :, 3] == 0).all(), f"{out_path.name} r{r}c{c} top/bot border not 0"
            assert (tile[:, 0, 3] == 0).all() and (tile[:, -1, 3] == 0).all(), f"{out_path.name} r{r}c{c} l/r border not 0"
            opaque = int((tile[:, :, 3] >= 200).sum())
            assert opaque > 40, f"{out_path.name} r{r}c{c} is empty ({opaque} px)"
            hashes.add(hashlib.sha256(tile.tobytes()).hexdigest())
        assert len(hashes) == cols, f"{out_path.name} row {r} has duplicate cells ({len(hashes)}/{cols})"
    print(f"Saved {out_path.name}: {check.size} mode={check.mode} {out_path.stat().st_size/1024:.1f} KB")


def crop_component_boxes(rgb: np.ndarray, min_area: int = 300) -> list[tuple[int, int, int, int]]:
    """Find sorted bounding boxes of foreground objects on white background."""
    fg = ~is_white_bg(rgb, thresh=232, chroma=26)
    labeled, num = label(binary_dilation(fg, iterations=2))
    boxes = []
    for idx in range(1, num + 1):
        ys, xs = np.where(labeled == idx)
        if len(xs) >= min_area:
            boxes.append((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    return boxes


def build_photos_and_floorplans() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for src_name, dst_name in [
        ("uploaded_media_0_1796439592875.jpg", "photo-yujie.webp"),
        ("uploaded_media_1_1796439592875.jpg", "photo-xiaoba.webp"),
        ("uploaded_media_2_1796439592875.jpg", "photo-weigang.webp"),
    ]:
        im = ImageOps.exif_transpose(Image.open(UPLOADED_DIR / src_name)).convert("RGB")
        im = im.resize((720, round(im.height * 720 / im.width)), Image.Resampling.LANCZOS)
        p = OUT_DIR / dst_name
        im.save(p, format="WEBP", quality=78, method=6)
        print(f"Saved {dst_name}: {im.size} {p.stat().st_size/1024:.1f} KB")

    for key, dst_name in [("floorplan_day", "house-floorplan-day.webp"), ("floorplan_night", "house-floorplan-night.webp")]:
        im = Image.open(RAW_SOURCES[key]).convert("RGB").resize((1920, 1280), Image.Resampling.LANCZOS)
        p = OUT_DIR / dst_name
        im.save(p, format="WEBP", quality=88, method=6)
        print(f"Saved {dst_name}: {im.size} {p.stat().st_size/1024:.1f} KB")


def build_clutter_and_frames() -> None:
    rgb = np.array(Image.open(RAW_SOURCES["clutter_frames"]).convert("RGB"), dtype=np.uint8)
    h, w = rgb.shape[:2]
    mid_y = int(h * 0.52)

    # Top half: 5 clothes sorted left-to-right
    top_rgb = rgb[:mid_y, :]
    top_boxes = sorted(crop_component_boxes(top_rgb, min_area=500), key=lambda b: b[0])
    assert len(top_boxes) == 5, f"Expected 5 clothes, found {len(top_boxes)}: {top_boxes}"
    cw, ch = 128, 128
    clothes_sheet = Image.new("RGBA", (cw * 5, ch), (0, 0, 0, 0))
    for i, (x0, y0, x1, y1) in enumerate(top_boxes):
        rgba = matte_white_exterior(top_rgb[y0:y1, x0:x1])
        cell, _ = fit_rgba_into_cell(rgba, cw, ch, pad_x=6, pad_top=6, foot_pad_bottom=6, mode="center")
        clothes_sheet.paste(cell, (i * cw, 0))
    quantize_and_save_png8(clothes_sheet, OUT_DIR / "yujie-clutter-clothes.png", 5, 1)

    # Bottom half: 3 wooden frames sorted left-to-right, punching out inner white rectangle!
    bot_rgb = rgb[mid_y:, :]
    bot_boxes = sorted(crop_component_boxes(bot_rgb, min_area=2000), key=lambda b: b[0])
    assert len(bot_boxes) == 3, f"Expected 3 frames, found {len(bot_boxes)}: {bot_boxes}"
    fw, fh = 160, 128
    frames_sheet = Image.new("RGBA", (fw * 3, fh), (0, 0, 0, 0))
    for i, (x0, y0, x1, y1) in enumerate(bot_boxes):
        rgba = matte_white_exterior(bot_rgb[y0:y1, x0:x1], punch_inner_holes=True)
        cell, _ = fit_rgba_into_cell(rgba, fw, fh, pad_x=6, pad_top=6, foot_pad_bottom=6, mode="center")
        frames_sheet.paste(cell, (i * fw, 0))
    quantize_and_save_png8(frames_sheet, OUT_DIR / "house-photo-frames.png", 3, 1)


def build_dynamic_props() -> None:
    rgb = np.array(Image.open(RAW_SOURCES["dynamic_props"]).convert("RGB"), dtype=np.uint8)
    h, w = rgb.shape[:2]
    y_tv_end = int(h * 0.30)

    tv_band = rgb[:y_tv_end, :]
    tv_boxes = sorted(crop_component_boxes(tv_band, min_area=1500), key=lambda b: b[0])
    assert len(tv_boxes) == 5, f"Expected 5 TV screens, got {len(tv_boxes)}"
    # Reorder TV screens to match HOUSE_TV_CHANNELS: 0=farm/weather, 1=cooking, 2=game(col4), 3=music(col2), 4=fishing(col3)
    tv_order = [0, 1, 4, 2, 3]

    # Middle left: meal spread; middle right (above windows y < 545): soup pot & laptop
    meal_band = rgb[y_tv_end:int(h * 0.70), : int(w * 0.51)]
    meal_ys, meal_xs = np.where(~is_white_bg(meal_band, thresh=232, chroma=26))
    meal_crop = meal_band[int(meal_ys.min()):int(meal_ys.max()) + 1, int(meal_xs.min()):int(meal_xs.max()) + 1]

    mid_right_band = rgb[y_tv_end:545, int(w * 0.51):]
    right_mid = sorted(crop_component_boxes(mid_right_band, min_area=1500), key=lambda b: b[0])
    assert len(right_mid) >= 2, f"Expected soup pot & laptop, got {len(right_mid)}"
    soup_box, laptop_box = right_mid[0], right_mid[1]

    # Bottom left: 4 fishbowls (x < 835, y >= 620); bottom right: 2 windows (x >= 835, y >= 545)
    fish_band = rgb[620:, :835]
    fish_boxes = sorted(crop_component_boxes(fish_band, min_area=1500), key=lambda b: b[0])
    assert len(fish_boxes) == 4, f"Expected 4 fishbowls, got {len(fish_boxes)}"

    win_band = rgb[545:, 835:]
    win_boxes = sorted(crop_component_boxes(win_band, min_area=1500), key=lambda b: b[0])
    assert len(win_boxes) == 2, f"Expected 2 windows, got {len(win_boxes)}"
    win_rain_box, win_night_box = win_boxes[0], win_boxes[1]

    cw, ch = 160, 160
    sheet = Image.new("RGBA", (cw * 5, ch * 3), (0, 0, 0, 0))

    # Row 0: 5 TV channels
    for col, src_idx in enumerate(tv_order):
        x0, y0, x1, y1 = tv_boxes[src_idx]
        rgba = matte_white_exterior(tv_band[y0:y1, x0:x1])
        cell, _ = fit_rgba_into_cell(rgba, cw, ch, pad_x=6, pad_top=6, foot_pad_bottom=6, mode="center")
        sheet.paste(cell, (col * cw, 0))

    # Row 1: meal_spread, soup_pot, laptop_glow, window_rain, window_night
    row1_items = [
        (meal_crop, 6),
        (mid_right_band[soup_box[1]:soup_box[3], soup_box[0]:soup_box[2]], 8),
        (mid_right_band[laptop_box[1]:laptop_box[3], laptop_box[0]:laptop_box[2]], 8),
        (win_band[win_rain_box[1]:win_rain_box[3], win_rain_box[0]:win_rain_box[2]], 6),
        (win_band[win_night_box[1]:win_night_box[3], win_night_box[0]:win_night_box[2]], 6),
    ]
    for col, (sub_rgb, pad) in enumerate(row1_items):
        rgba = matte_white_exterior(sub_rgb)
        cell, _ = fit_rgba_into_cell(rgba, cw, ch, pad_x=pad, pad_top=pad, foot_pad_bottom=pad, mode="center")
        sheet.paste(cell, (col * cw, ch))

    # Row 2: 4 fishbowl animation frames + warm hearth/steam accent in col 4
    for col, (x0, y0, x1, y1) in enumerate(fish_boxes):
        rgba = matte_white_exterior(fish_band[y0:y1, x0:x1])
        cell, _ = fit_rgba_into_cell(rgba, cw, ch, pad_x=8, pad_top=8, foot_pad_bottom=8, mode="center")
        sheet.paste(cell, (col * cw, ch * 2))

    # Row 2 Col 4: crisp pixel warm glow emblem (so all 15 cells are distinct & non-empty)
    glow = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((32, 32, 128, 128), fill=(255, 226, 150, 120))
    gd.ellipse((48, 48, 112, 112), fill=(255, 240, 190, 185))
    gd.ellipse((64, 64, 96, 96), fill=(255, 250, 225, 235))
    sheet.paste(glow, (4 * cw, ch * 2))

    quantize_and_save_png8(sheet, OUT_DIR / "house-dynamic-props.png", 5, 3)


def build_furniture_fg() -> None:
    rgb = np.array(Image.open(RAW_SOURCES["furniture_fg"]).convert("RGB"), dtype=np.uint8)
    h, w = rgb.shape[:2]
    # Top band: dining front & sofa; Middle/bottom: 4 bed quilts + door lintel + coffee table
    y_split = int(h * 0.42)
    top_boxes = sorted(crop_component_boxes(rgb[:y_split, :], min_area=3000), key=lambda b: b[0])
    assert len(top_boxes) == 2, f"Expected dining_front & sofa_back in top band, got {len(top_boxes)}"

    bot_rgb = rgb[y_split:, :]
    bot_boxes = crop_component_boxes(bot_rgb, min_area=2000)
    # Sort upper row (y < h*0.35 inside bot_rgb -> 4 quilts left-to-right), then lower row (door_lintel + table_frame)
    mid_cut = int(bot_rgb.shape[0] * 0.62)
    quilts = sorted([b for b in bot_boxes if (b[1] + b[3]) / 2 < mid_cut], key=lambda b: b[0])
    lowers = sorted([b for b in bot_boxes if (b[1] + b[3]) / 2 >= mid_cut], key=lambda b: b[0])
    assert len(quilts) == 4, f"Expected 4 bed quilts, got {len(quilts)}"
    assert len(lowers) >= 2, f"Expected lower lintel + arch, got {len(lowers)}"

    cw, ch = 240, 200
    sheet = Image.new("RGBA", (cw * 4, ch * 2), (0, 0, 0, 0))
    items = [
        (rgb[:y_split, :], top_boxes[0]),   # 0: dining_front
        (rgb[:y_split, :], top_boxes[1]),   # 1: sofa_back
        (bot_rgb, quilts[0]),               # 2: bed_master
        (bot_rgb, quilts[1]),               # 3: bed_xiaoba
        (bot_rgb, quilts[2]),               # 4: bed_yujie
        (bot_rgb, quilts[3]),               # 5: bed_weigang
        (bot_rgb, lowers[0]),               # 6: lintel_beam
        (bot_rgb, lowers[1]),               # 7: door_arch
    ]
    for idx, (src_arr, (x0, y0, x1, y1)) in enumerate(items):
        rgba = matte_white_exterior(src_arr[y0:y1, x0:x1])
        cell, _ = fit_rgba_into_cell(rgba, cw, ch, pad_x=6, pad_top=6, foot_pad_bottom=6, mode="center")
        r, c = divmod(idx, 4)
        sheet.paste(cell, (c * cw, r * ch))
    quantize_and_save_png8(sheet, OUT_DIR / "house-furniture-fg.png", 4, 2)


def build_character_atlases() -> None:
    sit1 = extract_grid_rows(RAW_SOURCES["sit_part1"], 8, 3)
    sit2 = extract_grid_rows(RAW_SOURCES["sit_part2"], 8, 3)
    fix = extract_grid_rows(RAW_SOURCES["yujie_hero_fix"], 8, 3)
    sit_rows = [sit1[0], sit1[1], sit1[2], fix[0], sit2[1], sit2[2]]
    sit_im = pack_uniform_row_atlas(sit_rows, 144, 144, mode="foot", foot_pad_bottom=5, pad_top=5, pad_x=5)
    quantize_and_save_png8(sit_im, OUT_DIR / "house-actors-sit.png", 8, 6)

    eat1 = extract_grid_rows(RAW_SOURCES["eat_part1"], 8, 3)
    eat2 = extract_grid_rows(RAW_SOURCES["eat_part2"], 8, 3)
    eat_rows = [eat1[0], eat1[1], eat1[2], fix[1], eat2[1], fix[2]]
    eat_im = pack_uniform_row_atlas(eat_rows, 144, 144, mode="foot", foot_pad_bottom=5, pad_top=5, pad_x=5)
    quantize_and_save_png8(eat_im, OUT_DIR / "house-actors-eat.png", 8, 6)

    spec1 = extract_grid_rows(RAW_SOURCES["specialty_part1"], 8, 3)
    spec2 = extract_grid_rows(RAW_SOURCES["specialty_part2"], 8, 3)
    spec_rows = [spec1[0], spec1[1], spec1[2], spec2[0], spec2[1], spec2[2]]
    spec_im = pack_uniform_row_atlas(spec_rows, 144, 144, mode="foot", foot_pad_bottom=5, pad_top=5, pad_x=5)
    quantize_and_save_png8(spec_im, OUT_DIR / "house-actors-specialty.png", 8, 6)

    slp1 = extract_grid_rows(RAW_SOURCES["sleep_part1"], 8, 3)
    slp2 = extract_grid_rows(RAW_SOURCES["sleep_part2"], 8, 2)
    slp_rows = [slp1[0], slp1[1], slp1[2], slp2[0], slp2[1]]
    slp_im = pack_uniform_row_atlas(slp_rows, 144, 144, mode="center", foot_pad_bottom=5, pad_top=5, pad_x=5)
    quantize_and_save_png8(slp_im, OUT_DIR / "house-actors-sleep.png", 8, 5)

    chk = extract_grid_rows(RAW_SOURCES["chicken_nap"], 4, 2)
    chk_row = chk[0] + chk[1]
    chk_im = pack_uniform_row_atlas([chk_row], 144, 144, mode="foot", foot_pad_bottom=6, pad_top=8, pad_x=6)
    quantize_and_save_png8(chk_im, OUT_DIR / "house-chicken-nap.png", 8, 1)


def write_calibration_json() -> None:
    """Write exact 480x320 logical coordinates measured from house-floorplan-day.webp (1920x1280 = 4x)."""
    data = {
        "version": 1,
        "logicalWorld": {"width": 480, "height": 320},
        "artResolution": {"width": 1920, "height": 1280, "scale": 4},
        "walkBounds": {"x": 14, "y": 58, "w": 452, "h": 250},
        "playerStart": {"x": 238, "y": 274},
        "zones": {
            "master": {"name": "主卧 · door & 顾", "bounds": {"x": 8, "y": 8, "w": 130, "h": 120}},
            "xiaoba": {"name": "小八的房间", "bounds": {"x": 142, "y": 8, "w": 98, "h": 120}},
            "yujie": {"name": "玉洁的房间", "bounds": {"x": 244, "y": 8, "w": 110, "h": 120}},
            "weigang": {"name": "唯刚的房间", "bounds": {"x": 357, "y": 8, "w": 115, "h": 120}},
            "hallway": {"name": "二楼走廊", "bounds": {"x": 8, "y": 128, "w": 464, "h": 34}},
            "living": {"name": "客厅", "bounds": {"x": 8, "y": 162, "w": 206, "h": 150}},
            "dining": {"name": "餐厨区", "bounds": {"x": 274, "y": 162, "w": 198, "h": 150}},
            "entry": {"name": "玄关门口", "bounds": {"x": 204, "y": 244, "w": 68, "h": 72}},
        },
        "doorways": {
            "master": {"rect": {"x": 46, "y": 124, "w": 32, "h": 12}, "center": {"x": 62, "y": 130}},
            "xiaoba": {"rect": {"x": 169, "y": 124, "w": 30, "h": 12}, "center": {"x": 184, "y": 130}},
            "yujie": {"rect": {"x": 275, "y": 124, "w": 28, "h": 12}, "center": {"x": 289, "y": 130}},
            "weigang": {"rect": {"x": 392, "y": 124, "w": 30, "h": 12}, "center": {"x": 407, "y": 130}},
        },
        "blockers": [
            {"id": "top-outer-wall", "x": 8, "y": 8, "w": 464, "h": 48},
            {"id": "wall-master-xiaoba", "x": 137, "y": 8, "w": 7, "h": 126},
            {"id": "wall-xiaoba-yujie", "x": 239, "y": 8, "w": 7, "h": 126},
            {"id": "wall-yujie-weigang", "x": 352, "y": 8, "w": 7, "h": 126},
            {"id": "wall-s-master-l", "x": 8, "y": 125, "w": 38, "h": 10},
            {"id": "wall-s-master-r", "x": 78, "y": 125, "w": 60, "h": 10},
            {"id": "wall-s-xiaoba-l", "x": 143, "y": 125, "w": 26, "h": 10},
            {"id": "wall-s-xiaoba-r", "x": 199, "y": 125, "w": 41, "h": 10},
            {"id": "wall-s-yujie-l", "x": 245, "y": 125, "w": 30, "h": 10},
            {"id": "wall-s-yujie-r", "x": 303, "y": 125, "w": 50, "h": 10},
            {"id": "wall-s-weigang-l", "x": 358, "y": 125, "w": 34, "h": 10},
            {"id": "wall-s-weigang-r", "x": 422, "y": 125, "w": 50, "h": 10},
            {"id": "desk-master", "x": 18, "y": 54, "w": 48, "h": 34},
            {"id": "nightstand-master", "x": 74, "y": 56, "w": 16, "h": 24},
            {"id": "bed-master", "x": 92, "y": 52, "w": 44, "h": 64},
            {"id": "plant-master", "x": 10, "y": 98, "w": 38, "h": 24},
            {"id": "desk-xiaoba", "x": 146, "y": 54, "w": 34, "h": 34},
            {"id": "nightstand-xiaoba", "x": 181, "y": 56, "w": 17, "h": 24},
            {"id": "bed-xiaoba", "x": 200, "y": 52, "w": 36, "h": 58},
            {"id": "bed-yujie", "x": 246, "y": 52, "w": 36, "h": 58},
            {"id": "guitar-yujie", "x": 284, "y": 54, "w": 17, "h": 36},
            {"id": "desk-yujie", "x": 307, "y": 54, "w": 44, "h": 36},
            {"id": "rods-weigang", "x": 360, "y": 52, "w": 26, "h": 28},
            {"id": "tackle-weigang", "x": 358, "y": 88, "w": 18, "h": 34},
            {"id": "fishbowl-stand", "x": 403, "y": 54, "w": 18, "h": 26},
            {"id": "bed-weigang", "x": 424, "y": 54, "w": 46, "h": 42},
            {"id": "desk-weigang", "x": 438, "y": 100, "w": 34, "h": 24},
            {"id": "wall-living-north", "x": 38, "y": 160, "w": 138, "h": 56},
            {"id": "tv-console", "x": 78, "y": 196, "w": 56, "h": 28},
            {"id": "coffee-table", "x": 84, "y": 241, "w": 44, "h": 26},
            {"id": "sofa-back", "x": 68, "y": 274, "w": 78, "h": 30},
            {"id": "living-side-plant", "x": 14, "y": 266, "w": 50, "h": 40},
            {"id": "wall-dining-north", "x": 302, "y": 160, "w": 170, "h": 56},
            {"id": "kitchen-counter", "x": 337, "y": 186, "w": 135, "h": 44},
            {"id": "kitchen-sink-counter", "x": 454, "y": 230, "w": 18, "h": 60},
            {"id": "dining-table", "x": 349, "y": 249, "w": 73, "h": 34},
            {"id": "front-door-block", "x": 209, "y": 282, "w": 61, "h": 32},
        ],
        "furniture": {
            "beds": {
                "master": {
                    "zone": "master",
                    "rect": {"x": 92, "y": 50, "w": 45, "h": 66},
                    "sheetFoldRect": {"x": 94, "y": 71, "w": 41, "h": 14},
                    "approach": {"x": 82, "y": 102},
                    "sleepSlots": {
                        "door": {"x": 96, "y": 54, "w": 19, "h": 32},
                        "gu": {"x": 115, "y": 54, "w": 19, "h": 32},
                    },
                },
                "xiaoba": {
                    "zone": "xiaoba",
                    "rect": {"x": 200, "y": 52, "w": 36, "h": 60},
                    "sheetFoldRect": {"x": 202, "y": 72, "w": 32, "h": 14},
                    "approach": {"x": 190, "y": 100},
                    "sleepSlots": {"xiaoba": {"x": 204, "y": 56, "w": 28, "h": 34}},
                },
                "yujie": {
                    "zone": "yujie",
                    "rect": {"x": 246, "y": 52, "w": 36, "h": 60},
                    "sheetFoldRect": {"x": 248, "y": 72, "w": 32, "h": 14},
                    "approach": {"x": 289, "y": 100},
                    "sleepSlots": {"yujie": {"x": 250, "y": 56, "w": 28, "h": 34}},
                },
                "weigang": {
                    "zone": "weigang",
                    "rect": {"x": 424, "y": 54, "w": 46, "h": 44},
                    "sheetFoldRect": {"x": 426, "y": 58, "w": 26, "h": 34},
                    "approach": {"x": 414, "y": 98},
                    "sleepSlots": {"weigang": {"x": 438, "y": 56, "w": 28, "h": 34}},
                },
            },
            "tv": {
                "rect": {"x": 78, "y": 179, "w": 56, "h": 44},
                "screenRect": {"x": 87, "y": 182, "w": 38, "h": 21},
                "approach": {"x": 106, "y": 230},
                "sofaRect": {"x": 68, "y": 274, "w": 78, "h": 32},
                "seats": [
                    {"x": 78, "y": 286},
                    {"x": 96, "y": 286},
                    {"x": 116, "y": 286},
                    {"x": 134, "y": 286},
                    {"x": 58, "y": 254},
                    {"x": 152, "y": 254},
                ],
            },
            "dining": {
                "tableRect": {"x": 349, "y": 249, "w": 73, "h": 36},
                "fgSliceRect": {"x": 349, "y": 267, "w": 73, "h": 22},
                "mealSpreadRect": {"x": 354, "y": 250, "w": 62, "h": 22},
                "soupPotPos": {"x": 385, "y": 260},
                "approach": {"x": 334, "y": 266},
                "seats": [
                    {"x": 369, "y": 243},
                    {"x": 401, "y": 243},
                    {"x": 369, "y": 292},
                    {"x": 401, "y": 292},
                    {"x": 340, "y": 268},
                    {"x": 430, "y": 268},
                ],
                "stoveRect": {"x": 365, "y": 196, "w": 88, "h": 36},
                "stoveApproach": {"x": 405, "y": 236},
            },
            "masterPc": {
                "rect": {"x": 18, "y": 54, "w": 48, "h": 34},
                "screenRect": {"x": 36, "y": 56, "w": 16, "h": 12},
                "approach": {"x": 46, "y": 95},
            },
            "xiaobaDesk": {
                "rect": {"x": 146, "y": 54, "w": 34, "h": 34},
                "approach": {"x": 164, "y": 95},
            },
            "yujieDesk": {
                "rect": {"x": 307, "y": 54, "w": 44, "h": 36},
                "approach": {"x": 324, "y": 96},
            },
            "weigangCorner": {
                "deskRect": {"x": 438, "y": 100, "w": 34, "h": 24},
                "fishbowlRect": {"x": 403, "y": 54, "w": 18, "h": 24},
                "rodRect": {"x": 360, "y": 42, "w": 26, "h": 40},
                "approach": {"x": 412, "y": 92},
            },
            "photoFrames": {
                "xiaoba": {
                    "rect": {"x": 178, "y": 28, "w": 20, "h": 16},
                    "innerRect": {"x": 181, "y": 31, "w": 14, "h": 10},
                    "approach": {"x": 188, "y": 92},
                    "col": 1,
                },
                "yujie": {
                    "rect": {"x": 254, "y": 22, "w": 22, "h": 18},
                    "innerRect": {"x": 258, "y": 25, "w": 14, "h": 12},
                    "approach": {"x": 289, "y": 96},
                    "col": 0,
                },
                "weigang": {
                    "rect": {"x": 416, "y": 22, "w": 22, "h": 18},
                    "innerRect": {"x": 420, "y": 25, "w": 14, "h": 12},
                    "approach": {"x": 414, "y": 92},
                    "col": 2,
                },
            },
            "yujieClutterSlots": {
                "hoodie": {"rect": {"x": 292, "y": 96, "w": 16, "h": 14}, "approach": {"x": 300, "y": 104}, "col": 0},
                "jeans": {"rect": {"x": 312, "y": 94, "w": 16, "h": 14}, "approach": {"x": 316, "y": 104}, "col": 1},
                "socks": {"rect": {"x": 284, "y": 110, "w": 14, "h": 12}, "approach": {"x": 292, "y": 116}, "col": 2},
                "jacket": {"rect": {"x": 324, "y": 110, "w": 16, "h": 14}, "approach": {"x": 328, "y": 116}, "col": 3},
                "headphones_bag": {"rect": {"x": 304, "y": 112, "w": 14, "h": 12}, "approach": {"x": 310, "y": 118}, "col": 4},
            },
            "frontDoor": {
                "rect": {"x": 209, "y": 271, "w": 61, "h": 44},
                "approach": {"x": 239, "y": 269},
            },
            "chickenMat": {
                "rect": {"x": 221, "y": 246, "w": 36, "h": 21},
                "spot": {"x": 239, "y": 256},
            },
            "windows": [
                {"id": "master-window", "rect": {"x": 22, "y": 16, "w": 46, "h": 34}},
                {"id": "living-window", "x": 14, "y": 182, "w": 18, "h": 62, "rect": {"x": 14, "y": 182, "w": 18, "h": 62}},
            ],
        },
        "atlases": {
            "yujie-clutter-clothes.png": {"columns": 5, "rows": 1, "cellW": 128, "cellH": 128},
            "house-photo-frames.png": {"columns": 3, "rows": 1, "cellW": 160, "cellH": 128},
            "house-dynamic-props.png": {
                "columns": 5,
                "rows": 3,
                "cellW": 160,
                "cellH": 160,
                "cells": {
                    "tv_channels": [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]],
                    "meal_spread": [1, 0],
                    "soup_pot": [1, 1],
                    "laptop_glow": [1, 2],
                    "window_rain": [1, 3],
                    "window_night": [1, 4],
                    "fishbowl": [[2, 0], [2, 1], [2, 2], [2, 3]],
                    "lamp_glow": [2, 4],
                },
            },
            "house-furniture-fg.png": {
                "columns": 4,
                "rows": 2,
                "cellW": 240,
                "cellH": 200,
                "cells": {
                    "dining_front": [0, 0],
                    "sofa_back": [0, 1],
                    "bed_master": [0, 2],
                    "bed_xiaoba": [0, 3],
                    "bed_yujie": [1, 0],
                    "bed_weigang": [1, 1],
                    "lintel_beam": [1, 2],
                    "door_arch": [1, 3],
                },
            },
            "house-actors-sit.png": {
                "columns": 8,
                "rows": 6,
                "cellW": 144,
                "cellH": 144,
                "rowOrder": ["door", "gu", "xiaoba", "yujie", "weigang", "hero"],
            },
            "house-actors-eat.png": {
                "columns": 8,
                "rows": 6,
                "cellW": 144,
                "cellH": 144,
                "rowOrder": ["door", "gu", "xiaoba", "yujie", "weigang", "hero"],
            },
            "house-actors-specialty.png": {
                "columns": 8,
                "rows": 6,
                "cellW": 144,
                "cellH": 144,
                "rowOrder": ["door_pc_tea", "gu_cook", "xiaoba_draw_console", "yujie_music", "yujie_tidy", "weigang_fish"],
            },
            "house-actors-sleep.png": {
                "columns": 8,
                "rows": 5,
                "cellW": 144,
                "cellH": 144,
                "rowOrder": ["door", "gu", "xiaoba", "yujie", "weigang"],
            },
            "house-chicken-nap.png": {
                "columns": 8,
                "rows": 1,
                "cellW": 144,
                "cellH": 144,
                "rowOrder": ["chicken"],
            },
        },
    }
    cal_path = OUT_DIR / "house-layout-calibration.json"
    cal_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Saved {cal_path.name} ({cal_path.stat().st_size/1024:.1f} KB)")


def main() -> None:
    build_photos_and_floorplans()
    build_clutter_and_frames()
    build_dynamic_props()
    build_furniture_fg()
    build_character_atlases()
    write_calibration_json()
    total_bytes = sum(p.stat().st_size for p in OUT_DIR.iterdir() if p.is_file())
    print(f"TOTAL assets/images/farm-house size: {total_bytes / (1024 * 1024):.2f} MB")


if __name__ == "__main__":
    main()
