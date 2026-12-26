"""Turns the zone pictures of the MakeHuman base mesh (CC0 1.0) into plain grey numbers that
the Node scripts can read: one byte per pixel, 1024 x 1024, first row on top.

Usage: python -I pipeline/models/skin/masks.py <mpfb data folder>/textures <output folder>
"""

import sys
from pathlib import Path

from PIL import Image

SIZE = 1024


def main():
    source, target = Path(sys.argv[1]), Path(sys.argv[2])
    target.mkdir(parents=True, exist_ok=True)
    for picture in sorted(source.glob("mpfb_*.jpg")):
        grey = Image.open(picture).convert("L").resize((SIZE, SIZE), Image.LANCZOS)
        name = picture.stem.removeprefix("mpfb_")
        (target / f"{name}.bin").write_bytes(grey.tobytes())
        print(name)


main()
