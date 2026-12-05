"""List everything inside a .blend file and write it to a JSON report.

Usage (from the repository root):
    blender -b path/to/file.blend --python pipeline/blender/inventory.py -- --out report.json [--evaluated]

--evaluated also counts triangles after modifiers and curve geometry are applied,
which is what the glTF exporter writes. It is slower on large files.
"""

import argparse
import json
import re
import sys
from collections import Counter, defaultdict

import bpy
import numpy as np
from mathutils import Vector

SIDE_PATTERNS = {
    "dot_l_r": re.compile(r"\.(l|r|L|R)$"),
    "underscore_l_r": re.compile(r"_(l|r|L|R)$"),
    "paren_l_r": re.compile(r"\((l|r|L|R)\)$"),
    "word_left_right": re.compile(r"\b(left|right|Left|Right)\b"),
    "latin_dexter_sinister": re.compile(r"\b(dexter|dextra|dextrum|sinister|sinistra|sinistrum)\b", re.I),
}
NUMERIC_SUFFIX = re.compile(r"\.\d{3}$")
EXAMPLES_PER_PATTERN = 20


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Inventory of a .blend file")
    parser.add_argument("--out", required=True, help="path of the JSON report")
    parser.add_argument("--evaluated", action="store_true", help="count evaluated triangles")
    return parser.parse_args(argv)


def short(value, limit=120):
    text = str(value)
    return text if len(text) <= limit else text[: limit - 1] + "…"


def custom_props(id_block):
    props = {}
    for key in id_block.keys():
        if key.startswith("_"):
            continue
        value = id_block[key]
        if hasattr(value, "to_dict"):
            value = value.to_dict()
        elif hasattr(value, "to_list"):
            value = value.to_list()
        props[key] = short(value)
    return props


def mesh_triangles(mesh):
    count = len(mesh.polygons)
    if count == 0:
        return 0
    loop_total = np.empty(count, dtype=np.int32)
    mesh.polygons.foreach_get("loop_total", loop_total)
    return int((loop_total - 2).sum())


def world_bounds(obj):
    corners = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
    lo = [round(min(c[i] for c in corners), 5) for i in range(3)]
    hi = [round(max(c[i] for c in corners), 5) for i in range(3)]
    return {"min": lo, "max": hi}


def collection_paths():
    """Map each collection name to its path from the scene root, e.g. 'Skeleton/Skull'."""
    paths = {}

    def walk(collection, prefix):
        for child in collection.children:
            path = f"{prefix}/{child.name}" if prefix else child.name
            paths.setdefault(child.name, path)
            walk(child, path)

    for scene in bpy.data.scenes:
        walk(scene.collection, "")
    return paths


def layer_collection_flags():
    flags = {}

    def walk(layer_collection):
        flags[layer_collection.collection.name] = {
            "exclude": layer_collection.exclude,
            "hide_viewport": layer_collection.hide_viewport,
        }
        for child in layer_collection.children:
            walk(child)

    walk(bpy.context.view_layer.layer_collection)
    return flags


def collection_tree(collection, layer_flags):
    node = {
        "name": collection.name,
        "objects": len(collection.objects),
        "types": dict(Counter(obj.type for obj in collection.objects)),
        "hide_viewport": collection.hide_viewport,
        "hide_render": collection.hide_render,
        "props": custom_props(collection),
        "children": [collection_tree(child, layer_flags) for child in collection.children],
    }
    node.update(layer_flags.get(collection.name, {}))
    return node


def describe_object(obj, paths, depsgraph):
    info = {
        "name": obj.name,
        "type": obj.type,
        "data": obj.data.name if obj.data else None,
        "parent": obj.parent.name if obj.parent else None,
        "children": len(obj.children),
        "collections": [paths.get(c.name, c.name) for c in obj.users_collection],
        "hide_viewport": obj.hide_viewport,
        "hide_render": obj.hide_render,
        "visible": obj.visible_get(),
        "modifiers": [f"{m.type}:{m.name}" for m in obj.modifiers],
        "materials": [slot.material.name for slot in obj.material_slots if slot.material],
        "props": custom_props(obj),
        "bounds": world_bounds(obj),
    }
    if obj.type == "MESH":
        info["vertices"] = len(obj.data.vertices)
        info["triangles"] = mesh_triangles(obj.data)
        info["shape_keys"] = len(obj.data.shape_keys.key_blocks) if obj.data.shape_keys else 0
    elif obj.type == "CURVE":
        curve = obj.data
        info["curve"] = {
            "splines": len(curve.splines),
            "bevel_mode": curve.bevel_mode,
            "bevel_depth": round(curve.bevel_depth, 6),
            "bevel_object": curve.bevel_object.name if curve.bevel_object else None,
            "extrude": round(curve.extrude, 6),
            "resolution_u": curve.resolution_u,
        }
    elif obj.type == "FONT":
        try:
            info["text"] = short(obj.data.body, 80)
        except UnicodeDecodeError:  # some label bodies hold bytes that are not valid UTF-8
            info["text"] = None
    if obj.animation_data and obj.animation_data.action:
        info["action"] = obj.animation_data.action.name
    if depsgraph is not None and obj.type in {"MESH", "CURVE", "SURFACE", "META", "FONT"}:
        evaluated = obj.evaluated_get(depsgraph)
        mesh = evaluated.to_mesh()
        try:
            info["evaluated_triangles"] = mesh_triangles(mesh) if mesh else 0
        finally:
            evaluated.to_mesh_clear()
    return info


def name_patterns(names):
    report = {}
    for key, pattern in SIDE_PATTERNS.items():
        hits = [n for n in names if pattern.search(n)]
        report[key] = {"count": len(hits), "examples": hits[:EXAMPLES_PER_PATTERN]}
    numbered = [n for n in names if NUMERIC_SUFFIX.search(n)]
    report["numeric_suffix"] = {"count": len(numbered), "examples": numbered[:EXAMPLES_PER_PATTERN]}
    return report


def top_level_summary(objects):
    summary = defaultdict(lambda: {"objects": 0, "types": Counter(), "triangles": 0, "evaluated_triangles": 0})
    for info in objects:
        tops = {path.split("/")[0] for path in info["collections"]} or {"(scene root)"}
        for top in tops:
            entry = summary[top]
            entry["objects"] += 1
            entry["types"][info["type"]] += 1
            entry["triangles"] += info.get("triangles", 0)
            entry["evaluated_triangles"] += info.get("evaluated_triangles", 0)
    return {top: {**v, "types": dict(v["types"])} for top, v in sorted(summary.items())}


def main():
    args = parse_args()
    paths = collection_paths()
    layer_flags = layer_collection_flags()
    depsgraph = bpy.context.evaluated_depsgraph_get() if args.evaluated else None

    objects, errors = [], []
    for obj in bpy.data.objects:
        try:
            objects.append(describe_object(obj, paths, depsgraph))
        except Exception as exc:  # keep going: one broken object must not stop the report
            errors.append({"object": obj.name, "error": short(exc, 300)})

    names = [o["name"] for o in objects]
    report = {
        "file": bpy.data.filepath or "(unsaved)",
        "saved_with_blender": ".".join(str(v) for v in bpy.data.version),
        "inspected_with_blender": bpy.app.version_string,
        "counts": {
            "objects": len(bpy.data.objects),
            "meshes": len(bpy.data.meshes),
            "curves": len(bpy.data.curves),
            "materials": len(bpy.data.materials),
            "collections": len(bpy.data.collections),
            "texts": len(bpy.data.texts),
            "images": len(bpy.data.images),
            "scenes": len(bpy.data.scenes),
        },
        "object_types": dict(Counter(o["type"] for o in objects)),
        "modifier_types": dict(Counter(m.split(":")[0] for o in objects for m in o["modifiers"])),
        "triangles_total": sum(o.get("triangles", 0) for o in objects),
        "evaluated_triangles_total": sum(o.get("evaluated_triangles", 0) for o in objects) if args.evaluated else None,
        "top_level": top_level_summary(objects),
        "name_patterns": name_patterns(names),
        "duplicate_base_names": sum(1 for c in Counter(NUMERIC_SUFFIX.sub("", n) for n in names).values() if c > 1),
        "scene_props": {s.name: custom_props(s) for s in bpy.data.scenes},
        "texts": [{"name": t.name, "lines": len(t.lines), "first_line": short(t.lines[0].body if t.lines else "", 120)} for t in bpy.data.texts],
        "collection_tree": [collection_tree(s.collection, layer_flags) for s in bpy.data.scenes],
        "objects": objects,
        "errors": errors,
    }

    with open(args.out, "w", encoding="utf-8") as handle:
        json.dump(report, handle, ensure_ascii=False, indent=1)

    print(f"INVENTORY objects={len(objects)} errors={len(errors)} types={report['object_types']}")
    print(f"INVENTORY triangles={report['triangles_total']} evaluated={report['evaluated_triangles_total']}")
    for top, entry in report["top_level"].items():
        evaluated = f" ({entry['evaluated_triangles']} evaluated)" if args.evaluated else ""
        print(f"INVENTORY  {top}: {entry['objects']} objects, {entry['triangles']} triangles{evaluated}, types {entry['types']}")
    print(f"INVENTORY report written to {args.out}")


main()
