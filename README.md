# AnatomyOverview

A free 3D atlas of the human body that runs in the browser. Turn the body around, peel it layer by layer, search any part by its English or Latin name, isolate what you are studying and share the exact view as a link.

![The organs of the chest and abdomen in the AnatomyOverview atlas, each in its own colour, with the liver selected and its Latin name in the details panel](screenshots/desktop-organs.webp)

> **Status:** early development. The explorable 3D body (part 1 of the plan) is complete. Sourced text for every part, 2D diagrams, export, accounts and study tools are planned; see [Roadmap](#roadmap).

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [How it is built](#how-it-is-built)
- [Tech stack](#tech-stack)
- [Local setup](#local-setup)
- [Scripts](#scripts)
- [Tests and checks](#tests-and-checks)
- [Project structure](#project-structure)
- [Model pipeline](#model-pipeline)
- [Content pipeline](#content-pipeline)
- [Deployment](#deployment)
- [Content rules](#content-rules)
- [Roadmap](#roadmap)
- [Feedback](#feedback)
- [Credits and licences](#credits-and-licences)
- [Medical disclaimer](#medical-disclaimer)

## Features

### 3D viewer

- 3,693 selectable parts in nine body systems, built from the open Z-Anatomy models.
- **18 layers** in three sections:
  - _Outside in:_ skin, muscles, muscle attachments, tendons and ligaments, joints and cartilage, skeleton.
  - _Vessels and nerves:_ arteries, veins, lymphatic system, nerves.
  - _Organs:_ brain and spinal cord, sense organs, respiratory, heart, digestive, urinary, reproductive, endocrine.
- Every layer can be shown or hidden, shown alone (**Solo**) or faded with its own opacity slider. **Only these** shows one whole section, for example all organs.
- **Body side:** show both sides, only the left or only the right. Parts on the midline always stay visible.
- **Peel:** one slider fades the layers away from the outside in, from the skin down to the organs.
- Parts are coloured by system, with their own shades for organs such as the liver, intestines, kidneys and lungs. Thin covering sheets (fasciae, pleura, omentum, meninges) are drawn see-through, so they never hide the organs beneath them.
- Only the skeleton loads at first. Other systems load the first time their layer is switched on, with a progress indicator and a retry button.
- **Quality setting:** _Auto_ uses the lighter phone models on touch screens and small screens and the detailed models elsewhere; _High_ and _Low_ force one or the other. The choice is remembered in the browser.

### Cameras and navigation

- **Orbit camera:** turn freely around the body; once a part is selected, the camera turns around that part.
- **Capsule camera:** stays level; drag up and down to move along the body and sideways to turn around it.
- **Fly to:** double-click or double-tap a part, press <kbd>F</kbd>, or use the Fly to button.
- **View cube:** click a face, edge or corner for front, side, top or diagonal views. Zoom and reset buttons sit below it.
- Hovering a part shows its name next to the pointer. The selected part gets an outline and a soft glow, and its system, name, Latin name and side appear in the details panel.

### Selection tools

- **Multi-select:** <kbd>Shift</kbd>, <kbd>Ctrl</kbd> or <kbd>Cmd</kbd> + click, or the Multi-select tool on touch screens. A tray lists the selected parts as removable chips.
- **Isolate:** show only the selected parts and fly to them.
- **Ghost:** turn everything else into faint glass, so the selected parts stay solid and in context.
- **Hide** and **Unhide all**.
- **Undo and redo** for every visibility change (layers, opacity, solo, body side, isolate, ghost, hide), up to 50 steps.

### Views saved in the link

The address bar always holds the current view: camera, camera style, layers and their opacity, selection, hidden parts, isolate or ghost, body side and peel. Only what differs from the opening view is written, so links stay short. **Copy link** copies it, and opening the link shows exactly the same view. The link format is versioned, so links made today keep working as the app grows.

### Reading

- Selecting a part shows its text in Basic or MBBS depth, in sections. A part without a text of its own shows that of the structure it belongs to, and says so.
- The Diseases tab lists infections, cancers, other diseases and microbes. Opening one turns the body to glass and marks the body parts its sources name.
- Every section names its article, revision, authors and licence, with a link to report an error.

### Search

- Finds every part, group and layer by its English name, its Latin name from Terminologia Anatomica (TA2) or a common synonym from Wikidata: "os femoris" finds the femur, "collarbone" finds the clavicle.
- Typo-tolerant: "femer" still finds the femur.
- Results are grouped by layer, show the Latin name and side, and can be filtered by layer. Use <kbd>↑</kbd> <kbd>↓</kbd> <kbd>Enter</kbd> and <kbd>Esc</kbd>, and press <kbd>/</kbd> to open the search from anywhere. Recent searches are remembered in the browser.
- Choosing a part selects it and flies to it, turning on its layer if needed. Choosing a group keeps its parts solid and ghosts the rest. Choosing a layer shows it in full and fades the others.
- On phones, search opens full screen.

### Parts tree

- A **Parts** tab next to **Layers** lists the body as a tree: ten top groups and every group and part beneath them, with part counts.
- Checkboxes show or hide a whole branch (checked, unchecked or partly shown).
- Full keyboard support: <kbd>↑</kbd> <kbd>↓</kbd> <kbd>Home</kbd> <kbd>End</kbd> to move, <kbd>→</kbd> <kbd>←</kbd> to open and close, <kbd>Enter</kbd> to show a branch and <kbd>Space</kbd> to toggle its checkbox.

### Keyboard shortcuts

| Key                            | Action                                                        |
| ------------------------------ | ------------------------------------------------------------- |
| <kbd>/</kbd>                   | Open search                                                   |
| <kbd>F</kbd>                   | Fly to the selection                                          |
| <kbd>R</kbd>                   | Reset the view                                                |
| <kbd>I</kbd>                   | Isolate the selection                                         |
| <kbd>G</kbd>                   | Ghost everything except the selection                         |
| <kbd>H</kbd>                   | Hide the selection                                            |
| <kbd>Esc</kbd>                 | Clear the selection, then leave isolate or ghost              |
| <kbd>Ctrl</kbd> + <kbd>Z</kbd> | Undo                                                          |
| <kbd>Ctrl</kbd> + <kbd>Y</kbd> | Redo (also <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd>) |
| <kbd>Shift</kbd> + click       | Add a part to the selection                                   |
| Double-click                   | Fly to a part                                                 |

### Accessibility

The whole interface works with the keyboard and shows a visible focus ring. Screen readers hear what the 3D view shows and which part was selected. Camera flights and fades are replaced by instant cuts when the system asks for reduced motion.

### Home page and screen sizes

- The Home page (`/`) introduces the atlas with a slowly turning 3D skeleton. The atlas itself lives at `/explore`, and both pages load as separate chunks.
- The layout follows the screen width:

| Width        | Layout                                                                     |
| ------------ | -------------------------------------------------------------------------- |
| 1280 px+     | Three columns: layers and parts panel, 3D view, details                    |
| 1024–1279 px | Icon rail (opens the layers and parts panel as a drawer), 3D view, details |
| 768–1023 px  | Icon rail and 3D view; the details of the selected part open as a drawer   |
| Below 768 px | Full-screen 3D view, Layers button, details card, icon-only toolbar        |

## Screenshots

All screenshots are rendered from the app's own 3D view. The image at the top shows _Only these_ on the Organs section, with the liver selected.

**Home page.**

![The Home page with the title "The human body, layer by layer" next to a turning 3D skeleton](screenshots/home-desktop.webp)

**Opening view.** The skeleton, with the layers panel on the left and the details panel on the right.

![The skeleton in the atlas, with the layers panel on the left and the details panel on the right](screenshots/desktop-skeleton.webp)

**Ghost.** The heart stays solid while the skin, muscles, skeleton and vessels around it turn to glass.

![The heart shown solid inside a see-through body](screenshots/desktop-ghost.webp)

**Search with Latin names.** "os femoris" finds the left and right femur.

![The search dropdown listing the femur for the Latin search "os femoris"](screenshots/desktop-search.webp)

**Parts tree.** The skeletal system opened down to the bones of the upper limb, which are kept solid while the rest is ghosted.

![The Parts tab with the skeletal system expanded and the bones of the upper limb highlighted](screenshots/desktop-parts.webp)

**On a phone.** The same tools at 375 px: the opening view, a selected part with its details card, and the full-screen search.

<p>
  <img src="screenshots/phone-skeleton.webp" width="250" alt="The skeleton on a phone screen" />
  <img src="screenshots/phone-selected.webp" width="250" alt="The liver selected on a phone, with its details card" />
  <img src="screenshots/phone-search.webp" width="250" alt="Full-screen search on a phone, finding the femur for the misspelled search femer" />
</p>

## How it is built

The app and its data live in two repositories and are hosted in two places, so the large model files never pass through the app's host.

```
Browser
 ├── anatomyoverview.netlify.app                 the app: HTML, JavaScript, CSS, fonts
 │     (this repository, built by Netlify from the release branch)
 │
 └── durgadas-karmakar07.github.io/AnatomyOverview-data/
       (AnatomyOverview-data repository, served by GitHub Pages)
       ├── structures.json                       index of every part and group
       ├── content/<Wikidata id>.json            sourced text and facts for a structure
       └── models/<system>-desktop.glb           nine body systems, each in a detailed
           models/<system>-phone.glb             and a lighter phone version
```

- **The app** (this repository, MIT) is a React single-page app with two pages: Home at `/` and the atlas at `/explore`. Netlify serves `index.html` for every path, and `src/main.jsx` picks the page. Each page and the 3D code load as separate chunks, so the first visit stays small. A view link made for `/` (`/#v=1&…`) moves to `/explore` on its own.
- **The data** ([AnatomyOverview-data](https://github.com/durgadas-karmakar07/AnatomyOverview-data), CC BY-SA 4.0) holds the compressed `.glb` models, `structures.json` and `content/`. `structures.json` has 4,089 entries (3,693 parts and 396 groups) with id, name, Latin name, TA2 number, Wikidata and FMA ids, synonyms, kind, system, body regions, side, parent, children, the model node of each part and whether it has content. Each file in `content/` holds the sourced text and facts for one Wikidata item, shared by the structures that map to it (for example the left and right femur). The address of the data site is set in `src/viewer/data.js`; while developing, the `VITE_DATA_URL` environment variable can point the app at a local copy of the data.
- **Rendering:** the parts are drawn as about 40 batched meshes, one per colour per system, so even all nine systems at once (about six million triangles) stay interactive. Picking uses each part's own mesh with a bounding-volume tree built in idle time. The models are compressed with meshoptimizer and decoded in the browser.
- **State** lives in one Zustand store (`src/viewer/store.js`): layers, selection, hidden parts, isolate or ghost, history for undo and redo. The view link is read and written by `src/viewer/link.js` and `src/lib/useLinkSync.js`.
- **Security:** `netlify.toml` sets a strict Content Security Policy that only allows the app itself and the data site. `'wasm-unsafe-eval'` lets the WebAssembly model decoder start; it does not allow JavaScript `eval`.

## Tech stack

| Area              | Choice                                                                                                                                       |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| App               | [React](https://react.dev) 19 and [Vite](https://vite.dev) 8, JavaScript                                                                     |
| Styling           | [Tailwind CSS](https://tailwindcss.com) 4 with the project's design tokens                                                                   |
| 3D                | [three.js](https://threejs.org), [React Three Fiber](https://github.com/pmndrs/react-three-fiber) and [drei](https://github.com/pmndrs/drei) |
| Picking           | [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh)                                                                                |
| Outlines and glow | [postprocessing](https://github.com/pmndrs/postprocessing) and @react-three/postprocessing                                                   |
| State             | [Zustand](https://github.com/pmndrs/zustand)                                                                                                 |
| Search            | [MiniSearch](https://github.com/lucaong/minisearch), loaded the first time search opens                                                      |
| Icons and fonts   | [Tabler Icons](https://tabler.io/icons); Inter and Newsreader, self-hosted through Fontsource                                                |
| Quality           | ESLint, Prettier, Vitest                                                                                                                     |
| Model pipeline    | [Blender](https://www.blender.org) with Python scripts, [glTF Transform](https://gltf-transform.dev) with meshoptimizer                      |
| Hosting           | Netlify (app), GitHub Pages (models and data)                                                                                                |

## Local setup

Requirements:

- [Node.js](https://nodejs.org) 22.12 or newer (includes npm)
- [Git](https://git-scm.com)
- An internet connection: the models and `structures.json` are loaded from the data site even when the app runs locally.
- A recent version of Chrome, Edge, Firefox or Safari with WebGL 2.

In PowerShell:

```powershell
git clone https://github.com/durgadas-karmakar07/AnatomyOverview.git
cd AnatomyOverview
npm ci
npm run dev
```

Open http://localhost:5173 for the Home page, or http://localhost:5173/explore for the atlas. The skeleton appears after a few seconds.

To open the app from a phone on the same Wi-Fi network, start it with `npm run dev -- --host` and open the "Network" address that Vite prints.

To try the production build locally:

```powershell
npm run build
npm run preview
```

Then open http://localhost:4173.

## Scripts

| Command                | What it does                                                                  |
| ---------------------- | ----------------------------------------------------------------------------- |
| `npm run dev`          | Development server at http://localhost:5173 with hot reload                   |
| `npm run build`        | Production build into `dist/`                                                 |
| `npm run preview`      | Serves the production build at http://localhost:4173                          |
| `npm run lint`         | Checks the code with ESLint                                                   |
| `npm run format`       | Formats every file with Prettier                                              |
| `npm run format:check` | Checks formatting without changing files                                      |
| `npm test`             | Runs the unit tests once with Vitest                                          |
| `npm run test:watch`   | Runs the unit tests again on every change                                     |
| `npm run model-check`  | Opens a test page for exported models (see [Model pipeline](#model-pipeline)) |

## Tests and checks

The unit tests in `tests/` cover the view link format, the viewer store (selection, visibility, undo and redo), search, layers and colours, the page shells (Home and the atlas), and the pipeline scripts that build and validate `structures.json`, map structures to Wikidata and split Wikipedia articles into sections.

Before every commit, all of these must pass:

```powershell
npm run lint
npm run format:check
npm test
npm run build
```

When the data changes, also validate the data repository (it sits next to this one):

```powershell
node pipeline/models/validate.js --data ../AnatomyOverview-data
```

It checks every entry of `structures.json` (ids, systems, parents, model files), that each part name exists in its model, that every content file gives each section a source with link, licence, revision and import date, and the size budgets: at most 20 MB per file, 5 MB for the first view and 1 GB for the whole data site.

## Project structure

```
AnatomyOverview/
├── src/
│   ├── main.jsx           entry point: picks Home or the atlas from the address
│   ├── App.jsx            the atlas page: layout and keyboard shortcuts
│   ├── pages/             Home page and its turning 3D skeleton
│   ├── components/        layers panel, icon rail, parts tree, search, toolbar, details
│   ├── lib/               page choice, view link sync and media query hooks
│   └── viewer/            3D scene, cameras, layers, colours, store, search index, view link
├── public/                favicon
├── pipeline/
│   ├── blender/           Blender scripts: inventory, export, list of left-out objects
│   ├── models/            compression, structures.json, Latin names, validation, model check page
│   └── content/           Wikidata mapping and synonyms, text import from Wikipedia
├── tests/                 Vitest unit tests
├── screenshots/           images used in this README
├── netlify.toml           build settings, security headers and caching
├── CREDITS.md             every library, font, model and data source
└── LICENSE                MIT
```

## Model pipeline

The 3D models are built from the open source files listed in [CREDITS.md](CREDITS.md). Source files stay outside this repository; the commands below assume they sit in `../raw/`. `blender` stands for the Blender executable, for example `& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"` in PowerShell.

```powershell
# list every object in a .blend file (coverage report; --evaluated counts final triangles)
blender -b --factory-startup --disable-autoexec ../raw/model.blend --python pipeline/blender/inventory.py -- --out ../raw/reports/inventory-evaluated.json --evaluated

# export one body system (a top-level collection) to .glb
blender -b --factory-startup --disable-autoexec ../raw/model.blend --python pipeline/blender/export_system.py -- --collection "1: Skeletal system" --out ../raw/export/skeletal.glb

# make the desktop and phone versions; fails if a named part is lost
node pipeline/models/compress.js ../raw/export/skeletal.glb ../raw/export

# or export and compress all nine systems (list in pipeline/models/systems.js) into the data repository
node pipeline/models/export-all.js --blender "C:\path\to\blender.exe" --blend ../raw/model.blend --raw ../raw/export --models ../AnatomyOverview-data/models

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

## Content pipeline

The text and facts for the detail panel are imported by scripts, never written by hand. Run them in this order from this folder; the data repository sits next to it and answers from Wikimedia are cached in `../raw/content-cache`, so a second run sends no requests (add `--refresh` to ask again).

```powershell
# 1. map every structure to a Wikidata item (by TA2 number, else by name) and add its
#    Wikidata id, FMA id and English synonyms to structures.json
node pipeline/content/wikidata.js --data ../AnatomyOverview-data --cache ../raw/content-cache --review ../raw/reports/wikidata-review.json --contact https://github.com/durgadas-karmakar07/AnatomyOverview

# 2. import the English and Simple English Wikipedia articles and the Wikidata facts of the
#    matched structures into content/, and set hasContent in structures.json
node pipeline/content/import.js --data ../AnatomyOverview-data --cache ../raw/content-cache --limit 3000 --review ../raw/reports/content-review.json --contact https://github.com/durgadas-karmakar07/AnatomyOverview

# 3. import the disease, cancer and microbe pages into diseases/
node pipeline/content/diseases.js --data ../AnatomyOverview-data --cache ../raw/content-cache --review ../raw/reports/diseases-review.json --contact https://github.com/durgadas-karmakar07/AnatomyOverview

# 4. check structures.json, every content file and every disease page
node pipeline/models/validate.js --data ../AnatomyOverview-data
```

- **Mapping.** A structure is matched by its TA2 number (Wikidata property P7173). One without a match is matched by its English name against the labels, then the aliases, of anatomy items. Only a single match counts; when a number or name fits several items, the human item ("human eye") or the item with the same name is taken, and anything else goes to the review list. Muscle attachment areas are not matched.
- **Which article.** An item's own English article; an article it only redirects to a wider subject (Nasopharynx to Pharynx) is not used. Wikidata often has a separate item for the human structure ("human heart") whose own article only redirects to the general one ("Heart"), or has none; then the article named like the general item is used, and the content file says so.
- **Which structures.** The ones whose English Wikipedia article had the most page views in the last 60 days. `--limit` sets how many; 3000 takes every structure with an article of its own.
- **Diseases.** `diseases.js` holds only the list of articles and their groups. The text comes from the same two Wikipedias. The body parts marked in 3D come from Wikidata (anatomical location, afflicts) or, where it names none in the model, are the organs named in the introduction of the article; the page says which.
- **Text.** The English article fills the MBBS level and its Simple English counterpart (from the English article's language links), where there is one, the Basic level. Each article is split into the panel's sections by its headings (overview, structure, blood supply, nerve supply, lymphatic drainage, development, variation, function, clinical significance); sections such as history or other animals are left out. The words are kept as published: only spacing, HTML entities and empty brackets left by removed pronunciations are tidied. Every section stores its article title, revision link, history (authors) link, licence and import date.
- **Facts.** Location, muscle origin, insertion and action, arterial supply, venous and lymphatic drainage, nerve supply, branch of and connects with, from Wikidata (CC0), with the structure ids they match so the panel can select them.
- **Review lists.** `wikidata-review.json` lists names without a match, names that fit several items, matches made by an alias and kinds that differ from Wikidata. `content-review.json` lists, for each imported structure, the sections found in each level and the main sections missing.
- **Wikimedia limits.** Requests go one at a time. Without a contact address in the User-Agent, Wikimedia allows 10 requests a minute and the scripts pace themselves to that; with `--contact` (a URL or an email) the limit is 200 a minute.

## Deployment

| Repository                                                                          | Contents                                   | Hosted on                  | Licence      |
| ----------------------------------------------------------------------------------- | ------------------------------------------ | -------------------------- | ------------ |
| AnatomyOverview (this one)                                                          | The app: interface, 3D viewer and pipeline | Netlify                    | MIT          |
| [AnatomyOverview-data](https://github.com/durgadas-karmakar07/AnatomyOverview-data) | 3D models and structure index              | GitHub Pages (from `main`) | CC BY-SA 4.0 |

- Day-to-day work goes to `main`, which Netlify never builds.
- A release is made by pushing `main` to the `release` branch (`git push origin main:release`). Netlify then runs `npm run build` with Node 22 and publishes `dist/`. The `ignore` command in `netlify.toml` skips every other branch.
- `netlify.toml` also sets the security headers and caches the hashed files in `assets/` for a year, so returning visitors download almost nothing.
- Models and data are never deployed with the app. They are published by pushing the data repository, which GitHub Pages serves with open cross-origin access.

## Content rules

- Every block of anatomy text is imported by a script from a named open source, together with its source link, licence, revision and import date. No anatomy text is written by hand for the app.
- A section without a sourced text is not shown.
- Images are rendered from the app's own 3D view or come from openly licensed sources with credit.
- The part names come from the Z-Anatomy models and the Latin names from Terminologia Anatomica (TA2), both imported by the pipeline with their source and revision.
- Text comes from English Wikipedia (MBBS level) and Simple English Wikipedia (Basic level), both CC BY-SA 4.0; facts and synonyms come from Wikidata (CC0). See [Content pipeline](#content-pipeline).

## Roadmap

Planned, in this order:

1. **Learn:** sourced text for every part in a Basic and an MBBS level, with a source line on every section; 2D labelled diagrams; PNG and PDF export; animations such as the cardiac cycle and breathing.
2. **Study:** Google sign-in, notes, bookmarks and saved scenes; quizzes and flashcards; offline use as an installed app.

## Feedback

Found a wrong name, a misplaced part or a bug? Please [open an issue](https://github.com/durgadas-karmakar07/AnatomyOverview/issues) and, for anatomy corrections, cite a source.

## Credits and licences

- **Code:** this repository is released under the [MIT License](LICENSE).
- **Models and data:** the [AnatomyOverview-data](https://github.com/durgadas-karmakar07/AnatomyOverview-data) repository is released under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The models are adapted from [Z-Anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy) (CC BY-SA 4.0), which is based on [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html) by the Database Center for Life Science (CC BY-SA 2.1 Japan). Latin names come from TA2 as compiled by Z-Anatomy. Text comes from English and Simple English Wikipedia (CC BY-SA 4.0), with a link to the article revision and its authors in every content file; synonyms and facts come from Wikidata (CC0). Its [CREDITS.md](https://github.com/durgadas-karmakar07/AnatomyOverview-data/blob/main/CREDITS.md) lists every source and the areas left out for licence reasons.
- **Screenshots:** the images in `screenshots/` show these models and are shared under CC BY-SA 4.0.
- **Libraries, fonts and tools:** listed with their licences in [CREDITS.md](CREDITS.md).

## Medical disclaimer

AnatomyOverview is for education only. It is not medical advice and must not be used for diagnosis or treatment. The models are simplified and may contain errors or leave out structures. Always consult a qualified health professional about any medical question.
