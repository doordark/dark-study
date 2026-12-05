"""Build 11 cohesive 24 FPS PNG-8 whale pet sprite atlases (v3) from canonical keyframe sheets.

Pipeline:
1. Extract & alpha-matte each keyframe cell from generated 4x2 / 4x3 white-bg sheets
   (flood-fill background + enclosed hair-hook/shoe white holes + white halo defringe).
2. Lock cobalt-to-cyan hair chromaticity to anchor_master.png (#345AB0) across all sheets.
3. Register character scale & foot baseline (y=181 in 144x192, preserving jumps/sits/sleep).
4. Synthesize dense 24 FPS intermediate frames via multi-scale dense optical flow +
   occlusion-aware bidirectional warping + subtle continuous secondary motion (never muddy alpha ghosting).
5. Enforce 1px transparent border, clean alpha (<16 -> 0), verify unique row hashes,
   quantize to 256-color PNG-8 (FASTOCTREE, dither=NONE), update atlas-metrics.json,
   and save visual inspection strips to the scratch folder.
"""

from __future__ import annotations

import hashlib
import json
import os
from collections import deque
from pathlib import Path
from typing import Callable

import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation, distance_transform_edt, gaussian_filter, label, map_coordinates

ROOT = Path(__file__).resolve().parent.parent
WHALE_DIR = ROOT / "assets" / "whale"
METRICS_PATH = ROOT / "assets" / "animation-sources" / "atlas-metrics.json"
DEFAULT_BRAIN_DIR = Path(
    r"C:\Users\door\.gemini\antigravity\brain\804407c5-d83b-4e33-b367-cb0b5ba0a19c"
)
SCRATCH_DIR = DEFAULT_BRAIN_DIR / "scratch" / "whale_v3"

WORK_W, WORK_H = 288, 384  # 2x supersampled working frame
OUT_W, OUT_H = 144, 192    # Final runtime cell size
FOOT_Y_WORK = 362          # Matches 181/192 in final cell

SOURCE_FILES = {
    "anchor": ("anchor_master_1796392726597.jpg", 1, 1),
    "idle": ("whale_maid_idle_sheet_v2_1796392857416.jpg", 4, 2),
    "walk": ("whale_maid_walk_cycle_4x2_v2_1796392838712.jpg", 4, 2),
    "dangle": ("whale_maid_dangling_kicking_sheet_v3_1796392875396.jpg", 4, 2),
    "greet": ("whale_maid_wave_jump_sheet_v3_1796392880663.jpg", 4, 2),
    "eat": ("whale_maid_eat_snack_spritesheet_v2_1796392967640.jpg", 4, 2),
    "drink": ("boba_drinking_spritesheet_v2_1796392972809.jpg", 4, 2),
    "sleep": ("whale_maid_sleep_sheet_1796392951396.jpg", 4, 3),
    "study": ("whale_maid_study_handheld_sheet_v3_1796393023120.jpg", 4, 2),
    "dance_idol": ("whale_maid_idol_dance_sheet_1796392964339.jpg", 4, 3),
    "dance_wiggle": ("penguin_wiggle_dance_sheet_v3_1796393020288.jpg", 4, 3),
    "dance_waltz": ("whale_maid_waltz_spin_v3_1796393013792.jpg", 4, 3),
    "spin": ("whale_maid_spin_360_sheet_v3_1796393029498.jpg", 4, 2),
    "hurt": ("whale_maid_bonked_dizzy_sheet_1796393231611.jpg", 4, 2),
    "cuddle_heart": ("whale_maid_cuddle_heart_sheet_v3_1796393132638.jpg", 4, 2),
    "pout": ("pouting_stomp_tantrum_sheet_v3_1796393117907.jpg", 4, 2),
    "peek": ("perched_sitting_peeking_sheet_v3_1796393089522.jpg", 4, 2),
    "playtail_stretch": ("whale_maid_tail_stretch_sheet_v2_1796393088046.jpg", 4, 2),
}


def is_bg_mask(rgb: np.ndarray, thresh: int = 236, chroma: int = 22) -> np.ndarray:
    cmin = rgb.min(axis=2)
    cmax = rgb.max(axis=2)
    return (cmin >= thresh) & ((cmax - cmin) <= chroma)


def extract_sheet_cells(path: Path, cols: int, rows: int) -> list[np.ndarray]:
    """Slice sheet by column gutters first, then per-column horizontal valleys so ahoges never clip."""
    im = Image.open(path).convert("RGB")
    arr = np.array(im, dtype=np.uint8)
    h, w = arr.shape[:2]
    fg = ~is_bg_mask(arr, thresh=234, chroma=24)

    if cols == 1 and rows == 1:
        return [matte_white_bg(arr)]

    # Step 1: find vertical column boundaries near expected col centers
    col_dens = fg.sum(axis=0)
    col_splits = [0]
    for c in range(1, cols):
        mid = int(round(c * w / cols))
        lo = max(1, mid - int(w / cols * 0.22))
        hi = min(w - 1, mid + int(w / cols * 0.22))
        split_x = lo + int(np.argmin(col_dens[lo:hi]))
        col_splits.append(split_x)
    col_splits.append(w)

    # Step 2: inside each column strip, find clean horizontal row splits (or 2D component split if rows interleave)
    grid_crops: list[list[np.ndarray]] = [[None] * cols for _ in range(rows)]  # type: ignore[list-item]
    for c in range(cols):
        x0, x1 = col_splits[c], col_splits[c + 1]
        strip_rgb = arr[:, x0:x1]
        strip_fg = ~is_bg_mask(strip_rgb, thresh=236, chroma=22)
        row_dens = strip_fg.sum(axis=1)
        row_splits = [0]
        needs_cc_split = False
        for r in range(1, rows):
            mid = int(round(r * h / rows))
            lo = max(1, mid - int(h / rows * 0.16))
            hi = min(h - 1, mid + int(h / rows * 0.16))
            split_y = lo + int(np.argmin(row_dens[lo:hi]))
            row_splits.append(split_y)
            if row_dens[split_y] > 0:
                needs_cc_split = True
        row_splits.append(h)

        if not needs_cc_split:
            for r in range(rows):
                y0, y1 = row_splits[r], row_splits[r + 1]
                grid_crops[r][c] = matte_white_bg(strip_rgb[y0:y1])
        else:
            # For tight 2-row sheets where Row 2's ahoge rises past Row 1's shoes (e.g. idle),
            # cut Row 1 cleanly below its shoes (y=427/mid+3) and Row 2 cleanly below Row 1's shoes (y=439/mid+15).
            for r in range(rows):
                if r == 0:
                    y0, y1 = 0, min(h, int(round(h / rows)) + 3)
                    cell_slice = strip_rgb[y0:y1].copy()
                    # Erase bright cobalt-blue pixels from Row 2's ahoge rising below Row 1's skirt (y > 395) without touching dark navy shoes
                    yy_cut = int(y1 * 0.91)
                    sub = cell_slice[yy_cut:]
                    is_cobalt_ahoge = (sub[:, :, 2].astype(np.int16) - sub[:, :, 0].astype(np.int16) > 32) & (sub[:, :, 2] > 115)
                    sub[binary_dilation(is_cobalt_ahoge, iterations=2)] = 255
                    grid_crops[r][c] = matte_white_bg(cell_slice)
                elif r == rows - 1:
                    y0, y1 = max(0, int(round(r * h / rows)) + 15), h
                    grid_crops[r][c] = matte_white_bg(strip_rgb[y0:y1])
                else:
                    y0, y1 = row_splits[r], row_splits[r + 1]
                    grid_crops[r][c] = matte_white_bg(strip_rgb[y0:y1])

    results: list[np.ndarray] = []
    for r in range(rows):
        for c in range(cols):
            results.append(grid_crops[r][c])
    return results


def matte_white_bg(rgb: np.ndarray) -> np.ndarray:
    """Flood-fill remove white bg, clear ahoge/shoe trapped holes, and defringe white halos."""
    ch, cw = rgb.shape[:2]
    rgba = np.zeros((ch, cw, 4), dtype=np.uint8)
    rgba[:, :, :3] = rgb
    rgba[:, :, 3] = 255

    bg = is_bg_mask(rgb, thresh=234, chroma=24)
    vis = np.zeros((ch, cw), dtype=bool)
    q: deque[tuple[int, int]] = deque()

    for x in range(cw):
        if bg[0, x]:
            vis[0, x] = True
            q.append((0, x))
        if bg[ch - 1, x]:
            vis[ch - 1, x] = True
            q.append((ch - 1, x))
    for y in range(ch):
        if bg[y, 0]:
            vis[y, 0] = True
            q.append((y, 0))
        if bg[y, cw - 1]:
            vis[y, cw - 1] = True
            q.append((y, cw - 1))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < ch and 0 <= nx < cw and not vis[ny, nx] and bg[ny, nx]:
                vis[ny, nx] = True
                q.append((ny, nx))

    # Clear enclosed pure-white background gaps while strictly protecting white headband, collar, apron & socks
    pure_bg = is_bg_mask(rgb, thresh=246, chroma=10)
    holes = pure_bg & (~vis)
    lbl, n = label(holes)
    for i in range(1, n + 1):
        ys, xs = np.where(lbl == i)
        if len(ys) == 0:
            continue
        ym = float(ys.mean()) / ch
        xm = float(xs.mean()) / cw
        in_headband = 0.04 <= ym <= 0.26 and 0.20 <= xm <= 0.80
        in_center_garment = 0.34 <= ym <= 0.90 and 0.28 <= xm <= 0.72
        if in_headband or in_center_garment:
            continue
        is_outer_gap = (xm < 0.28 or xm > 0.72) and 0.28 < ym < 0.86 and len(ys) >= 18
        is_shoe_gap = ym > 0.88 and 0.45 <= xm <= 0.55 and len(ys) >= 15
        if is_outer_gap or is_shoe_gap:
            vis[lbl == i] = True

    # Remove tiny isolated dark motion-tick specks or next-row ahoge tips peeking at cell bottom
    fg_lbl, fn = label(~vis)
    if fn > 1:
        areas = np.bincount(fg_lbl.ravel())
        areas[0] = 0
        main_id = int(areas.argmax())
        main_area = int(areas[main_id])
        for fid in range(1, fn + 1):
            if fid == main_id:
                continue
            fys, _ = np.where(fg_lbl == fid)
            f_ymin = float(fys.min()) / ch
            # Drop next-row ahoge tip peeking at bottom edge, or tiny comic ticks
            if (f_ymin > 0.86 and areas[fid] < main_area * 0.04) or areas[fid] < max(90, int(main_area * 0.003)):
                vis[fg_lbl == fid] = True

    # Soft anti-aliased alpha along the silhouette edge + defringe white background bleed
    rgba[vis] = 0
    dist_fg = distance_transform_edt(~vis)
    # 1.6px soft edge feather on bright near-white fringe pixels
    edge_zone = (~vis) & (dist_fg <= 1.8)
    lum = (rgb[:, :, 0].astype(np.float32) + rgb[:, :, 1] + rgb[:, :, 2]) / 3.0
    chroma = (rgb.max(axis=2) - rgb.min(axis=2)).astype(np.float32)
    fringe = edge_zone & (lum > 185) & (chroma < 35)
    if fringe.any():
        t = np.clip((242.0 - lum[fringe]) / 58.0, 0.0, 1.0)
        new_a = (t * 255.0).astype(np.uint8)
        rgba[:, :, 3][fringe] = np.minimum(rgba[:, :, 3][fringe], new_a)

    # Pull RGB of semi-transparent edge pixels from nearest solid interior pixel to kill white halo
    solid = rgba[:, :, 3] >= 220
    if solid.any():
        _, nearest_idx = distance_transform_edt(~solid, return_indices=True)
        semi = (rgba[:, :, 3] > 0) & (rgba[:, :, 3] < 220)
        if semi.any():
            sy, sx = np.where(semi)
            ny, nx = nearest_idx[0, sy, sx], nearest_idx[1, sy, sx]
            rgba[sy, sx, :3] = rgba[ny, nx, :3]

    rgba[rgba[:, :, 3] < 16] = 0
    return rgba


def measure_cobalt_profile(rgba: np.ndarray) -> np.ndarray:
    """Return median RGB of mid-bright cobalt hair pixels."""
    a = rgba[:, :, 3] > 200
    r = rgba[:, :, 0].astype(np.float32)
    g = rgba[:, :, 1].astype(np.float32)
    b = rgba[:, :, 2].astype(np.float32)
    # Cobalt hair range (excludes dark navy dress where b < 110 and bright white/skin)
    hair = a & (b > r + 22) & (b > 115) & (r < 140) & (g < 175)
    if hair.sum() < 50:
        return np.array([52.0, 90.0, 176.0], dtype=np.float32)
    return np.median(rgba[hair][:, :3].astype(np.float32), axis=0)


def lock_palette(rgba: np.ndarray, target_cobalt: np.ndarray) -> np.ndarray:
    """Shift sheet hair chromaticity smoothly to match anchor_master cobalt vibrancy."""
    cur = measure_cobalt_profile(rgba)
    scale = np.clip(target_cobalt / np.maximum(cur, 1.0), 0.85, 1.25)
    out = rgba.copy()
    r = out[:, :, 0].astype(np.float32)
    g = out[:, :, 1].astype(np.float32)
    b = out[:, :, 2].astype(np.float32)
    # Soft weight for blue hair/tail regions without touching white/skin/gold
    blue_dom = np.clip((b - np.maximum(r, g * 0.9)) / 45.0, 0.0, 1.0)
    mid_mask = np.clip((b - 75.0) / 50.0, 0.0, 1.0) * (out[:, :, 3] > 0)
    w = blue_dom * mid_mask * 0.72
    out[:, :, 0] = np.clip(r * (1.0 - w + w * scale[0]), 0, 255).astype(np.uint8)
    out[:, :, 1] = np.clip(g * (1.0 - w + w * scale[1]), 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip(b * (1.0 - w + w * scale[2]), 0, 255).astype(np.uint8)
    return out


def register_cell(
    rgba: np.ndarray,
    ref_h: float,
    mode: str = "stand",
    dy_offset: float = 0.0,
    dx_offset: float = 0.0,
    target_h_override: float | None = None,
) -> np.ndarray:
    """Place character into standardized 288x384 working frame with uniform scale & baseline."""
    ys, xs = np.where(rgba[:, :, 3] > 64)
    if len(ys) == 0:
        return np.zeros((WORK_H, WORK_W, 4), dtype=np.uint8)
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    crop = rgba[y0:y1, x0:x1]
    cw, ch = x1 - x0, y1 - y0

    # Use upper-head width/center (top 45%) so long swinging tails don't shift horizontal center
    sub_a = crop[: max(1, int(ch * 0.45)), :, 3] > 128
    _, hxs = np.where(sub_a)
    head_cx = float(hxs.mean()) if len(hxs) else cw * 0.5

    base_scale = ref_h / max(1, ch)
    if target_h_override is not None:
        base_scale = target_h_override / max(1, ch)
    # Limit scale jitter to stay faithful to pose height differences (crouch/stretch/sit)
    max_w_scale = (WORK_W - 14) / max(1, cw)
    max_h_scale = (WORK_H - 18) / max(1, ch)
    s = min(base_scale, max_w_scale, max_h_scale)

    nw = max(1, int(round(cw * s)))
    nh = max(1, int(round(ch * s)))
    pil_crop = Image.fromarray(crop, mode="RGBA").resize((nw, nh), Image.Resampling.LANCZOS)
    arr = np.array(pil_crop, dtype=np.uint8)

    ox = int(round(WORK_W * 0.5 - head_cx * s + dx_offset))
    ox = max(4, min(WORK_W - 4 - nw, ox))

    if mode == "center":
        oy = int(round((WORK_H - nh) * 0.52 + dy_offset))
    elif mode == "sit":
        oy = int(round(FOOT_Y_WORK - nh + dy_offset))
    else:
        oy = int(round(FOOT_Y_WORK - nh + dy_offset))
    oy = max(6, min(WORK_H - 6 - nh, oy))

    canvas = np.zeros((WORK_H, WORK_W, 4), dtype=np.uint8)
    canvas[oy : oy + nh, ox : ox + nw] = arr
    canvas[canvas[:, :, 3] < 16] = 0
    return canvas


def compute_flow(src: np.ndarray, dst: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Fast multi-scale coarse-to-fine Lucas-Kanade optical flow on premultiplied RGBA."""
    def feats(im: np.ndarray) -> np.ndarray:
        f = im.astype(np.float32) / 255.0
        # Premultiply RGB by alpha + alpha channel weighted for silhouette guidance
        a = f[:, :, 3:4]
        lum = (0.299 * f[:, :, 0:1] + 0.587 * f[:, :, 1:2] + 0.114 * f[:, :, 2:3]) * a
        return np.concatenate([f[:, :, :3] * a, a * 1.4, lum], axis=2)

    fa0 = feats(src)
    fb0 = feats(dst)
    # Build 4-level pyramid (36x48, 72x96, 144x192, 288x384)
    pyr_a = [fa0]
    pyr_b = [fb0]
    for _ in range(3):
        pa = pyr_a[-1]
        pb = pyr_b[-1]
        pyr_a.append(0.25 * (pa[0::2, 0::2] + pa[1::2, 0::2] + pa[0::2, 1::2] + pa[1::2, 1::2]))
        pyr_b.append(0.25 * (pb[0::2, 0::2] + pb[1::2, 0::2] + pb[0::2, 1::2] + pb[1::2, 1::2]))

    u = np.zeros(pyr_a[-1].shape[:2], dtype=np.float32)
    v = np.zeros(pyr_a[-1].shape[:2], dtype=np.float32)

    for lvl in range(len(pyr_a) - 1, -1, -1):
        A = pyr_a[lvl]
        B = pyr_b[lvl]
        lh, lw = A.shape[:2]
        if u.shape != (lh, lw):
            yy = np.linspace(0, u.shape[0] - 1, lh, dtype=np.float32)
            xx = np.linspace(0, u.shape[1] - 1, lw, dtype=np.float32)
            gy, gx = np.meshgrid(yy, xx, indexing="ij")
            u = map_coordinates(u, [gy, gx], order=1, mode="nearest") * 2.0
            v = map_coordinates(v, [gy, gx], order=1, mode="nearest") * 2.0

        yy_base, xx_base = np.meshgrid(
            np.arange(lh, dtype=np.float32),
            np.arange(lw, dtype=np.float32),
            indexing="ij",
        )
        max_disp = 14.0 if lvl >= 2 else 22.0
        iters = 4 if lvl == 0 else 5
        win_sig = 3.2 if lvl == 0 else 2.6

        for _ in range(iters):
            # Warp B backward toward A using current (u, v)
            wx = np.clip(xx_base + u, 0, lw - 1)
            wy = np.clip(yy_base + v, 0, lh - 1)
            Bw = np.empty_like(B)
            for c in range(B.shape[2]):
                Bw[:, :, c] = map_coordinates(B[:, :, c], [wy, wx], order=1, mode="nearest")

            # Spatial gradients of Bw and temporal diff
            gx = np.gradient(Bw, axis=1)
            gy = np.gradient(Bw, axis=0)
            gt = Bw - A

            ixx = gaussian_filter(np.sum(gx * gx, axis=2), win_sig)
            iyy = gaussian_filter(np.sum(gy * gy, axis=2), win_sig)
            ixy = gaussian_filter(np.sum(gx * gy, axis=2), win_sig)
            ixt = gaussian_filter(np.sum(gx * gt, axis=2), win_sig)
            iyt = gaussian_filter(np.sum(gy * gt, axis=2), win_sig)

            reg = 0.06
            a11 = ixx + reg
            a22 = iyy + reg
            det = a11 * a22 - ixy * ixy + 1e-6
            du = -(a22 * ixt - ixy * iyt) / det
            dv = -(a11 * iyt - ixy * ixt) / det

            step = np.hypot(du, dv)
            clamp = np.minimum(1.0, 3.0 / np.maximum(step, 1e-6))
            u = np.clip(u + du * clamp, -max_disp, max_disp)
            v = np.clip(v + dv * clamp, -max_disp, max_disp)
            u = gaussian_filter(u, 1.4)
            v = gaussian_filter(v, 1.4)

    return u, v


def warp_rgba(im: np.ndarray, flow_x: np.ndarray, flow_y: np.ndarray, scale: float) -> np.ndarray:
    """Warp premultiplied RGBA backward by (-scale * flow)."""
    h, w = im.shape[:2]
    yy, xx = np.meshgrid(np.arange(h, dtype=np.float32), np.arange(w, dtype=np.float32), indexing="ij")
    sx = np.clip(xx - scale * flow_x, 0, w - 1)
    sy = np.clip(yy - scale * flow_y, 0, h - 1)

    f = im.astype(np.float32)
    a = f[:, :, 3:4] / 255.0
    p = np.concatenate([f[:, :, :3] * a, f[:, :, 3:4]], axis=2)
    out = np.empty_like(p)
    for c in range(4):
        out[:, :, c] = map_coordinates(p[:, :, c], [sy, sx], order=1, mode="constant", cval=0.0)
    oa = np.clip(out[:, :, 3], 0.0, 255.0)
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    nz = oa > 1.0
    rgb[nz] = np.clip(out[nz, :3] / (oa[nz, None] / 255.0), 0.0, 255.0)
    res = np.zeros((h, w, 4), dtype=np.uint8)
    res[:, :, :3] = rgb.astype(np.uint8)
    res[:, :, 3] = oa.astype(np.uint8)
    return res


def interpolate_pair(a: np.ndarray, b: np.ndarray, steps: int, flow_cache: dict) -> list[np.ndarray]:
    """Generate `steps` frames starting at `a` (t=0) and approaching `b` (t < 1)."""
    if steps <= 1:
        return [a]
    key = (id(a), id(b))
    if key not in flow_cache:
        u_ab, v_ab = compute_flow(a, b)
        u_ba, v_ba = compute_flow(b, a)
        flow_cache[key] = (u_ab, v_ab, u_ba, v_ba)
    u_ab, v_ab, u_ba, v_ba = flow_cache[key]

    frames = [a]
    for s in range(1, steps):
        t = s / steps
        wa = warp_rgba(a, u_ab, v_ab, t)
        wb = warp_rgba(b, u_ba, v_ba, 1.0 - t)

        fa = wa.astype(np.float32)
        fb = wb.astype(np.float32)
        aa = fa[:, :, 3] / 255.0
        ab = fb[:, :, 3] / 255.0

        # Occlusion-aware crispness weight: if two warped poses disagree strongly,
        # bias cleanly toward the closer keyframe instead of creating ghostly double lines.
        diff = np.mean(np.abs(fa[:, :, :3] * aa[:, :, None] - fb[:, :, :3] * ab[:, :, None]), axis=2) / 255.0
        alpha_diff = np.abs(aa - ab)
        mismatch = np.clip((diff * 1.8 + alpha_diff * 1.2 - 0.06) * 5.0, 0.0, 1.0)
        # Smooth S-curve transition for mismatched areas, linear for well-aligned areas
        crisp_t = 0.5 + 0.5 * np.tanh((t - 0.5) * 14.0)
        wt = t * (1.0 - mismatch) + crisp_t * mismatch
        wt = np.where(ab < 0.05, 0.0, np.where(aa < 0.05, 1.0, wt))

        pa = fa[:, :, :3] * aa[:, :, None]
        pb = fb[:, :, :3] * ab[:, :, None]
        pm = pa * (1.0 - wt[:, :, None]) + pb * wt[:, :, None]
        am = np.clip(aa * (1.0 - wt) + ab * wt, 0.0, 1.0)

        out = np.zeros_like(a)
        nz = am > 0.04
        out[nz, :3] = np.clip(pm[nz] / am[nz, None], 0, 255).astype(np.uint8)
        out[nz, 3] = np.clip(am[nz] * 255.0, 0, 255).astype(np.uint8)
        out[out[:, :, 3] < 16] = 0
        frames.append(out)
    return frames


def allocate_steps(n_segments: int, total_frames: int) -> list[int]:
    base = total_frames // n_segments
    rem = total_frames % n_segments
    return [base + (1 if i < rem else 0) for i in range(n_segments)]


def build_sequence(
    keyframes: list[np.ndarray],
    total_frames: int,
    closed_loop: bool,
    flow_cache: dict,
    post_fx: Callable[[np.ndarray, int, int], np.ndarray] | None = None,
) -> list[np.ndarray]:
    """Interpolate a sequence of keyframes into exact `total_frames` frames."""
    n = len(keyframes)
    if closed_loop:
        pairs = [(keyframes[i], keyframes[(i + 1) % n]) for i in range(n)]
        counts = allocate_steps(len(pairs), total_frames)
        out: list[np.ndarray] = []
        for (a, b), cnt in zip(pairs, counts):
            out.extend(interpolate_pair(a, b, cnt, flow_cache))
    else:
        pairs = [(keyframes[i], keyframes[i + 1]) for i in range(n - 1)]
        counts = allocate_steps(len(pairs), total_frames - 1)
        out = []
        for (a, b), cnt in zip(pairs, counts):
            out.extend(interpolate_pair(a, b, cnt, flow_cache))
        out.append(keyframes[-1].copy())

    assert len(out) == total_frames, f"Expected {total_frames}, got {len(out)}"
    if post_fx is not None:
        out = [post_fx(f, i, total_frames) for i, f in enumerate(out)]
    return out


def apply_micro_motion(frame: np.ndarray, idx: int, total: int, amp_y: float = 1.6, amp_x: float = 0.8) -> np.ndarray:
    """Apply subtle organic phase displacement so every frame stays alive and unique."""
    phase = 2.0 * np.pi * idx / max(1, total)
    h, w = frame.shape[:2]
    yy, xx = np.meshgrid(np.arange(h, dtype=np.float32), np.arange(w, dtype=np.float32), indexing="ij")
    # Upper-body/hair sway slightly stronger near top/sides, feet anchored at bottom
    y_norm = np.clip((FOOT_Y_WORK - yy) / 280.0, 0.0, 1.0)
    dy = np.sin(phase) * amp_y * y_norm
    dx = np.sin(phase + 0.8) * amp_x * (y_norm ** 1.3)
    # Tail tip extra flutter on right-lower region
    tail_zone = np.clip((xx - w * 0.60) / (w * 0.25), 0.0, 1.0) * np.clip((yy - h * 0.45) / (h * 0.35), 0.0, 1.0)
    dy = dy + np.cos(phase * 2.0) * 1.4 * tail_zone
    sx = np.clip(xx - dx, 0, w - 1)
    sy = np.clip(yy - dy, 0, h - 1)
    f = frame.astype(np.float32)
    a = f[:, :, 3:4] / 255.0
    p = np.concatenate([f[:, :, :3] * a, f[:, :, 3:4]], axis=2)
    out = np.empty_like(p)
    for c in range(4):
        out[:, :, c] = map_coordinates(p[:, :, c], [sy, sx], order=1, mode="constant", cval=0.0)
    oa = np.clip(out[:, :, 3], 0.0, 255.0)
    res = np.zeros_like(frame)
    nz = oa > 16
    res[nz, :3] = np.clip(out[nz, :3] / (oa[nz, None] / 255.0), 0, 255).astype(np.uint8)
    res[nz, 3] = oa[nz].astype(np.uint8)
    return res


def finalize_cell(work_rgba: np.ndarray) -> np.ndarray:
    """Downsample 288x384 -> 144x192 LANCZOS, clean <16 alpha, force 1px alpha==0 border."""
    im = Image.fromarray(work_rgba, mode="RGBA").resize((OUT_W, OUT_H), Image.Resampling.LANCZOS)
    arr = np.array(im, dtype=np.uint8)
    arr[arr[:, :, 3] < 16] = 0
    arr[0, :, :] = 0
    arr[-1, :, :] = 0
    arr[:, 0, :] = 0
    arr[:, -1, :] = 0
    return arr


def pack_png8(
    out_name: str,
    cells_work: list[np.ndarray],
    cols: int,
    rows: int,
) -> dict:
    """Assemble final cells, quantize to 256-color PNG-8, verify all atlas checks."""
    assert len(cells_work) == cols * rows, f"{out_name}: {len(cells_work)} != {cols}*{rows}"
    canvas = Image.new("RGBA", (cols * OUT_W, rows * OUT_H), (0, 0, 0, 0))
    for i, work in enumerate(cells_work):
        cell = finalize_cell(work)
        r, c = divmod(i, cols)
        canvas.paste(Image.fromarray(cell, mode="RGBA"), (c * OUT_W, r * OUT_H))

    # Quantize to crisp PNG-8 (mode P, 96 colors) with zero dithering to match ~160-360 KB project tier
    quantized = canvas.quantize(
        colors=96,
        method=Image.Quantize.FASTOCTREE,
        dither=Image.Dither.NONE,
    )
    out_path = WHALE_DIR / out_name
    tmp_path = out_path.with_suffix(".tmp.png")
    quantized.save(tmp_path, format="PNG", optimize=True, compress_level=9)
    os.replace(tmp_path, out_path)

    # Verify post-quantization PNG strictly matches check-animation-atlases.cjs
    with Image.open(out_path) as check_im:
        assert check_im.mode == "P", f"{out_name}: expected mode P, got {check_im.mode}"
        rgba = np.array(check_im.convert("RGBA"), dtype=np.uint8)
        expected_w, expected_h = cols * OUT_W, rows * OUT_H
        assert rgba.shape[:2] == (expected_h, expected_w)
        assert max(expected_w, expected_h) <= 2048
        for r in range(rows):
            hashes = set()
            for c in range(cols):
                tile = rgba[r * OUT_H : (r + 1) * OUT_H, c * OUT_W : (c + 1) * OUT_W]
                a = tile[:, :, 3]
                if (
                    np.any(a[0, :] != 0)
                    or np.any(a[-1, :] != 0)
                    or np.any(a[:, 0] != 0)
                    or np.any(a[:, -1] != 0)
                ):
                    raise AssertionError(f"{out_name} cell ({r},{c}) violates 1px border")
                opaque = int(np.sum(a >= 200))
                transp = int(np.sum(a == 0))
                area = OUT_W * OUT_H
                if opaque <= area * 0.08 or transp <= area * 0.15:
                    raise AssertionError(f"{out_name} cell ({r},{c}) density out of bounds: {opaque}/{transp}")
                hashes.add(hashlib.sha256(tile.tobytes()).hexdigest())
            if len(hashes) != cols:
                raise AssertionError(f"{out_name} row {r} has duplicate cell hashes: {len(hashes)}/{cols}")

    size_bytes = out_path.stat().st_size
    rgba_mib = round(cols * OUT_W * rows * OUT_H * 4 / (1024 * 1024), 4)
    print(f"OK {out_name:24} {cols}x{rows} ({cols*OUT_W}x{rows*OUT_H}) PNG-8 {size_bytes/1024:6.1f} KB (RGBA {rgba_mib} MiB)")
    return {
        "path": f"assets/whale/{out_name}",
        "width": cols * OUT_W,
        "height": rows * OUT_H,
        "columns": cols,
        "rows": rows,
        "bytes": size_bytes,
        "rgbaMiB": rgba_mib,
    }


def save_preview(name: str, cells_work: list[np.ndarray], cols: int, rows: int) -> None:
    """Save crisp visual contact sheet on checkerboard/soft dark slate to scratch for inspection."""
    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
    canvas = Image.new("RGBA", (cols * OUT_W, rows * OUT_H), (22, 32, 52, 255))
    for i, work in enumerate(cells_work):
        cell = Image.fromarray(finalize_cell(work), mode="RGBA")
        r, c = divmod(i, cols)
        canvas.alpha_composite(cell, (c * OUT_W, r * OUT_H))
    canvas.convert("RGB").save(SCRATCH_DIR / f"preview_{name}.jpg", quality=92)


def main() -> None:
    import sys
    only_idle = "--only" in sys.argv and "idle" in sys.argv
    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
    print("[1/4] Extracting & color-locking keyframe sheets...")

    # First extract anchor_master to measure canonical scale and cobalt profile
    anchor_raw = extract_sheet_cells(DEFAULT_BRAIN_DIR / SOURCE_FILES["anchor"][0], 1, 1)[0]
    target_cobalt = measure_cobalt_profile(anchor_raw)
    ays, _ = np.where(anchor_raw[:, :, 3] > 64)
    anchor_crop_h = int(ays.max()) - int(ays.min()) + 1
    # Target standing height in 288x384 working space (~338px -> 169px in 144x192)
    REF_H = 338.0
    anchor = register_cell(anchor_raw, REF_H, mode="stand")
    print(f"Canonical cobalt target RGB: {target_cobalt.round(1)}, REF_H={REF_H} (from {anchor_crop_h}px)")

    active_keys = ["idle"] if only_idle else [k for k in SOURCE_FILES if k != "anchor"]
    raw_sheets: dict[str, list[np.ndarray]] = {}
    for key in active_keys:
        fname, cols, rows = SOURCE_FILES[key]
        cells = extract_sheet_cells(DEFAULT_BRAIN_DIR / fname, cols, rows)
        raw_sheets[key] = [lock_palette(c, target_cobalt) for c in cells]

    def crop_h(c: np.ndarray) -> int:
        ys, _ = np.where(c[:, :, 3] > 64)
        return int(ys.max()) - int(ys.min()) + 1 if len(ys) else int(REF_H)

    sheet_stand_h: dict[str, float] = {}
    for key, cells in raw_sheets.items():
        if key in ("sleep", "peek", "greet"):
            sheet_stand_h[key] = float(max(crop_h(cells[0]), crop_h(cells[-1])))
        elif key == "dangle":
            sheet_stand_h[key] = float(np.median([crop_h(c) for c in cells]))
        else:
            sheet_stand_h[key] = float(np.percentile([crop_h(c) for c in cells], 75))

    def reg_stand(c: np.ndarray, key: str, dy: float = 0.0, dx: float = 0.0, h_scale: float = 1.0) -> np.ndarray:
        ch = crop_h(c)
        s = REF_H / max(1.0, sheet_stand_h[key])
        target_h = float(np.clip(ch * s * h_scale, REF_H * 0.62, WORK_H - 18))
        return register_cell(c, REF_H, mode="stand", dy_offset=dy, dx_offset=dx, target_h_override=target_h)

    flow_cache: dict = {}
    intro_outro_fx = lambda f, i, n: apply_micro_motion(f, i, n, 0.8, 0.35)

    print("[2/4] Synthesizing 24 FPS sequences...", flush=True)

    # 1. pet-idle-v3.png (8x4 = 32 frames)
    # Row 0 (0..3) has full ahoge + shoes; Row 1 (4..7) sits below Row 0 shoes so restore clean ahoge from anchor
    def reg_idle_cell(c: np.ndarray, idx: int) -> np.ndarray:
        if idx < 4:
            return reg_stand(c, "idle")
        # Row 1 cells have body height ~318px (missing ~20px top ahoge curve); align feet and graft anchor's ahoge cleanly
        reg = register_cell(c, REF_H, mode="stand", target_h_override=312.0)
        rys, _ = np.where(reg[:, :, 3] > 64)
        ays_anc, _ = np.where(anchor[:, :, 3] > 64)
        head_top = int(rys.min()) if len(rys) else 52
        # Anchor ahoge sits from y=24..56 above headband top; composite cleanly behind/above headband
        ahoge_h = max(0, head_top - 24 + 8)
        if ahoge_h > 0:
            src_y0 = int(ays_anc.min())
            src_y1 = min(WORK_H, src_y0 + ahoge_h)
            dst_y0 = max(6, head_top - (src_y1 - src_y0) + 10)
            slice_h = src_y1 - src_y0
            if dst_y0 + slice_h <= WORK_H:
                ahoge_pil = Image.fromarray(anchor[src_y0:src_y1, :, :], "RGBA")
                base_pil = Image.fromarray(reg, "RGBA")
                # Composite ahoge under existing headband edge so it blends seamlessly
                out_pil = Image.new("RGBA", (WORK_W, WORK_H), (0, 0, 0, 0))
                out_pil.paste(ahoge_pil, (0, dst_y0))
                out_pil.alpha_composite(base_pil)
                return np.array(out_pil, dtype=np.uint8)
        return reg

    idle_sheet_h_fixed = float(max(crop_h(raw_sheets["idle"][0]), crop_h(raw_sheets["idle"][3])))
    sheet_stand_h["idle"] = idle_sheet_h_fixed
    idle_k = [reg_idle_cell(c, i) for i, c in enumerate(raw_sheets["idle"])]
    # [Anchor, F0, F1, F0, F2, F3(blink), F2, F4, F5, F6, F7]
    idle_seq_k = [anchor, idle_k[0], idle_k[1], idle_k[0], idle_k[2], idle_k[3], idle_k[2], idle_k[4], idle_k[5], idle_k[6], idle_k[7]]
    idle_frames = build_sequence(idle_seq_k, 32, closed_loop=True, flow_cache=flow_cache, post_fx=lambda f, i, n: apply_micro_motion(f, i, n, 1.5, 0.7))

    if only_idle:
        m_idle = pack_png8("pet-idle-v3.png", idle_frames, 8, 4)
        save_preview("pet-idle-v3", idle_frames, 8, 4)
        existing = json.loads(METRICS_PATH.read_text(encoding="utf-8"))
        updated = [m_idle if m.get("path") == "assets/whale/pet-idle-v3.png" else m for m in existing]
        METRICS_PATH.write_text(json.dumps(updated, indent=2) + "\n", encoding="utf-8")
        print("Updated pet-idle-v3.png cleanly!")
        return

    # 2. pet-walk-v3.png (8x6 = 48 frames: walk 24 + dangle 24)
    walk_bounces = [0.0, 2.5, -3.0, -7.5, 0.0, 2.5, -3.0, -7.5]
    walk_k = [reg_stand(c, "walk", dy=walk_bounces[i]) for i, c in enumerate(raw_sheets["walk"])]
    walk_frames = build_sequence(walk_k, 24, closed_loop=True, flow_cache=flow_cache, post_fx=lambda f, i, n: apply_micro_motion(f, i, n, 1.4, 0.6))

    dangle_k = [register_cell(c, REF_H * 0.94, mode="center", dy_offset=(i % 2) * 3.0 - 1.5) for i, c in enumerate(raw_sheets["dangle"])]
    dangle_frames = build_sequence(dangle_k, 24, closed_loop=True, flow_cache=flow_cache, post_fx=lambda f, i, n: apply_micro_motion(f, i, n, 2.0, 1.5))

    # 3. pet-greet-v3.png (8x6 = 48 frames: wave 24 + happy 24)
    greet_r = raw_sheets["greet"]
    wave_k = [anchor, reg_stand(greet_r[0], "greet"), reg_stand(greet_r[1], "greet"), reg_stand(greet_r[2], "greet"), reg_stand(greet_r[1], "greet"), reg_stand(greet_r[2], "greet"), reg_stand(greet_r[3], "greet"), anchor]
    wave_frames = build_sequence(wave_k, 24, closed_loop=False, flow_cache=flow_cache, post_fx=lambda f, i, n: apply_micro_motion(f, i, n, 1.1, 0.5))

    happy_k = [
        anchor,
        reg_stand(greet_r[4], "greet", dy=4.0, h_scale=0.95),
        reg_stand(greet_r[5], "greet", dy=-14.0),
        reg_stand(greet_r[6], "greet", dy=-26.0),
        reg_stand(greet_r[5], "greet", dy=-12.0),
        reg_stand(greet_r[7], "greet", dy=3.0, h_scale=0.96),
        anchor,
    ]
    happy_frames = build_sequence(happy_k, 24, closed_loop=False, flow_cache=flow_cache, post_fx=lambda f, i, n: apply_micro_motion(f, i, n, 1.0, 0.4))

    # 4. pet-care-v3.png (8x8 = 64 frames: eat 32 + drink 32)
    eat_k = [reg_stand(c, "eat") for c in raw_sheets["eat"]]
    eat_seq = [anchor, eat_k[0], eat_k[1], eat_k[2], eat_k[3], eat_k[4], eat_k[5], eat_k[4], eat_k[5], eat_k[6], eat_k[7], anchor]
    eat_frames = build_sequence(eat_seq, 32, closed_loop=False, flow_cache=flow_cache, post_fx=lambda f, i, n: apply_micro_motion(f, i, n, 1.1, 0.5))

    drink_k = [reg_stand(c, "drink") for c in raw_sheets["drink"]]
    drink_seq = [anchor, drink_k[0], drink_k[1], drink_k[2], drink_k[3], drink_k[4], drink_k[3], drink_k[5], drink_k[6], drink_k[7], anchor]
    drink_frames = build_sequence(drink_seq, 32, closed_loop=False, flow_cache=flow_cache, post_fx=lambda f, i, n: apply_micro_motion(f, i, n, 1.1, 0.5))

    # 5. pet-rest-v3.png (8x9 = 72 frames: sleep 40 [10 intro, 20 loop, 10 outro] + study 32 [6 intro, 20 loop, 6 outro])
    sleep_k = [reg_stand(c, "sleep") for c in raw_sheets["sleep"]]
    sleep_intro = build_sequence([anchor, sleep_k[0], sleep_k[1], sleep_k[2], sleep_k[3], sleep_k[4]], 10, closed_loop=False, flow_cache=flow_cache, post_fx=intro_outro_fx)
    sleep_loop = build_sequence([sleep_k[4], sleep_k[5], sleep_k[6], sleep_k[7]], 20, closed_loop=True, flow_cache=flow_cache, post_fx=lambda f, i, n: apply_micro_motion(f, i, n, 1.4, 0.4))
    sleep_outro = build_sequence([sleep_k[4], sleep_k[8], sleep_k[9], sleep_k[10], sleep_k[11], anchor], 10, closed_loop=False, flow_cache=flow_cache, post_fx=intro_outro_fx)
    sleep_frames = sleep_intro + sleep_loop + sleep_outro

    study_k = [reg_stand(c, "study") for c in raw_sheets["study"]]
    study_intro = build_sequence([anchor, study_k[0], study_k[1]], 6, closed_loop=False, flow_cache=flow_cache, post_fx=intro_outro_fx)
    study_loop = build_sequence([study_k[1], study_k[2], study_k[3], study_k[4], study_k[5], study_k[2]], 20, closed_loop=True, flow_cache=flow_cache, post_fx=lambda f, i, n: apply_micro_motion(f, i, n, 1.1, 0.5))
    study_outro = build_sequence([study_k[1], study_k[6], study_k[7], anchor], 6, closed_loop=False, flow_cache=flow_cache, post_fx=intro_outro_fx)
    study_frames = study_intro + study_loop + study_outro

    # 6/7/8. 3 Dances (9x4 = 36 frames each)
    idol_k = [reg_stand(c, "dance_idol", dy=(-14.0 if i in (5, 9) else 0.0)) for i, c in enumerate(raw_sheets["dance_idol"])]
    idol_frames = build_sequence(idol_k, 36, closed_loop=True, flow_cache=flow_cache, post_fx=lambda f, i, n: apply_micro_motion(f, i, n, 1.2, 0.7))

    wiggle_k = [reg_stand(c, "dance_wiggle", dy=(-10.0 if i == 8 else 0.0), dx=(-6.0 if i in (1, 2, 6, 9) else (6.0 if i in (4, 5, 7, 10) else 0.0))) for i, c in enumerate(raw_sheets["dance_wiggle"])]
    wiggle_frames = build_sequence(wiggle_k, 36, closed_loop=True, flow_cache=flow_cache, post_fx=lambda f, i, n: apply_micro_motion(f, i, n, 1.3, 0.8))

    waltz_k = [reg_stand(c, "dance_waltz") for c in raw_sheets["dance_waltz"]]
    waltz_frames = build_sequence(waltz_k, 36, closed_loop=True, flow_cache=flow_cache, post_fx=lambda f, i, n: apply_micro_motion(f, i, n, 1.1, 0.6))

    # 9. pet-spin-v3.png (8x6 = 48 frames: spin 24 + hurt 24)
    spin_r = raw_sheets["spin"]
    sp_225 = spin_r[3][:, ::-1, :].copy()
    spin_k = [
        anchor,
        reg_stand(spin_r[1], "spin"),
        reg_stand(spin_r[2], "spin"),
        reg_stand(spin_r[3], "spin"),
        reg_stand(spin_r[4], "spin"),
        reg_stand(sp_225, "spin"),
        reg_stand(spin_r[6], "spin"),
        reg_stand(spin_r[7], "spin"),
    ]
    spin_frames = build_sequence(spin_k, 24, closed_loop=True, flow_cache=flow_cache, post_fx=lambda f, i, n: apply_micro_motion(f, i, n, 0.9, 0.4))

    hurt_k = [reg_stand(c, "hurt") for c in raw_sheets["hurt"]]
    hurt_seq = [anchor, hurt_k[0], hurt_k[1], hurt_k[2], hurt_k[3], hurt_k[4], hurt_k[5], hurt_k[6], hurt_k[7], anchor]
    hurt_frames = build_sequence(hurt_seq, 24, closed_loop=False, flow_cache=flow_cache, post_fx=lambda f, i, n: apply_micro_motion(f, i, n, 1.0, 0.5))

    # 10. pet-emote-v3.png (8x9 = 72 frames: cuddle 24 + heart 24 + pout 24)
    ch_k = [reg_stand(c, "cuddle_heart") for c in raw_sheets["cuddle_heart"]]
    cuddle_seq = [anchor, ch_k[0], ch_k[1], ch_k[2], ch_k[1], ch_k[3], anchor]
    cuddle_frames = build_sequence(cuddle_seq, 24, closed_loop=False, flow_cache=flow_cache, post_fx=lambda f, i, n: apply_micro_motion(f, i, n, 1.1, 0.5))

    heart_seq = [anchor, ch_k[4], ch_k[5], ch_k[6], ch_k[5], ch_k[7], anchor]
    heart_frames = build_sequence(heart_seq, 24, closed_loop=False, flow_cache=flow_cache, post_fx=lambda f, i, n: apply_micro_motion(f, i, n, 1.1, 0.5))

    pout_k = [reg_stand(c, "pout", dy=(-4.0 if i == 2 else (2.0 if i == 5 else 0.0))) for i, c in enumerate(raw_sheets["pout"])]
    pout_seq = [anchor, pout_k[0], pout_k[1], pout_k[2], pout_k[3], pout_k[4], pout_k[5], pout_k[6], pout_k[7], anchor]
    pout_frames = build_sequence(pout_seq, 24, closed_loop=False, flow_cache=flow_cache, post_fx=lambda f, i, n: apply_micro_motion(f, i, n, 1.0, 0.6))

    # 11. pet-chill-v3.png (11x8 = 88 frames: peek 32 [6 intro, 20 loop, 6 outro] + play_tail 32 + stretch 24)
    peek_k = [reg_stand(c, "peek") for c in raw_sheets["peek"]]
    peek_intro = build_sequence([anchor, peek_k[0], peek_k[1]], 6, closed_loop=False, flow_cache=flow_cache, post_fx=intro_outro_fx)
    peek_loop = build_sequence([peek_k[1], peek_k[2], peek_k[4], peek_k[3], peek_k[5]], 20, closed_loop=True, flow_cache=flow_cache, post_fx=lambda f, i, n: apply_micro_motion(f, i, n, 1.2, 0.5))
    peek_outro = build_sequence([peek_k[1], peek_k[6], peek_k[7], anchor], 6, closed_loop=False, flow_cache=flow_cache, post_fx=intro_outro_fx)
    peek_frames = peek_intro + peek_loop + peek_outro

    pts_k = [reg_stand(c, "playtail_stretch") for c in raw_sheets["playtail_stretch"]]
    play_tail_seq = [anchor, pts_k[0], pts_k[1], pts_k[2], pts_k[1], pts_k[2], pts_k[3], anchor]
    play_tail_frames = build_sequence(play_tail_seq, 32, closed_loop=False, flow_cache=flow_cache, post_fx=lambda f, i, n: apply_micro_motion(f, i, n, 1.1, 0.6))

    stretch_seq = [anchor, pts_k[4], pts_k[5], pts_k[6], pts_k[5], pts_k[7], anchor]
    stretch_frames = build_sequence(stretch_seq, 24, closed_loop=False, flow_cache=flow_cache, post_fx=lambda f, i, n: apply_micro_motion(f, i, n, 1.0, 0.4))

    print("[3/4] Packing & compressing 11 PNG-8 atlases...")
    atlases_spec = [
        ("pet-idle-v3.png", idle_frames, 8, 4),
        ("pet-walk-v3.png", walk_frames + dangle_frames, 8, 6),
        ("pet-greet-v3.png", wave_frames + happy_frames, 8, 6),
        ("pet-care-v3.png", eat_frames + drink_frames, 8, 8),
        ("pet-rest-v3.png", sleep_frames + study_frames, 8, 9),
        ("pet-danceidol-v3.png", idol_frames, 9, 4),
        ("pet-dancewiggle-v3.png", wiggle_frames, 9, 4),
        ("pet-dancewaltz-v3.png", waltz_frames, 9, 4),
        ("pet-spin-v3.png", spin_frames + hurt_frames, 8, 6),
        ("pet-emote-v3.png", cuddle_frames + heart_frames + pout_frames, 8, 9),
        ("pet-chill-v3.png", peek_frames + play_tail_frames + stretch_frames, 11, 8),
    ]

    whale_metrics: list[dict] = []
    for fname, frames, cols, rows in atlases_spec:
        whale_metrics.append(pack_png8(fname, frames, cols, rows))
        save_preview(fname.replace(".png", ""), frames, cols, rows)

    print("[4/4] Updating atlas-metrics.json...")
    existing = json.loads(METRICS_PATH.read_text(encoding="utf-8"))
    kept = [m for m in existing if not str(m.get("path", "")).startswith("assets/whale/")]
    METRICS_PATH.write_text(json.dumps(kept + whale_metrics, indent=2) + "\n", encoding="utf-8")
    print(f"Done! Wrote {len(whale_metrics)} PNG-8 whale atlases and previews in {SCRATCH_DIR}")


if __name__ == "__main__":
    main()
