"""Export the structures of one top-level collection (a body system) to a .glb file.

Usage (from the repository root):
    blender -b --factory-startup --disable-autoexec path/to/file.blend \
        --python pipeline/blender/export_system.py -- --collection "1: Skeletal system" --out skeletal.glb

Only mesh and curve objects are exported. Helper objects (names ending in .j, .i, .g)
and labels (.t, .s, .st) are skipped, and so is every object named in the reviewed
leave-out list (pipeline/blender/leave_out.json). Each exported node keeps its object name
so it can be picked in the viewer. Modifiers are applied, as the viewer needs final geometry.
Materials are not exported: the viewer colours parts itself.

Vessels and nerves are thin curves whose default resolution makes millions of triangles,
so their resolution is lowered before export (--curve-resolution, --bevel-resolution).
Invalid mesh data (for example duplicate faces) is repaired in memory; the .blend file is
never saved.
"""

import argparse
import json
import re
import sys
from pathlib import Path

import bpy

HELPER_SUFFIX = re.compile(r"\.(j|i|g|t|s|st)$")
EXPORT_TYPES = {"MESH", "CURVE"}
DEFAULT_LEAVE_OUT = Path(__file__).with_name("leave_out.json")


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Export one collection to glTF binary")
    parser.add_argument("--collection", required=True, help="exact name of the collection")
    parser.add_argument("--out", required=True, help="path of the .glb file")
    parser.add_argument("--leave-out", default=str(DEFAULT_LEAVE_OUT), help="reviewed leave-out list")
    parser.add_argument("--curve-resolution", type=int, default=4, help="max steps per curve segment")
    parser.add_argument("--bevel-resolution", type=int, default=1, help="max round bevel resolution")
    return parser.parse_args(argv)


def load_leave_out(path):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if not data.get("reviewedOn"):
        sys.exit(f"The leave-out list has not been reviewed: {path}")
    names = {name for area in data["areas"] for name in area["objects"]}
    missing = sorted(name for name in names if name not in bpy.data.objects)
    if missing:
        sys.exit("Leave-out names not found in the file: " + ", ".join(missing))
    return names


def wanted(obj):
    # Hidden objects are exported too: hiding in the source file is only its display state.
    return obj.type in EXPORT_TYPES and not HELPER_SUFFIX.search(obj.name)


def show_collection(collection):
    """Make sure the collection is evaluated, even when the file hides or excludes it."""
    collection.hide_viewport = False

    def walk(layer):
        if layer.collection == collection:
            layer.exclude = False
            layer.hide_viewport = False
            return True
        return any(walk(child) for child in layer.children)

    walk(bpy.context.view_layer.layer_collection)


def lower_curve_resolution(objects, steps, bevel):
    for curve in {obj.data for obj in objects if obj.type == "CURVE"}:
        curve.resolution_u = min(curve.resolution_u, steps)
        curve.bevel_resolution = min(curve.bevel_resolution, bevel)


def repair_meshes(objects):
    meshes = {obj.data for obj in objects if obj.type == "MESH"}
    return sorted(mesh.name for mesh in meshes if mesh.validate(verbose=False))


def main():
    args = parse_args()
    collection = bpy.data.collections.get(args.collection)
    if collection is None:
        sys.exit(f"Collection not found: {args.collection}")
    leave_out = load_leave_out(args.leave_out)

    show_collection(collection)
    view_layer = bpy.context.view_layer
    for obj in view_layer.objects:
        obj.select_set(False)

    chosen = [obj for obj in collection.all_objects if wanted(obj)]
    left_out = [obj.name for obj in chosen if obj.name in leave_out]
    chosen = [obj for obj in chosen if obj.name not in leave_out]
    in_layer = set(view_layer.objects.keys())
    skipped = [obj.name for obj in chosen if obj.name not in in_layer]
    chosen = [obj for obj in chosen if obj.name in in_layer]
    if not chosen:
        sys.exit("Nothing to export")

    lower_curve_resolution(chosen, args.curve_resolution, args.bevel_resolution)
    repaired = repair_meshes(chosen)
    for obj in chosen:
        obj.hide_viewport = False
        obj.hide_set(False)
        obj.select_set(True)
    view_layer.update()

    bpy.ops.export_scene.gltf(
        filepath=args.out,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=False,
        export_normals=True,
        export_materials="NONE",
        export_extras=False,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
    )
    print(
        f"EXPORT objects={len(chosen)} left_out={len(left_out)} "
        f"not_in_view_layer={len(skipped)} repaired={repaired} out={args.out}"
    )
    if skipped:
        print("NOT EXPORTED (not in view layer): " + ", ".join(skipped))


main()
