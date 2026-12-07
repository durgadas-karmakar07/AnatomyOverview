# AnatomyOverview

A free 3D atlas of the human body. Explore it layer by layer, search and isolate any part, and read sourced explanations in Basic or MBBS depth.

> Status: early development. The app shell is in place; the 3D viewer is not built yet.

## Development

Requirements: Node.js 22.12 or newer.

```bash
npm install
npm run dev           # dev server at http://localhost:5173
npm run build         # production build into dist/
npm run preview       # serve the production build locally
npm run lint          # ESLint
npm run format        # format all files with Prettier
npm run format:check  # check formatting without changing files
npm test              # unit tests with Vitest
```

## Model pipeline

The 3D models are built from the open source files listed in [CREDITS.md](CREDITS.md). Source files stay outside this repository; the commands below assume they sit in `../raw/`.

```bash
# list every object in a .blend file (coverage report; --evaluated counts final triangles)
blender -b --factory-startup --disable-autoexec ../raw/model.blend --python pipeline/blender/inventory.py -- --out ../raw/reports/inventory-evaluated.json --evaluated

# export one body system (a top-level collection) to .glb
blender -b --factory-startup --disable-autoexec ../raw/model.blend --python pipeline/blender/export_system.py -- --collection "1: Skeletal system" --out ../raw/export/skeletal.glb

# make the desktop and phone versions; fails if a named part is lost
node pipeline/models/compress.js ../raw/export/skeletal.glb ../raw/export

# or export and compress all nine systems (list in pipeline/models/systems.js) into the data repository
node pipeline/models/export-all.js --blender <path to blender> --blend ../raw/model.blend --raw ../raw/export --models ../AnatomyOverview-data/models

# build structures.json from the inventory and the exported models
node pipeline/models/structures.js --inventory ../raw/reports/inventory-evaluated.json --data ../AnatomyOverview-data --review ../raw/reports/structures-review.json

# add Latin names from TA2.csv (Z-Anatomy repository, pinned to one revision)
node pipeline/models/latin.js --ta2 ../raw/z-anatomy/ta2/TA2.csv --data ../AnatomyOverview-data --revision ba601dcd58059ae2d8502fc712e0743efaaf6c02 --review ../raw/reports/latin-review.json

# check structures.json, part names and file sizes in the data repository
node pipeline/models/validate.js --data ../AnatomyOverview-data

# open the models in ../raw/export in a test page (add -- --host to open it from a phone)
npm run model-check
```

`--disable-autoexec` stops scripts stored inside a .blend file from running. Objects listed in `pipeline/blender/leave_out.json` are never exported: they may come from sources whose licence is not compatible with CC BY-SA 4.0 (see the data repository's CREDITS.md).

## Repositories

| Repository                                                                          | Contents                                   | Licence      |
| ----------------------------------------------------------------------------------- | ------------------------------------------ | ------------ |
| AnatomyOverview (this one)                                                          | The app: interface, 3D viewer and pipeline | MIT          |
| [AnatomyOverview-data](https://github.com/durgadas-karmakar07/AnatomyOverview-data) | 3D models and content, on GitHub Pages     | CC BY-SA 4.0 |

## Deployment

The app is hosted on Netlify. Only the `release` branch is built; day-to-day work goes to `main`. 3D models and content are served from the data repository, not from Netlify.

## Content policy

Every block of anatomy text is imported from a named open source, together with its source link, licence, revision and import date. A section without a source is not shown.

## Credits and licence

All libraries, fonts, models and text sources are listed in [CREDITS.md](CREDITS.md). The code is released under the [MIT License](LICENSE).

## Medical disclaimer

AnatomyOverview is for learning only. It is not medical advice and does not replace a qualified health professional.
