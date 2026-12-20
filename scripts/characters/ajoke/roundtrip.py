"""Re-import ajoke.glb with Blender's own glTF importer and check what comes back.

    python3 roundtrip.py <ajoke.glb>          (needs `pip install bpy==5.3.1`)

Pass: the 21 named meshes, total height 1.580 m +/- 3 mm with the soles at 0,
one material per mesh, no image textures, matte cloth and skin (roughness 0.8 or
more, metallic 0), specular left at the glTF default, and every mesh with UVs.
"""
import sys

import bpy

glb = sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
lo, hi = [9.0] * 3, [-9.0] * 3
problems = []
for o in meshes:
    for v in o.data.vertices:
        w = o.matrix_world @ v.co
        for i in range(3):
            lo[i], hi[i] = min(lo[i], w[i]), max(hi[i], w[i])
    if len(o.data.materials) != 1:
        problems.append("%s has %d materials" % (o.name, len(o.data.materials)))
    if not o.data.uv_layers:
        problems.append("%s has no UVs" % o.name)
    m = o.data.materials[0]
    bsdf = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    rough = bsdf.inputs["Roughness"].default_value
    metal = bsdf.inputs["Metallic"].default_value
    spec = bsdf.inputs["Specular IOR Level"].default_value
    gold = "Gold" in m.name
    eye = any(k in m.name for k in ("Iris", "Sclera"))
    if not gold and not eye and (rough < 0.8 or metal > 0):
        problems.append("%s is not matte (roughness %.2f, metallic %.2f)" % (m.name, rough, metal))
    if abs(spec - 0.5) > 1e-3:
        problems.append("%s specular %.2f (glTF default 0.5)" % (m.name, spec))
images = [i.name for i in bpy.data.images]
if images:
    problems.append("image textures came along: %s" % images)
if len(meshes) != 21:
    problems.append("%d meshes, expected 21" % len(meshes))
height = hi[2] - lo[2]
if abs(height - 1.58) > 0.003 or abs(lo[2]) > 0.002:
    problems.append("height %.4f m, soles at %.4f" % (height, lo[2]))
print("round trip: %d meshes, height %.4f m, soles %.4f, x %.3f..%.3f, y %.3f..%.3f, %d materials, %d images"
      % (len(meshes), height, lo[2], lo[0], hi[0], lo[1], hi[1], len(bpy.data.materials), len(images)))
for p in problems:
    print("  " + p)
print("PASS" if not problems else "FAIL")
sys.exit(1 if problems else 0)
