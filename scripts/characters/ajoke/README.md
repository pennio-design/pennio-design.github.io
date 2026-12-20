# Ajoké: GLB from the reference sheets

Ajoké is built by a Blender Python script from measured numbers. It does not use
the procedural box-model cage in `pj-studio/pj-box-model.js`. The four
turnaround sheets (front A-pose, right profile, back, 3/4; 1728x2304, with a
1.58 m bar) are the reference. They are **not in this repository**, which is
public; keep them locally.

## Outputs (`pj-studio/characters/ajoke/`)

| File | What it is |
|---|---|
| `ajoke.glb` | What PJ Studio imports: 21 named meshes, one material each, subdivision applied, about 94k triangles, UVs on every mesh |
| `ajoke-cage.glb` | The same meshes before subdivision and solidify |
| `ajoke.blend` | The quad source with live modifiers. glTF triangulates, so quads survive only here |

Axes: Blender Z up, +X is her left, -Y is her front, and the origin sits on the
floor midway between her ankles. In glTF she stands Y up and faces +Z. Height
is 1.580 m to the top of the gele.

## Files here

| File | Role |
|---|---|
| `landmarks.json` | Every number the build uses: torso rows, joints, hands, feet, garments and colours |
| `measure_refs.py` | Segments each sheet, scales it by the bar and writes `ref_profiles.json` plus masks |
| `ref_profiles.json` | Per-centimetre extents measured from the sheets (numbers only, no images) |
| `build_ajoke.py` | The bpy generator. It runs headless or in Blender's Text Editor |
| `check_glb.js` | Silhouette check: orthographic renders against each sheet, giving IoU, per-cm extents and overlays |
| `import_test.js` | Imports the GLB through PJ Studio's own GLB picker (`importGLB`) and checks names, height and page errors |
| `roundtrip.py` | Re-imports the GLB with Blender's glTF importer and checks it |

## Run

```sh
python3 -m venv bpyenv && bpyenv/bin/pip install bpy==5.3.1     # about 1 GB
python3 -I measure_refs.py <sheets dir> <work dir>/ref_profiles.json <work dir>
bpyenv/bin/python -I build_ajoke.py                              # writes pj-studio/characters/ajoke/
THREE_DIR=<three@0.128.0 package> node check_glb.js ../../../pj-studio/characters/ajoke/ajoke.glb <work dir> <out dir>
THREE_DIR=<three@0.128.0 package> node import_test.js ../../../pj-studio/characters/ajoke/ajoke.glb <out dir>
bpyenv/bin/python -I roundtrip.py ../../../pj-studio/characters/ajoke/ajoke.glb
```

For `measure_refs.py`, the sheets directory must hold the four sheets as
`front.jpg`, `side.jpg`, `back.jpg` and `q34.jpg`. `check_glb.js` reads the
same work directory, sheets included, to draw its overlays.

## Results at the last build (20 December 2026)

- **Build:** every cage is 100% quads (9,553 faces). The body has 0 open edges and its mirror error is 2.4e-7 m.
- **Silhouette IoU:** front 0.940, side 0.940, back 0.933. The 3/4 view scores 0.888 at a 25° yaw; it has no pass mark because its lens is unknown.
- **PJ Studio import:** 21 meshes, height 1.5800 m, soles at 0.0000, no page errors.
- **Blender round trip:** 21 meshes, 1.5800 m, 0 images, cloth and skin matte (roughness 0.9), specular at the glTF default.

## Known departures

**Places still more than 2 cm off the sheets:**
- **Feet in the side view (up to 7.8 cm).** The sheet stands her right foot about 4 cm behind her left, and its slightly high camera lifts the far foot. The base mesh keeps both feet level and mirrored, which the rig needs.
- **Top 3 cm of the gele.** It sits up to 5 cm too far back.
- **Fingertip on her left (3.4 cm).**
- **Upper shawl at 1.16 to 1.18 m (2 to 2.4 cm).** It does not hang as far off the shoulder as the sheet's bunched fold.

**Detail is coarse:**
- **Face.** The profile matches the sheet within 1 cm, but the head loft has 32 columns, so the nose wings, lips and eye sockets are faint. There are no ears; the gele covers them in every view.
- **Hands and feet.** Fingers are simple tubes; feet are mittens with no separate toes.

**Choices made where the sheets were unclear or disagreed:**
- **Earrings** are hoops, as briefed; the side view shows a teardrop.
- **Ring** left out; it moves from hand to hand between views.
- **Sleeves** end just below the elbow.
- **Necklaces** are the coral strand plus a thin gold chain.
- **Colours** are flat base colours taken from the sheets. Patterns are left for textures, and the UVs are a provisional Smart UV Project.
