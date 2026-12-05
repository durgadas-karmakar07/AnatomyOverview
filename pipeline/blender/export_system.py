"""Export the structures of one top-level collection (a body system) to a .glb file.

Usage (from the repository root):
    blender -b --factory-startup --disable-autoexec path/to/file.blend \
        --python pipeline/blender/export_system.py -- --collection "1: Skeletal system" --out skeleton.glb

Only mesh and curve objects are exported. Helper objects (names ending in .j, .i, .g)
and labels (.t, .s, .st) are skipped. Each exported node keeps its object name so it
can be picked in the viewer. Modifiers are applied, as the viewer needs final geometry.
"""

import argparse
import re
import sys

import bpy

HELPER_SUFFIX = re.compile(r"\.(j|i|g|t|s|st)$")
EXPORT_TYPES = {"MESH", "CURVE"}


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Export one collection to glTF binary")
    parser.add_argument("--collection", required=True, help="exact name of the collection")
    parser.add_argument("--out", required=True, help="path of the .glb file")
    return parser.parse_args(argv)


def wanted(obj):
    # Hidden objects are exported too: hiding in the source file is only its display state.
    return obj.type in EXPORT_TYPES and not HELPER_SUFFIX.search(obj.name)


def main():
    args = parse_args()
    collection = bpy.data.collections.get(args.collection)
    if collection is None:
        sys.exit(f"Collection not found: {args.collection}")

    view_layer = bpy.context.view_layer
    for obj in view_layer.objects:
        obj.select_set(False)

    chosen = [obj for obj in collection.all_objects if wanted(obj)]
    in_layer = set(view_layer.objects.keys())
    skipped = [obj.name for obj in chosen if obj.name not in in_layer]
    chosen = [obj for obj in chosen if obj.name in in_layer]
    for obj in chosen:
        obj.hide_viewport = False
        obj.hide_set(False)
        obj.select_set(True)
    if not chosen:
        sys.exit("Nothing to export")

    bpy.ops.export_scene.gltf(
        filepath=args.out,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=False,
        export_normals=True,
        export_materials="EXPORT",
        export_extras=False,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
    )
    print(f"EXPORT objects={len(chosen)} not_in_view_layer={len(skipped)} out={args.out}")


main()
