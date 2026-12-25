"""Build Ajoke as layered, quad-dominant meshes from landmarks.json and export a GLB.

Headless:   python3 build_ajoke.py [outdir]          (needs `pip install bpy==5.3.1`)
In Blender: open this file in the Text Editor, set AJOKE_DIR below, Run Script.

Writes <outdir>/ajoke.glb (subdivided, what PJ Studio imports), ajoke-cage.glb
(the unsubdivided cage) and ajoke.blend (the quad source, modifiers live).
Default outdir: pj-studio/characters/ajoke in this repository.

Axes: Blender Z up, +X her left, -Y her front, origin on the floor midway between
the ankles. The glTF exporter turns this into Y up with her facing +Z.

Everything is built from numbers in landmarks.json; nothing is sculpted by hand.
The body is one welded, all-quad mesh made by box modelling: a torso-neck-head
loft with arm sockets and leg holes, limbs bridged into them, a palm with five
finger tubes, and feet the legs drop into. Clothes are separate shells offset from
that body; each object has one material, because PJ Studio keeps one per mesh.
"""
import json
import math
import os
import sys

import bpy  # first: bmesh and mathutils load with it
import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

AJOKE_DIR = os.environ.get("AJOKE_DIR") or os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(AJOKE_DIR, "..", "..", ".."))
OUT = (sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith("-")
       else os.path.join(REPO, "pj-studio", "characters", "ajoke"))
L = json.load(open(os.path.join(AJOKE_DIR, "landmarks.json")))
B, G, C = L["body"], L["garments"], L["colors"]
N = 32  # columns around the torso, neck and head; column 0 is the front centre
TAU = math.tau


# ---------------------------------------------------------------- mesh builder
class MB:
    """Vertices and quads, built by index; unused vertices are dropped on output."""

    def __init__(self):
        self.v, self.f = [], []

    def add(self, p):
        self.v.append(Vector(p))
        return len(self.v) - 1

    def ring(self, pts):
        return [self.add(p) for p in pts]

    def quad(self, a, b, c, d):
        self.f.append((a, b, c, d))

    def bridge(self, A, Bl):
        n = len(A)
        for j in range(n):
            self.f.append((A[j], A[(j + 1) % n], Bl[(j + 1) % n], Bl[j]))

    def centroid(self, loop):
        c = Vector()
        for i in loop:
            c += self.v[i]
        return c / len(loop)

    def normal(self, loop):
        n = Vector()
        for k in range(len(loop)):
            a, b = self.v[loop[k]], self.v[loop[(k + 1) % len(loop)]]
            n += Vector(((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
        return n.normalized()

    def bridge_best(self, A, Bl):
        """Bridge two loops of equal length, choosing the shift and direction that twist least."""
        n = len(A)
        best = None
        for rev in (False, True):
            Bo = list(reversed(Bl)) if rev else list(Bl)
            for s in range(n):
                d = sum((self.v[A[j]] - self.v[Bo[(j + s) % n]]).length_squared for j in range(n))
                if best is None or d < best[0]:
                    best = (d, [Bo[(j + s) % n] for j in range(n)])
        self.bridge(A, best[1])

    def cap(self, loop, a, b, outward, dome):
        """All-quad Coons cap over a loop of 2(a+b) vertices that starts at a corner."""
        assert len(loop) == 2 * (a + b)
        g = [[None] * (b + 1) for _ in range(a + 1)]
        k = 0
        for i in range(a + 1):
            g[i][0] = loop[k]; k += 1
        k -= 1
        for j in range(b + 1):
            g[a][j] = loop[k]; k += 1
        k -= 1
        for i in range(a, -1, -1):
            g[i][b] = loop[k % len(loop)]; k += 1
        k -= 1
        for j in range(b, -1, -1):
            g[0][j] = loop[k % len(loop)]; k += 1
        P = lambda i, j: self.v[g[i][j]]
        out = Vector(outward).normalized()
        for i in range(1, a):
            for j in range(1, b):
                u, w = i / a, j / b
                p = ((1 - w) * P(i, 0) + w * P(i, b) + (1 - u) * P(0, j) + u * P(a, j)
                     - ((1 - u) * (1 - w) * P(0, 0) + u * (1 - w) * P(a, 0) + (1 - u) * w * P(0, b) + u * w * P(a, b)))
                bump = (1 - (2 * u - 1) ** 2) * (1 - (2 * w - 1) ** 2)
                g[i][j] = self.add(p + out * dome * bump)
        for i in range(a):
            for j in range(b):
                self.quad(g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1])
        return g


def mirror_x(p):
    return Vector((-p[0], p[1], p[2]))


def rot(axis, deg):
    return Matrix.Rotation(math.radians(deg), 3, Vector(axis).normalized())


# ------------------------------------------------------------- body surface
def lerp_rows(rows, z):
    """Interpolate a [z, ...] table at z, clamped at its ends."""
    if z <= rows[0][0]:
        return rows[0][1:]
    if z >= rows[-1][0]:
        return rows[-1][1:]
    for a, b in zip(rows, rows[1:]):
        if a[0] <= z <= b[0]:
            t = (z - a[0]) / (b[0] - a[0])
            return [x + (y - x) * t for x, y in zip(a[1:], b[1:])]


def spow(c, p):
    return math.copysign(abs(c) ** (2.0 / p), c)


def ring_pt(theta, hx, yf, yb, p, xr=None):
    """Point on a superellipse ring; theta 0 is the front (-Y), increasing toward +X."""
    s, c = math.sin(theta), math.cos(theta)
    x = spow(s, p) * (hx if s >= 0 or xr is None else xr)
    y = -spow(c, p) * (yf if c >= 0 else yb)
    return x, y


def body_xy(theta, z, extra=0.0):
    hx, yf, yb, p = lerp_rows(B["torso"], z)
    x, y = ring_pt(theta, hx, yf, yb, p)
    if extra:
        r = math.hypot(x, y)
        x, y = x * (r + extra) / r, y * (r + extra) / r
    return x, y


def neck_z(theta):
    nl = L["landmarks"]["neckline"]
    c = math.cos(theta)
    return nl["side"] - (nl["side"] - nl["front"]) * max(0.0, c) ** 1.2 + (nl["back"] - nl["side"]) * max(0.0, -c)


# ------------------------------------------------------------------- tubes
def frame(t, hint):
    t = t.normalized()
    e1 = (hint - hint.dot(t) * t).normalized()
    return t, e1, t.cross(e1)


def tube(mb, loop, stations, hint, blend=2):
    """Grow a tube from a hole loop. stations: (centre, tangent, r1 along hint, r2[, r1 on the
    negative side, r2 on the negative side]).
    Each loop vertex keeps its angle around the axis, so the tube does not twist.
    Returns the list of rings (index lists), the loop first."""
    c0 = mb.centroid(loop)
    n0 = mb.normal(loop)
    if n0.dot(stations[0][0] - c0) < 0:
        n0 = -n0
    _, a1, a2 = frame(n0, hint)
    offs = [mb.v[i] - c0 for i in loop]
    ang = [math.atan2(o.dot(a2), o.dot(a1)) for o in offs]
    rings = [loop]
    for k, st in enumerate(stations):
        cen, tan, r1, r2 = st[0], st[1], st[2], st[3]
        r1n = st[4] if len(st) > 4 and st[4] is not None else r1
        r2n = st[5] if len(st) > 5 and st[5] is not None else r2
        _, e1, e2 = frame(tan, hint)
        w = min(1.0, (k + 1) / blend)
        pts = []
        for j, phi in enumerate(ang):
            ca, sa = math.cos(phi), math.sin(phi)
            ell = cen + (r1 if ca >= 0 else r1n) * ca * e1 + (r2 if sa >= 0 else r2n) * sa * e2
            # first stations: keep some of the hole's own shape, carried along
            o = offs[j]
            carry = cen + o.dot(a1) * e1 * 0.92 + o.dot(a2) * e2 * 0.92
            pts.append(carry.lerp(ell, w))
        rings.append(mb.ring(pts))
        mb.bridge(rings[-2], rings[-1])
    return rings


def path_tangents(pts):
    out = []
    for k in range(len(pts)):
        a = pts[max(k - 1, 0)]
        b = pts[min(k + 1, len(pts) - 1)]
        out.append((b - a).normalized())
    return out


# --------------------------------------------------------------------- body
def build_body():
    mb = MB()
    rows = B["torso"]
    R = len(rows)
    th = [TAU * j / N for j in range(N)]
    grid = []
    for r, (z, hx, yf, yb, p) in enumerate(rows):
        grid.append(mb.ring([(*ring_pt(t, hx, yf, yb, p), z) for t in th]))
    # nose: push the front columns forward on the nose rows
    for z, c0, c1 in B["nose"]:
        r = min(range(R), key=lambda i: abs(rows[i][0] - z))
        for j, amt in ((0, c0), (1, c1), (N - 1, c1), (2, c1 * 0.35), (N - 2, c1 * 0.35)):
            mb.v[grid[r][j]].y -= amt
    # cheeks: push the front-side columns out on the cheek rows
    for z, *amts in B.get("cheeks", []):
        r = min(range(R), key=lambda i: abs(rows[i][0] - z))
        for c, amt in zip((3, 4, 5), amts):
            for j in (c, N - c):
                v = mb.v[grid[r][j]]
                d = Vector((v.x, v.y, 0)).normalized()
                mb.v[grid[r][j]] = v + d * amt
    # arm sockets: 4 columns x 4 rows on each side
    sr = B["socket_rows"]
    holes = {}
    sockets = {}
    for side, j0 in ((1, 6), (-1, 22)):
        cells = {(r, (j0 + c) % N) for r in range(sr[0], sr[-1]) for c in range(4)}
        holes.update({k: side for k in cells})
        r0, r1 = sr[0], sr[-1]
        loop = ([grid[r0][(j0 + c) % N] for c in range(5)]
                + [grid[r][(j0 + 4) % N] for r in range(r0 + 1, r1)]
                + [grid[r1][(j0 + c) % N] for c in range(4, -1, -1)]
                + [grid[r][j0 % N] for r in range(r1 - 1, r0, -1)])
        sockets[side] = loop
    for r in range(R - 1):
        for j in range(N):
            if (r, j) in holes:
                continue
            mb.quad(grid[r][j], grid[r][(j + 1) % N], grid[r + 1][(j + 1) % N], grid[r + 1][j])
    # crown cap (8 x 8 quads, starting at the corner column 28)
    top = grid[-1]
    loop = [top[(28 + k) % N] for k in range(N)]
    mb.cap(loop, 8, 8, (0, 0, 1), B["crown_dome"])
    # pelvis cap with two leg holes (3 x 5 cells each)
    bot = grid[0]
    loop = [bot[(28 + k) % N] for k in range(N)]
    cap = cap_with_holes(mb, loop, 8, 8, (0, 0, -1), 0.026, [((0, 3), (1, 6)), ((5, 8), (1, 6))])
    legs = {1: cap[1], -1: cap[0]}
    # arms and hands
    for side in (1, -1):
        build_arm(mb, sockets[side], side)
        build_leg(mb, legs[side], side)
    return mb


def cap_with_holes(mb, loop, a, b, outward, dome, holes):
    """Coons grid over a loop with rectangular cells left open; returns each hole's loop."""
    g = [[None] * (b + 1) for _ in range(a + 1)]
    k = 0
    for i in range(a + 1):
        g[i][0] = loop[k]; k += 1
    k -= 1
    for j in range(b + 1):
        g[a][j] = loop[k]; k += 1
    k -= 1
    for i in range(a, -1, -1):
        g[i][b] = loop[k % len(loop)]; k += 1
    k -= 1
    for j in range(b, -1, -1):
        g[0][j] = loop[k % len(loop)]; k += 1
    P = lambda i, j: mb.v[g[i][j]]
    out = Vector(outward).normalized()
    for i in range(1, a):
        for j in range(1, b):
            u, w = i / a, j / b
            p = ((1 - w) * P(i, 0) + w * P(i, b) + (1 - u) * P(0, j) + u * P(a, j)
                 - ((1 - u) * (1 - w) * P(0, 0) + u * (1 - w) * P(a, 0) + (1 - u) * w * P(0, b) + u * w * P(a, b)))
            bump = (1 - (2 * u - 1) ** 2) * (1 - (2 * w - 1) ** 2)
            g[i][j] = mb.add(p + out * dome * bump)
    skip = set()
    loops = []
    for (i0, i1), (j0, j1) in holes:
        for i in range(i0, i1):
            for j in range(j0, j1):
                skip.add((i, j))
        lp = ([g[i][j0] for i in range(i0, i1 + 1)] + [g[i1][j] for j in range(j0 + 1, j1 + 1)]
              + [g[i][j1] for i in range(i1 - 1, i0 - 1, -1)] + [g[i0][j] for j in range(j1 - 1, j0, -1)])
        loops.append(lp)
    for i in range(a):
        for j in range(b):
            if (i, j) not in skip:
                mb.quad(g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1])
    return loops


def two_bone(S, W, la, lb, pole):
    d = W - S
    L_ = d.length
    u = d / L_
    if L_ >= la + lb - 1e-6:
        return S + u * la
    x = (la * la - lb * lb + L_ * L_) / (2 * L_)
    h = math.sqrt(max(la * la - x * x, 0.0))
    n = (pole - pole.dot(u) * u).normalized()
    return S + u * x + n * h


def arm_joints(side):
    sx = Vector((side, 1, 1))
    S = Vector(B["shoulder"]) * 1
    W = Vector(B["wrist"]) * 1
    S.x *= side
    W.x *= side
    pole = Vector(B["elbow_pole"])
    pole.x *= side
    E = two_bone(S, W, B["upper_arm"], B["forearm"], pole)
    F = Vector(B["fingertip"])
    F.x *= side
    return S, E, W, F


def build_arm(mb, socket, side):
    S, E, W, F = arm_joints(side)

    def at(t):
        return S.lerp(E, t) if t <= 1 else E.lerp(W, t - 1)

    def dir_at(t):
        return (E - S).normalized() if t < 1 else (W - E).normalized()

    c0 = mb.centroid(socket)
    out = Vector((side, 0, 0))
    first = Vector((c0.x + side * 0.028, c0.y + 0.012, c0.z - 0.012))
    st = [(first, (out * 0.55 + dir_at(0.2) * 0.45).normalized(), 0.064, 0.064)]
    for t, rl, rm, rfb in B["arm"]:
        tan = dir_at(t) if abs(t - 1) > 1e-6 else ((E - S).normalized() + (W - E).normalized()).normalized()
        # hint is the front (-Y); r1 is front-back, r2 lateral (e2 = tangent x front)
        # e2 = tangent x front points to -X on both arms, so on the left arm the lateral
        # side is e2's negative side and on the right arm its positive side
        st.append((at(t), tan, rfb, rm if side > 0 else rl, None, rl if side > 0 else rm))
    hint = Vector((0, -1, 0))
    rings = tube(mb, socket, st, hint, blend=2)
    build_hand(mb, rings[-1], side, S, E, W, F)


def hand_frame(side, E, W, F):
    u = (F - W).normalized()
    front = Vector((0, -1, 0))
    a = (front - front.dot(u) * u).normalized()  # across the palm, toward the thumb (front)
    n = u.cross(a)                               # dorsal or palmar, fixed below
    medial = Vector((-side, 0, 0))
    if n.dot(medial) > 0:                         # make n the back of the hand (lateral)
        n = -n
    # relaxed stand: the back of the hand turns toward the front, the thumb toward the thigh
    ph = math.radians(B["hand"].get("pronate_deg", 0.0))
    a, n = a * math.cos(ph) - n * math.sin(ph), n * math.cos(ph) + a * math.sin(ph)
    return u, a, n


def build_hand(mb, wrist, side, S, E, W, F):
    H = B["hand"]
    u, a, n = hand_frame(side, E, W, F)
    fw = [f["width"] for f in H["fingers"]]
    gap = H["gap"]
    Wk = sum(fw) + 3 * gap
    # across positions, radial (+a) to ulnar (-a)
    s = [Wk / 2]
    for i, f in enumerate(fw):
        s.append(s[-1] - f)
        if i < 3:
            s.append(s[-1] - gap)
    rings_pts = []
    for d, width, thick in H["palm"]:
        sc = width / Wk
        pts = []
        top = []
        for i, si in enumerate(s):
            corner = i in (0, 7)
            nn = thick / 2 * (0.78 if corner else 1.0) + thick * 0.12 * (1 - (2 * si / Wk) ** 2)
            aa = si * sc + (math.copysign(thick * 0.10, si) if corner else 0)
            top.append((aa, nn))
        bot = [(aa, -thick / 2 * (0.78 if i in (0, 7) else 1.0)) for i, (aa, _) in enumerate(top)]
        seq = top + list(reversed(bot))
        base = W + u * d
        pts = [base + a * aa + n * nn for aa, nn in seq]
        rings_pts.append(pts)
    # knuckle arc: shift the last ring along u by each finger's base offset
    offs = [f["base"] for f in H["fingers"]]
    for i in range(8):
        fo = offs[i // 2]
        rings_pts[-1][i] = rings_pts[-1][i] + u * fo
        rings_pts[-1][15 - i] = rings_pts[-1][15 - i] + u * fo
    # map the wrist ring onto the rectangle order with the least twist
    best = None
    P0 = rings_pts[0]
    for rev in (False, True):
        for sh in range(16):
            idx = [(sh + (-k if rev else k)) % 16 for k in range(16)]
            dd = sum((mb.v[wrist[idx[k]]] - P0[k]).length_squared for k in range(16))
            if best is None or dd < best[0]:
                best = (dd, idx)
    order = best[1]
    wr = [wrist[order[k]] for k in range(16)]
    prev = wr
    palm = []
    for pts in rings_pts:
        rg = mb.ring(pts)
        mb.bridge(prev, rg)
        palm.append(rg)
        prev = rg
    # the thumb hole replaces one quad on the radial side between palm rings 0 and 1:
    # remove the face bridging palm[0][0]-palm[0][15] / palm[1][15]-palm[1][0]
    p0, p1 = palm[0], palm[1]
    tf = None
    for fi, f in enumerate(mb.f):
        if set(f) == {p0[0], p0[15], p1[15], p1[0]}:
            tf = fi
    del mb.f[tf]
    thumb_loop = [p0[0], p1[0], p1[15], p0[15]]
    # distal cap: finger holes at cells 0, 2, 4, 6; webbing quads at 1, 3, 5
    last = palm[-1]
    finger_loops = []
    for i in range(7):
        q = [last[i], last[i + 1], last[14 - i], last[15 - i]]
        if i % 2 == 0:
            finger_loops.append(q)
        else:
            mb.quad(*q)
    for fi, (f, lp) in enumerate(zip(H["fingers"], finger_loops)):
        build_finger(mb, lp, u, a, n, f, H["finger_thickness"])
    build_thumb(mb, thumb_loop, u, a, n, H["thumb"])


def build_finger(mb, loop, u, a, n, f, thick):
    base = mb.centroid(loop)
    L_, w = f["length"], f["width"]
    segs = [0.45 * L_, 0.30 * L_, 0.25 * L_]
    curl = f["curl"]
    d, nn = u.copy(), n.copy()
    # flexion bends toward the palm (-n): pick the rotation sense that does that on this hand
    sgn = 1.0 if a.cross(u).dot(n) < 0 else -1.0

    def bend(v, deg):
        return rot(a, deg * sgn) @ v
    d, nn = bend(d, curl[0]), bend(nn, curl[0])
    p = base.copy()
    stations = []
    hw, ht = w / 2, thick / 2
    sizes = [(1.0, 1.0), (0.95, 0.92), (0.90, 0.88), (0.86, 0.84), (0.82, 0.80), (0.70, 0.66)]
    pts = []
    # knuckle, proximal mid, PIP, middle mid, DIP, distal, tip
    p = p + d * 0.010
    pts.append((p.copy(), d.copy(), nn.copy(), 1.02, 1.08))
    p = p + d * (segs[0] - 0.010) * 0.5
    pts.append((p.copy(), d.copy(), nn.copy(), 0.96, 0.94))
    p = p + d * (segs[0] - 0.010) * 0.5
    pts.append((p.copy(), d.copy(), nn.copy(), 1.0, 1.0))
    d, nn = bend(d, curl[1]), bend(nn, curl[1])
    p = p + d * segs[1] * 0.5
    pts.append((p.copy(), d.copy(), nn.copy(), 0.90, 0.88))
    p = p + d * segs[1] * 0.5
    pts.append((p.copy(), d.copy(), nn.copy(), 0.90, 0.88))
    d, nn = bend(d, curl[2]), bend(nn, curl[2])
    p = p + d * segs[2] * 0.55
    pts.append((p.copy(), d.copy(), nn.copy(), 0.86, 0.80))
    p = p + d * segs[2] * 0.35
    pts.append((p.copy(), d.copy(), nn.copy(), 0.62, 0.55))
    prev = loop
    for c, dd, nv, sw, st in pts:
        aa = a * hw * sw
        nb = nv * ht * st
        rg = mb.ring([c + aa + nb, c - aa + nb, c - aa - nb, c + aa - nb])
        mb.bridge(prev, rg)
        prev = rg
    mb.quad(*prev)


def build_thumb(mb, loop, u, a, n, T):
    base = mb.centroid(loop)
    dirn = (u * math.cos(math.radians(T["spread_deg"])) + a * math.sin(math.radians(T["spread_deg"]))).normalized()
    dirn = rot(dirn.cross(n), -T["palmar_deg"]) @ dirn
    sgn = 1.0 if a.cross(u).dot(n) < 0 else -1.0
    b2 = (n - n.dot(dirn) * dirn).normalized()   # dorsal side of the thumb
    b1 = b2.cross(dirn)                           # along the palm, distal
    if b1.dot(u) < 0:
        b1 = -b1
    Lt, w = T["length"], T["width"]
    marks = [(0.020, 1.25, 1.10), (0.040, 1.02, 0.95), (0.058, 0.95, 0.90), (0.072, 1.0, 0.95),
             (0.086, 0.90, 0.85), (0.096, 0.62, 0.55)]
    prev = loop
    d = dirn.copy()
    for k, (dist, sw, st) in enumerate(marks):
        if k == 3:
            d = rot(a, T["curl"][1] * sgn) @ d
        c = base + dirn * min(dist, 0.058) + d * max(dist - 0.058, 0)
        hb1, hb2 = b1 * w / 2 * sw, b2 * w / 2 * st * 0.85
        rg = mb.ring([c - hb1 + hb2, c + hb1 + hb2, c + hb1 - hb2, c - hb1 - hb2])
        mb.bridge(prev, rg)
        prev = rg
    mb.quad(*prev)



def foot_rings(mb, side):
    A = Vector(B["ankle"])
    A.x *= side
    splay = math.radians(L["landmarks"]["sandal"]["splay_deg"]) * side
    fwd = Vector((math.sin(splay), -math.cos(splay), 0))
    lat = Vector((math.cos(splay), math.sin(splay), 0))
    rings = []
    for y, hw, zb, zt in B["foot"]:
        c = Vector((A.x, A.y, 0)) - fwd * y
        pts = []
        zm, hh = (zb + zt) / 2, (zt - zb) / 2
        for j in range(16):
            psi = TAU * j / 16
            sx_, cz = math.sin(psi), -math.cos(psi)
            pz = 4.0 if cz < 0 else 2.3
            off = lat * spow(sx_, 2.4) * hw
            pts.append(c + off + Vector((0, 0, zm + spow(cz, pz) * hh)))
        rings.append(mb.ring(pts))
    return rings, fwd, lat


def build_leg(mb, hole, side):
    rings, fwd, lat = foot_rings(mb, side)
    R = len(rings)
    holes = {(r, j) for r in range(1, 5) for j in range(6, 10)}
    for r in range(R - 1):
        for j in range(16):
            if (r, j) in holes:
                continue
            mb.quad(rings[r][j], rings[r][(j + 1) % 16], rings[r + 1][(j + 1) % 16], rings[r + 1][j])
    ankle_loop = ([rings[1][j] for j in range(6, 11)] + [rings[r][10] for r in range(2, 5)]
                  + [rings[5][j] for j in range(10, 5, -1)] + [rings[r][6] for r in range(4, 1, -1)])
    mb.cap([rings[0][(2 + k) % 16] for k in range(16)], 4, 4, fwd * -1, 0.006)
    mb.cap([rings[-1][(2 + k) % 16] for k in range(16)], 4, 4, fwd, B["toe_dome"])
    # leg tube from the pelvis hole down to the ankle, then into the foot
    pts = [Vector((x * side, y, z)) for z, rl, rfb, x, y in B["leg"]]
    tans = path_tangents([mb.centroid(hole)] + pts)[1:]
    st = [(p, t, rl, rfb) for p, t, (z, rl, rfb, x, y) in zip(pts, tans, B["leg"])]
    lr = tube(mb, hole, st, Vector((side, 0, 0)), blend=2)
    mb.bridge_best(lr[-1], ankle_loop)


# -------------------------------------------------------------------- face
def head_front(x, z):
    hx, yf, yb, p = lerp_rows(B["torso"], z)
    t = min(abs(x) / hx, 0.999)
    return -yf * (1 - t ** p) ** (1 / p)


def quad_sphere(mb, centre, radii, n=4, M=None):
    """Cube projected onto an ellipsoid: closed, all quads."""
    M = M or Matrix.Identity(3)
    idx = {}

    def vid(i, j, k):
        key = (i, j, k)
        if key not in idx:
            p = Vector((i / n * 2 - 1, j / n * 2 - 1, k / n * 2 - 1)).normalized()
            p = Vector((p.x * radii[0], p.y * radii[1], p.z * radii[2]))
            idx[key] = mb.add(centre + M @ p)
        return idx[key]

    for axis in range(3):
        for sgn in (0, n):
            for a_ in range(n):
                for b_ in range(n):
                    q = []
                    for da, db in ((0, 0), (1, 0), (1, 1), (0, 1)):
                        c = [0, 0, 0]
                        c[axis] = sgn
                        c[(axis + 1) % 3] = a_ + da
                        c[(axis + 2) % 3] = b_ + db
                        q.append(vid(*c))
                    mb.quad(*q)


def eye_centre(side):
    e = L["landmarks"]["eyes"]
    x = e["x"] * side
    y = head_front(x, e["z"]) + B["eye_radius"] - B["eye_protrude"]
    return Vector((x, y, e["z"]))


def build_eyes():
    eyes, irises, lids = MB(), MB(), MB()
    r = B["eye_radius"]
    for side in (1, -1):
        c = eye_centre(side)
        quad_sphere(eyes, c, (r, r, r), 4)
        look = Vector((side * 0.10, -1, 0)).normalized()
        M = Vector((0, -1, 0)).rotation_difference(look).to_matrix()
        quad_sphere(irises, c + look * (r * 0.80), (0.0098, 0.0042, 0.0098), 3, M)
        # upper lid: a band of sphere from 18 to 66 degrees below the top, lower lid 118 to 150
        for a0, a1 in ((18, 66), (118, 150)):
            rows = []
            for k in range(5):
                pol = math.radians(a0 + (a1 - a0) * k / 4)
                rr = r * 1.07
                rows.append(lids.ring([c + Vector((rr * math.sin(pol) * math.sin(TAU * j / 16),
                                                    -rr * math.sin(pol) * math.cos(TAU * j / 16),
                                                    rr * math.cos(pol))) for j in range(16)]))
            for k in range(4):
                lids.bridge(rows[k], rows[k + 1])
    return eyes, irises, lids


def strand(mb, pts, radii, nring=8, closed=False, caps=True):
    """Tube along a polyline with per-point (r_up, r_side) radii."""
    tans = path_tangents(pts if not closed else [pts[-1]] + pts + [pts[0]])
    if closed:
        tans = tans[1:-1]
    rings = []
    for p, t, (ru, rs) in zip(pts, tans, radii):
        up = Vector((0, 0, 1))
        if abs(t.dot(up)) > 0.9:
            up = Vector((0, -1, 0))
        e1 = (up - up.dot(t) * t).normalized()
        e2 = t.cross(e1)
        rings.append(mb.ring([p + e1 * ru * math.cos(TAU * j / nring) + e2 * rs * math.sin(TAU * j / nring)
                              for j in range(nring)]))
    for a_, b_ in zip(rings, rings[1:]):
        mb.bridge(a_, b_)
    if closed:
        mb.bridge(rings[-1], rings[0])
    elif caps:
        k = nring // 4
        for rg, s in ((rings[0], -1), (rings[-1], 1)):
            lp = [rg[(k // 2 + i) % nring] for i in range(nring)] if nring > 4 else rg
            if nring == 4:
                mb.quad(*rg)
            else:
                mb.cap(lp, k, k, (tans[0] * -1) if s < 0 else tans[-1], 0.0)
    return rings


def build_face_parts():
    brows, lips = MB(), MB()
    z0 = L["landmarks"]["brows"]
    for side in (1, -1):
        pts, rad = [], []
        for k in range(9):
            t = k / 8
            x = side * (0.022 + 0.063 * t)
            z = z0 - 0.004 + 0.010 * math.sin(math.pi * min(1, t * 1.15)) - 0.006 * t
            y = head_front(x, z) - 0.0022
            pts.append(Vector((x, y, z)))
            rad.append((0.0032 * (1 - 0.55 * t) + 0.0012, 0.0016))
        strand(brows, pts, rad, nring=4)
    mz = L["landmarks"]["mouth"]["z"]
    for dz, half, ru, rs in ((0.005, 0.044, 0.0050, 0.0040), (-0.0075, 0.036, 0.0062, 0.0046)):
        pts, rad = [], []
        for k in range(11):
            t = k / 10 * 2 - 1
            x = half * t
            z = mz + dz + 0.0045 * t * t - (0.0015 if dz < 0 else 0) * (1 - t * t)
            y = head_front(x, z) - rs * 0.55
            pts.append(Vector((x, y, z)))
            taper = 0.35 + 0.65 * (1 - t * t) ** 0.5
            rad.append((ru * taper, rs * taper))
        strand(lips, pts, rad, nring=8)
    return brows, lips


# ------------------------------------------------------------------ garments
def column_rows(v_list, z_lo, z_hi):
    return [z_lo + v * (z_hi - z_lo) for v in v_list]


def build_buba():
    g = G["buba"]
    mb = MB()
    zs = g["rows_side"]
    v = [(z - zs[0]) / (zs[-1] - zs[0]) for z in zs]
    th = [TAU * j / N for j in range(N)]
    cols = []
    for t in th:
        zc = column_rows(v, zs[0], neck_z(t))
        # drape: from the top down the cloth may not fall inward faster than the slope
        pts = [None] * len(zc)
        dprev = None
        for k in range(len(zc) - 1, -1, -1):
            x, y = body_xy(t, zc[k])
            d = math.hypot(x, y)
            e = g["ease"] if zc[k] < 1.17 else g["ease"] * 0.6
            dd = d + e
            if dprev is not None:
                dd = max(dd, dprev - g["drape_slope"] * (zc[k + 1] - zc[k]))
            dprev = dd
            pts[k] = Vector((x * dd / d, y * dd / d, zc[k]))
        cols.append(pts)
    rows = [mb.ring([cols[j][k] for j in range(N)]) for k in range(len(zs))]
    sr = g["socket_rows"]
    holes = set()
    sockets = {}
    for side, j0 in ((1, 6), (-1, 22)):
        holes |= {(r, (j0 + c) % N) for r in range(sr[0], sr[-1]) for c in range(4)}
        r0, r1 = sr[0], sr[-1]
        sockets[side] = ([rows[r0][(j0 + c) % N] for c in range(5)] + [rows[r][(j0 + 4) % N] for r in range(r0 + 1, r1)]
                         + [rows[r1][(j0 + c) % N] for c in range(4, -1, -1)] + [rows[r][j0 % N] for r in range(r1 - 1, r0, -1)])
    for r in range(len(zs) - 1):
        for j in range(N):
            if (r, j) not in holes:
                mb.quad(rows[r][j], rows[r][(j + 1) % N], rows[r + 1][(j + 1) % N], rows[r + 1][j])
    for side in (1, -1):
        pts = [Vector((x * side, y, z)) for x, y, z, rl, rfb in g["sleeve"]]
        tans = path_tangents([mb.centroid(sockets[side])] + pts)[1:]
        st = [(p, t, rfb, rl) for p, t, (x, y, z, rl, rfb) in zip(pts, tans, g["sleeve"])]
        tube(mb, sockets[side], st, Vector((0, -1, 0)), blend=1)
    return mb


def build_iro():
    g = G["iro"]
    mb = MB()
    K = g["rows"]
    th = [TAU * j / N for j in range(N)]
    cols = []
    for t in th:
        s = math.sin(t)
        hem = g["hem_mid"] + g["hem_tilt"] * s * 0.26
        pts = []
        for k in range(K + 1):
            z = g["top"] - (g["top"] - hem) * k / K
            x, y = body_xy(t, z, 0.022)
            tx, ty = ring_pt(t, g["x_left"], g["front"], g["back"], 2.3, g["x_right"])
            w = min(1.0, max(0.0, (g["top"] - 0.012 - z) / 0.11))
            w = w * w * (3 - 2 * w)
            px, py = x + (tx - x) * w, y + (ty - y) * w
            # never inside the body plus ease
            d, db = math.hypot(px, py), math.hypot(x, y)
            if d < db:
                px, py = x, y
            pts.append(Vector((px, py, z)))
        cols.append(pts)
    rows = [mb.ring([cols[j][k] for j in range(N)]) for k in range(K + 1)]
    for r in range(K):
        mb.bridge(rows[r], rows[r + 1])
    return mb


def build_underskirt():
    g = G["underskirt"]
    mb = MB()
    zs = [g["top"], 0.74, 0.70, 0.65, 0.60, 0.52, 0.44, 0.36, 0.28, 0.21, g["hem"]]
    th = [TAU * j / N for j in range(N)]
    rows = []
    for z in zs:
        pts = []
        for t in th:
            x, y = body_xy(t, z, 0.008)
            tx, ty = ring_pt(t, g["half_width"], g["front"], g["back"], 2.4)
            w = min(1.0, max(0.0, (g["top"] - z) / 0.16))
            w = w * w * (3 - 2 * w)
            pts.append(Vector((x + (tx - x) * w, y + (ty - y) * w, z)))
        rows.append(mb.ring(pts))
    for a_, b_ in zip(rows, rows[1:]):
        mb.bridge(a_, b_)
    return mb


def build_sash():
    g = G["sash"]
    mb = MB()
    M = 48
    rings = []
    for i in range(M):
        t = TAU * i / M
        x, y = body_xy(t, g["z"], g["ease"])
        c = Vector((x, y, g["z"]))
        rad = Vector((x, y, 0)).normalized()
        ru = g["tube"][0] + g["fold_amp"] * math.sin(g["folds"] * t)
        rs = g["tube"][1] + g["fold_amp"] * 0.5 * math.cos(g["folds"] * t * 1.5)
        tw = 0.25 * math.sin(3 * t)
        pts = []
        for j in range(8):
            a = TAU * j / 8 + tw
            pts.append(c + Vector((0, 0, ru * math.cos(a))) + rad * rs * math.sin(a))
        rings.append(mb.ring(pts))
    for i in range(M):
        mb.bridge(rings[i], rings[(i + 1) % M])
    return mb


def build_iborun():
    g = G["iborun"]
    mb = MB()
    raw = [Vector(p) for p in g["path"]]
    # resample the path densely along a Catmull-Rom spline
    pts = []
    for k in range(len(raw) - 1):
        p0, p1, p2, p3 = raw[max(k - 1, 0)], raw[k], raw[k + 1], raw[min(k + 2, len(raw) - 1)]
        for s in range(3):
            t = s / 3
            pts.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    pts.append(raw[-1])
    acr = [Vector(a).normalized() for a in g["across"]]
    axs = []
    for k in range(len(raw) - 1):
        for s_ in range(3):
            axs.append(acr[k].lerp(acr[k + 1], s_ / 3).normalized())
    axs.append(acr[-1])
    tans = path_tangents(pts)
    across = 7
    rows = []
    for p, t, ax in zip(pts, tans, axs):
        ax = (ax - ax.dot(t) * t).normalized()
        nrm = t.cross(ax)
        if Vector((p.x - 0.0, p.y, 0)).dot(nrm) < 0:  # normal away from the body axis
            nrm = -nrm
        row = []
        for k in range(across + 1):
            s = (k / across - 0.5) * g["width"]
            wrap = 0.10 * (2 * k / across - 1) ** 2  # the edges fall toward the body
            row.append(p + ax * s - nrm * wrap * g["width"] * 0.5)
        rows.append(mb.ring(row))
    for a_, b_ in zip(rows, rows[1:]):
        for k in range(across):
            mb.quad(a_[k], a_[k + 1], b_[k + 1], b_[k])
    st = g["settle"]
    settle(mb, [(bvh_of(build_buba()), lambda c: c - Vector((0, 0, 0.95))),
                (bvh_of(build_sash()), sash_outward),
                (bvh_of(build_iro()), lambda c: Vector((c.x, c.y, 0)))],
           st["margin"], st["snap_above_z"], st.get("bunch", 0.0))
    return mb


def sash_outward(c):
    """Away from the sash's tube core, so the inner side of the roll faces the body."""
    g = G["sash"]
    x, y = body_xy(math.atan2(c.x, -c.y), g["z"], g["ease"])
    return c - Vector((x, y, g["z"]))


def rest_on(p, surfaces, margin):
    """p moved along the nearest surface's outward normal until it is margin clear."""
    best = None
    for tree, outward in surfaces:
        loc, nrm, _, _ = tree.find_nearest(p)
        if loc is None:
            continue
        dv = p - loc
        if dv.length > 1e-6 and abs(dv.normalized().dot(nrm)) < 0.8:
            continue  # nearest point is on the shell's open edge
        if nrm.dot(outward(loc)) < 0:
            nrm = -nrm
        h = dv.dot(nrm)
        if best is None or h < best[0]:
            best = (h, nrm)
    if best is not None and best[0] < margin:
        p = p + best[1] * (margin - best[0])
    return p


def bvh_of(mb):
    used = sorted({i for f in mb.f for i in f})
    remap = {o: n for n, o in enumerate(used)}
    return BVHTree.FromPolygons([mb.v[i] for i in used], [[remap[i] for i in f] for f in mb.f])


def smooth(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def settle(mb, surfaces, margin, snap_z, bunch=0.0):
    """Lay a cloth strip on the shells under it: every vertex ends at least margin
    outside the nearest of them (measured along that shell's outward normal), and
    above snap_z, where the strip rests on the shoulder, exactly margin outside,
    plus a gathered bunch that grows to its full height over the shoulder top."""
    for i in {i for f in mb.f for i in f}:
        p = mb.v[i]
        best = None
        for tree, outward in surfaces:
            loc, nrm, _, _ = tree.find_nearest(p)
            if loc is None:
                continue
            dv = p - loc
            if dv.length > 1e-6 and abs(dv.normalized().dot(nrm)) < 0.8:
                continue  # nearest point is on the shell's open edge: not over or under it
            if nrm.dot(outward(loc)) < 0:
                nrm = -nrm
            h = (p - loc).dot(nrm)
            if best is None or h < best[0]:
                best = (h, loc, nrm)
        if best is None:
            continue
        h, loc, nrm = best
        # the gathered bunch sits on top of the shoulder only, where the shell faces up
        m = margin + bunch * smooth(snap_z, snap_z + 0.07, p.z) * max(0.0, nrm.z) ** 2
        if h < m or p.z > snap_z:
            mb.v[i] = p + nrm * (m - h)  # along the normal, so neighbours never merge


def gele_extent(theta, z):
    rows = G["gele"]["rings"]
    xl, xr, yf, yb = lerp_rows(rows, z)
    return ring_pt(theta, xl, yf, yb, 2.2, xr)


def gele_bottom(theta):
    b = G["gele"]["bottom"]
    c = math.cos(theta)
    return b["side"] + (b["front"] - b["side"]) * max(0.0, c) ** 1.5 - (b["side"] - b["back"]) * max(0.0, -c) ** 1.2


def build_gele():
    g = G["gele"]
    mb = MB()
    th = [TAU * j / N for j in range(N)]
    ztop = g["rings"][-1][0]
    vs = [0.0, 0.03, 0.10, 0.22, 0.36, 0.50, 0.64, 0.78, 0.90, 1.0]
    cols = []
    for t in th:
        zb = gele_bottom(t)
        pts = []
        for k, v in enumerate(vs):
            z = zb + (ztop - zb) * v
            if k == 0:
                x, y = body_xy(t, z, 0.004)
            else:
                x, y = gele_extent(t, z)
                hx_, hy_ = body_xy(t, min(z, B["torso"][-1][0]), 0.010)
                if math.hypot(x, y) < math.hypot(hx_, hy_):
                    x, y = hx_, hy_
                if k == 1:
                    bx, by = body_xy(t, z, 0.004)
                    x, y = bx + (x - bx) * 0.55, by + (y - by) * 0.55
            pts.append(Vector((x, y, z)))
        cols.append(pts)
    rows = [mb.ring([cols[j][k] for j in range(N)]) for k in range(len(vs))]
    for a_, b_ in zip(rows, rows[1:]):
        mb.bridge(a_, b_)
    top = rows[-1]
    mb.cap([top[(28 + k) % N] for k in range(N)], 8, 8, (0, 0, 1), g["top"] - ztop - 0.006)
    return mb


def build_gele_folds():
    mb = MB()
    # three wrap bands over the dome, and the knot
    for zc, amp, ph, ht in ((1.47, 0.030, 0.0, 0.018), (1.505, 0.024, math.pi, 0.016), (1.425, 0.020, math.pi / 2, 0.015)):
        pts, rad = [], []
        for i in range(40):
            t = TAU * i / 40
            z = zc + amp * math.cos(t - ph)
            x, y = gele_extent(t, z)
            r = math.hypot(x, y)
            pts.append(Vector((x * (r + 0.004) / r, y * (r + 0.004) / r, z)))
            rad.append((ht, 0.0075))
        strand(mb, pts, rad, nring=8, closed=True)
    quad_sphere(mb, Vector((-0.016, -0.012, 1.546)), (0.044, 0.036, 0.022), 4, rot((0, 1, 0), 14))
    quad_sphere(mb, Vector((0.018, -0.004, 1.540)), (0.034, 0.032, 0.019), 4, rot((0, 1, 0), -18))
    return mb


# -------------------------------------------------------------- accessories
def catmull(raw, closed, step):
    n = len(raw)
    pts = []
    rng = range(n) if closed else range(n - 1)
    for k in rng:
        p0 = raw[(k - 1) % n] if closed else raw[max(k - 1, 0)]
        p1, p2 = raw[k], raw[(k + 1) % n]
        p3 = raw[(k + 2) % n] if closed else raw[min(k + 2, n - 1)]
        for s in range(20):
            t = s / 20
            pts.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    if not closed:
        pts.append(raw[-1])
    # resample by arc length
    out = [pts[0]]
    acc = 0.0
    for a_, b_ in zip(pts, pts[1:] + ([pts[0]] if closed else [])):
        seg = (b_ - a_).length
        while acc + seg >= step:
            t = (step - acc) / seg
            out.append(a_.lerp(b_, t))
            a_ = out[-1]
            seg = (b_ - a_).length
            acc = 0.0
        acc += seg
    return out


def neck_loop(half):
    pts = [Vector(p) for p in half]
    return pts + [mirror_x(p) for p in reversed(pts[1:-1])]


_NECK = []


def neck_surfaces():
    """Body and buba cages, for the necklaces to rest on (built once)."""
    if not _NECK:
        up = lambda c: c - Vector((0, 0, 0.95))
        _NECK.extend([(bvh_of(build_body()), up), (bvh_of(build_buba()), up)])
    return _NECK


def build_coral():
    mb = MB()
    half = [(0, 0.106, 1.236), (0.062, 0.092, 1.232), (0.086, 0.050, 1.222), (0.086, 0.002, 1.203),
            (0.080, -0.050, 1.162), (0.068, -0.108, 1.098), (0.042, -0.160, 1.047), (0, -0.180, 1.022)]
    loop = neck_loop(half)
    br = 0.0072
    surf = neck_surfaces()
    ctr = [rest_on(p, surf, br + 0.003) for p in catmull(loop, True, 0.0178)]
    for k, p in enumerate(ctr):
        t = (ctr[(k + 1) % len(ctr)] - ctr[k - 1]).normalized()
        R3 = Vector((0, 0, 1)).rotation_difference(t).to_matrix()
        quad_sphere(mb, p, (br, br, 0.0084), 2, R3)
    return mb


def build_chain():
    mb = MB()
    half = [(0, 0.100, 1.230), (0.060, 0.080, 1.226), (0.082, 0.025, 1.214), (0.078, -0.040, 1.185),
            (0.058, -0.095, 1.130), (0, -0.125, 1.098)]
    surf = neck_surfaces()
    pts = [rest_on(p, surf, 0.0018 + 0.0025) for p in catmull(neck_loop(half), True, 0.008)]
    strand(mb, pts, [(0.0016, 0.0016)] * len(pts), nring=4, closed=True)
    return mb


def torus(mb, centre, axis, R, r, nu=24, nv=8):
    axis = Vector(axis).normalized()
    e1 = axis.orthogonal().normalized()
    e2 = axis.cross(e1)
    rings = []
    for i in range(nu):
        a = TAU * i / nu
        d = e1 * math.cos(a) + e2 * math.sin(a)
        c = centre + d * R
        rings.append(mb.ring([c + d * r * math.cos(TAU * j / nv) + axis * r * math.sin(TAU * j / nv) for j in range(nv)]))
    for i in range(nu):
        mb.bridge(rings[i], rings[(i + 1) % nu])


def build_earring(side):
    mb = MB()
    h = L["landmarks"]["hoops"]
    c = Vector((h["x"] * side, 0.030, h["z"]))
    plane_dir = Vector((side * math.sin(math.radians(29)), math.cos(math.radians(29)), 0))
    axis = plane_dir.cross(Vector((0, 0, 1)))
    torus(mb, c, axis, 0.0225, 0.0034, 20, 6)
    return mb


def build_bangles(side):
    mb = MB()
    S, E, W, F = arm_joints(side)
    ax = (W - E).normalized()
    for i in range(5):
        torus(mb, W - ax * (0.006 + 0.0108 * i), ax, 0.0398, 0.0046, 20, 6)
    return mb


def build_sandal(side):
    mb = MB()
    A = Vector(B["ankle"])
    A.x *= side
    splay = math.radians(L["landmarks"]["sandal"]["splay_deg"]) * side
    fwd = Vector((math.sin(splay), -math.cos(splay), 0))
    lat = Vector((math.cos(splay), math.sin(splay), 0))
    sole_t = L["landmarks"]["sandal"]["sole"]
    st = [(0.064, 0.024), (0.050, 0.033), (0.020, 0.040), (-0.020, 0.044), (-0.070, 0.050),
          (-0.110, 0.054), (-0.145, 0.056), (-0.172, 0.052), (-0.190, 0.040)]
    rings = []
    for y, hw in st:
        c = Vector((A.x, A.y, 0)) - fwd * y
        pts = []
        across = [1, 1 / 3, -1 / 3, -1]
        for s in across:
            pts.append(c + lat * hw * s + Vector((0, 0, sole_t)))
        for s in reversed(across):
            pts.append(c + lat * hw * s * 0.97)
        rings.append(mb.ring(pts))
    for a_, b_ in zip(rings, rings[1:]):
        mb.bridge(a_, b_)
    mb.cap(rings[0], 3, 1, fwd * -1, 0)
    mb.cap(rings[-1], 3, 1, fwd, 0)
    # strap over the forefoot: a curved band hugging the foot ring
    fr = B["foot"]
    sec = []
    for yy in (-0.060, -0.085, -0.110):
        hw, zb, zt = lerp_rows([[r[0], r[1], r[2], r[3]] for r in reversed(fr)], yy)
        c = Vector((A.x, A.y, 0)) - fwd * yy
        zm, hh = (zb + zt) / 2, (zt - zb) / 2
        outer, inner = [], []
        for k in range(9):
            psi = math.radians(70 + 220 * k / 8)
            sx_, cz = math.sin(psi), -math.cos(psi)
            for lst, grow in ((outer, 0.0055), (inner, 0.0015)):
                off = lat * spow(sx_, 2.4) * (hw + grow)
                z = max(sole_t, zm + spow(cz, 2.3) * (hh + grow))
                lst.append(c + off + Vector((0, 0, z)))
        sec.append(mb.ring(outer + list(reversed(inner))))
    for a_, b_ in zip(sec, sec[1:]):
        mb.bridge(a_, b_)
    mb.cap(sec[0], 8, 1, fwd * -1, 0)
    mb.cap(sec[-1], 8, 1, fwd, 0)
    return mb


# --------------------------------------------------------------- blender side
def srgb_lin(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def material(name, hexcol, rough=0.9, metal=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except AttributeError:
        pass
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    h = hexcol.lstrip("#")
    rgb = [srgb_lin(int(h[i:i + 2], 16)) for i in (0, 2, 4)]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    m.diffuse_color = (*rgb, 1.0)
    return m


def RADIAL(c):
    return Vector((c.x, c.y, 0))


def unwrap(ob):
    """Provisional UVs (Smart UV Project on the cage) so a texture can go on later."""
    vl = bpy.context.view_layer
    for o in vl.objects:
        o.select_set(False)
    vl.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")
    ob.select_set(False)


def make_object(name, mb, mat, subsurf=1, solidify=None, outward_axis=None):
    used = sorted({i for f in mb.f for i in f})
    remap = {o: n for n, o in enumerate(used)}
    verts = [tuple(mb.v[i]) for i in used]
    faces = [tuple(remap[i] for i in f) for f in mb.f]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate(clean_customdata=False)
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    bm.faces.index_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if outward_axis is not None:
        # open shells: point each connected piece's normals away from its reference
        seen = set()
        for f0 in bm.faces:
            if f0.index in seen:
                continue
            isl, stack = [], [f0]
            seen.add(f0.index)
            while stack:
                f = stack.pop()
                isl.append(f)
                for e in f.edges:
                    for g in e.link_faces:
                        if g.index not in seen:
                            seen.add(g.index)
                            stack.append(g)
            s = 0.0
            for f in isl:
                c = f.calc_center_median()
                s += f.normal.dot(outward_axis(c))
            if s < 0:
                for f in isl:
                    f.normal_flip()
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.append(mat)
    unwrap(ob)
    if subsurf:
        m = ob.modifiers.new("Subdivision", "SUBSURF")
        lv, rl = subsurf if isinstance(subsurf, tuple) else (subsurf, subsurf)
        m.levels = lv          # the export applies this level
        m.render_levels = rl
    if solidify:
        s = ob.modifiers.new("Solidify", "SOLIDIFY")
        s.thickness = solidify
        s.offset = -1.0
        s.use_even_offset = False  # even offset spikes at the sharp sleeve corners
    return ob


def report(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    rows = []
    tot = 0
    for ob in objs:
        me = ob.data
        sizes = [len(p.vertices) for p in me.polygons]
        q = sum(1 for s in sizes if s == 4)
        ev = ob.evaluated_get(dg)
        em = ev.to_mesh()
        bm = bmesh.new()
        bm.from_mesh(em)
        nm = sum(1 for e in bm.edges if not e.is_manifold)
        tris = sum(len(f.verts) - 2 for f in bm.faces)
        bb = [Vector(v.co) for v in bm.verts]
        lo = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
        hi = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
        bm.free()
        ev.to_mesh_clear()
        tot += tris
        rows.append((ob.name, len(sizes), 100.0 * q / max(len(sizes), 1), nm, tris, lo, hi))
    print(f"{'object':22} {'cage faces':>10} {'quads%':>7} {'open edges':>10} {'tris out':>9}  bbox z")
    for n, f, q, nm, t, lo, hi in rows:
        print(f"{n:22} {f:10d} {q:7.1f} {nm:10d} {t:9d}  {lo.z:.3f}..{hi.z:.3f}  x {lo.x:+.3f}..{hi.x:+.3f}  y {lo.y:+.3f}..{hi.y:+.3f}")
    print("triangles in the export:", tot)
    return rows


def mirror_error(ob):
    me = ob.data
    kd = KDTree(len(me.vertices))
    for i, v in enumerate(me.vertices):
        kd.insert(v.co, i)
    kd.balance()
    worst = 0.0
    for v in me.vertices:
        co = Vector((-v.co.x, v.co.y, v.co.z))
        _, _, d = kd.find(co)
        worst = max(worst, d)
    return worst


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    M = {k: material("Ajoke_" + k.capitalize(), C[k]) for k in
         ("skin", "lips", "brows", "sclera", "iris", "gele", "buba", "sash", "iro", "underskirt", "iborun", "coral", "sandal")}
    M["gold"] = material("Ajoke_Gold", C["gold"], 0.45, 1.0)
    M["iris"].node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.35
    M["sclera"].node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.4
    objs = []
    body = build_body()
    objs.append(make_object("Ajoke_Body", body, M["skin"], (1, 2)))
    eyes, irises, lids = build_eyes()
    objs.append(make_object("Ajoke_Eyes", eyes, M["sclera"], 1))
    objs.append(make_object("Ajoke_Irises", irises, M["iris"], 1))
    objs.append(make_object("Ajoke_Lids", lids, M["skin"], 1, 0.0025, outward_axis=lambda c: c - eye_centre(1 if c.x > 0 else -1)))
    brows, lips = build_face_parts()
    objs.append(make_object("Ajoke_Brows", brows, M["brows"], 1))
    objs.append(make_object("Ajoke_Lips", lips, M["lips"], 1))
    objs.append(make_object("Ajoke_Gele", build_gele(), M["gele"], 1, 0.004, outward_axis=lambda c: c - Vector((0, 0.03, 1.40))))
    objs.append(make_object("Ajoke_GeleFolds", build_gele_folds(), M["gele"], 1))
    objs.append(make_object("Ajoke_Buba", build_buba(), M["buba"], 1, G["buba"]["thickness"], outward_axis=RADIAL))
    objs.append(make_object("Ajoke_Sash", build_sash(), M["sash"], 1))
    objs.append(make_object("Ajoke_Iro", build_iro(), M["iro"], 1, G["iro"]["thickness"], outward_axis=RADIAL))
    objs.append(make_object("Ajoke_Underskirt", build_underskirt(), M["underskirt"], 1, G["underskirt"]["thickness"], outward_axis=RADIAL))
    objs.append(make_object("Ajoke_Iborun", build_iborun(), M["iborun"], 1, G["iborun"]["thickness"], outward_axis=RADIAL))
    objs.append(make_object("Ajoke_Coral", build_coral(), M["coral"], 1))
    objs.append(make_object("Ajoke_GoldChain", build_chain(), M["gold"], 1))
    for side, tag in ((1, "L"), (-1, "R")):
        objs.append(make_object("Ajoke_Earring_" + tag, build_earring(side), M["gold"], 1))
        objs.append(make_object("Ajoke_Bangles_" + tag, build_bangles(side), M["gold"], 1))
        objs.append(make_object("Ajoke_Sandal_" + tag, build_sandal(side), M["sandal"], 1))
    rows = report(objs)
    print("body mirror error (cage): %.2e m" % mirror_error(objs[0]))
    os.makedirs(OUT, exist_ok=True)
    glb = os.path.join(OUT, "ajoke.glb")
    bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", export_apply=True, export_yup=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "ajoke-cage.glb"), export_format="GLB",
                              export_apply=False, export_yup=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "ajoke.blend"), compress=True)
    if os.path.exists(os.path.join(OUT, "ajoke.blend1")):
        os.remove(os.path.join(OUT, "ajoke.blend1"))  # Blender's backup of the previous save
    print("wrote", glb)


if __name__ == "__main__":
    main()
