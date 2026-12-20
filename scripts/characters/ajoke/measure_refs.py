"""Measure Ajoke's reference sheets into per-centimetre silhouette profiles.

Usage:  python3 -I measure_refs.py <dir with front.jpg side.jpg back.jpg q34.jpg> <out.json> [maskdir]

The sheets are 1728x2304 with a 1.58 m height bar. The grey grid lines span
x ~300..1480; the topmost line marks 1.58 m (top of the gele) and the lowest
marks the floor. The script finds both lines, segments the figure (the paper
is a low-saturation cream, the figure is saturated or dark), keeps the
connected figure, fills its holes, and writes, for every centimetre of height:

  front/back: runs  [[x0, x1], ...] in metres, x measured from the midline,
              +x = screen right. Front: screen right is her LEFT.
  side:       runs  [[y0, y1], ...] in metres from the ankle line,
              +y = screen right = her front (she faces screen right).

Only numpy and Pillow are needed.
"""
import json
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

H = 1.58


def grid_rows(a):
    """Rows of the grey grid lines, from a column right of the figure."""
    best = None
    for x in range(1420, 1490, 5):
        col = a[:, x, :].sum(1)
        bg = np.median(col)
        rows = np.where(col < bg - 45)[0]
        groups, s, p = [], None, None
        for r in rows:
            if s is None:
                s = r
            elif r != p + 1:
                groups.append((s + p) / 2)
                s = r
            p = r
        if s is not None:
            groups.append((s + p) / 2)
        if best is None or len(groups) > len(best):
            best = groups
    return best[0], best[-1]


def figure_mask(a, top, floor, max_hole=4000):
    rgb = a.astype(np.float32)
    mx = rgb.max(2)
    mn = rgb.min(2)
    sat = (mx - mn) / np.maximum(mx, 1)
    val = mx / 255.0
    m = (sat > 0.22) | (val < 0.50)
    # keep the grid area only: no bar, no caption
    m[: int(top) - 25, :] = False
    m[int(floor) + 60 :, :] = False
    m[:, :300] = False
    m[:, 1490:] = False
    img = Image.fromarray((m * 255).astype(np.uint8))
    # close small gaps (thin highlights), then open specks
    img = img.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(5))
    img = img.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))
    m = np.asarray(img) > 127
    # largest component: flood from the densest row's middle
    ys, xs = np.nonzero(m)
    cy = int(np.median(ys))
    row = np.nonzero(m[cy])[0]
    cx = int(row[len(row) // 2])
    lab = Image.fromarray((m * 255).astype(np.uint8)).copy()  # floodfill needs its own buffer
    ImageDraw.floodfill(lab, (cx, cy), 128)
    comp = np.asarray(lab) == 128
    # fill small holes only (eye whites, highlights); a large enclosed gap,
    # such as the floor between the feet behind the contact shadow, stays open
    inv = Image.fromarray(np.where(comp, 255, 0).astype(np.uint8)).copy()
    ImageDraw.floodfill(inv, (0, 0), 64)
    holes = np.asarray(inv) == 0
    work = Image.fromarray(np.where(holes, 255, 0).astype(np.uint8)).copy()
    out = comp.copy()
    hy, hx = np.nonzero(holes)
    done = np.zeros_like(holes)
    for y, x in zip(hy, hx):
        if done[y, x]:
            continue
        ImageDraw.floodfill(work, (int(x), int(y)), 100)
        reg = np.asarray(work) == 100
        done |= reg
        if reg.sum() < max_hole:
            out |= reg
        work = Image.fromarray(np.where(reg, 0, np.asarray(work)).astype(np.uint8)).copy()
    return out


def runs(row):
    idx = np.nonzero(row)[0]
    if len(idx) == 0:
        return []
    out, s, p = [], idx[0], idx[0]
    for i in idx[1:]:
        if i != p + 1:
            out.append((s, p))
            s = i
        p = i
    out.append((s, p))
    return out


def main():
    src, dst = sys.argv[1], sys.argv[2]
    maskdir = sys.argv[3] if len(sys.argv) > 3 else None
    res = {"height_m": H, "views": {}}
    for name in ["front", "side", "back", "q34"]:
        a = np.asarray(Image.open(f"{src}/{name}.jpg").convert("RGB"))
        top, floor = grid_rows(a)
        ppm = (floor - top) / H
        m = figure_mask(a, top, floor)
        if maskdir:
            Image.fromarray((m * 255).astype(np.uint8)).save(f"{maskdir}/{name}-mask.png")
        ys = np.nonzero(m.any(1))[0]
        fig_top, fig_bot = int(ys[0]), int(ys[-1])
        # horizontal reference
        if name in ("front", "back", "q34"):
            # midline: mean centre of the underskirt rows 0.20..0.30 m
            cs = []
            for h in np.arange(0.20, 0.30, 0.01):
                y = int(round(floor - h * ppm))
                r = runs(m[y])
                if r:
                    big = max(r, key=lambda t: t[1] - t[0])
                    cs.append((big[0] + big[1]) / 2)
            cx = float(np.mean(cs))
        else:
            # ankle line: centre of the leg columns at 0.06..0.10 m
            cs = []
            for h in np.arange(0.06, 0.10, 0.005):
                y = int(round(floor - h * ppm))
                r = runs(m[y])
                if r:
                    cs.append((min(t[0] for t in r) + max(t[1] for t in r)) / 2)
            cx = float(np.mean(cs))
        prof = []
        for cm in range(0, 171):
            h = cm / 100
            y = int(round(floor - h * ppm))
            if y < 0 or y >= m.shape[0]:
                prof.append([])
                continue
            r = runs(m[y])
            prof.append([[round((x0 - cx) / ppm, 4), round((x1 + 1 - cx) / ppm, 4)] for x0, x1 in r])
        res["views"][name] = {
            "top_px": top,
            "floor_px": floor,
            "px_per_m": round(ppm, 2),
            "centre_px": round(cx, 1),
            "figure_top_m": round((floor - fig_top) / ppm, 4),
            "figure_bottom_m": round((floor - fig_bot) / ppm, 4),
            "runs_per_cm": prof,
        }
        print(f"{name}: top {top} floor {floor} {ppm:.1f} px/m centre {cx:.1f} "
              f"figure {res['views'][name]['figure_bottom_m']:.3f}..{res['views'][name]['figure_top_m']:.3f} m")
    with open(dst, "w") as f:
        json.dump(res, f)


if __name__ == "__main__":
    main()
