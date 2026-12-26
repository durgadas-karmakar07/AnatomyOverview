# AnatomyOverview

A free 3D atlas and study website of the human body, a man and a woman, that runs in the browser. Turn the body around, peel it layer by layer and find any part by its English or Latin name. Follow guided journeys, watch the heart beat, test yourself with quizzes and flashcards, keep notes, and print a labelled study sheet of any view.

![The organs of the chest and abdomen in the AnatomyOverview atlas, each in its own colour, with the liver selected and its Latin name in the details panel](screenshots/desktop-organs.webp)

> **Status:** the two bodies, the sourced texts, the diseases in 3D and the study tools are ready to use, also offline. Signing in with Google is optional and keeps the library the same on every device. What comes next is in the [Roadmap](#roadmap).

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
- [Pictures](#pictures)
- [Deployment](#deployment)
- [Content rules](#content-rules)
- [Roadmap](#roadmap)
- [Feedback](#feedback)
- [Credits and licences](#credits-and-licences)
- [Medical disclaimer](#medical-disclaimer)

## Features

### 3D viewer

- **Two bodies:** a **Man | Woman** switch at the top left. Layers, camera and selection are kept where the other body has the same parts, and a link remembers which body it shows.
  - _Man:_ 3,945 selectable parts in nine body systems, built from the open Z-Anatomy models. The surface of his brain, his bowel and the inside of his kidneys come from the Human Reference Atlas.
  - _Woman:_ 4,008 selectable parts. 989 of them come from the scans of the Human Reference Atlas (heart, lungs, brain, bowel, pelvis, legs, breasts, uterus and more). Bones, muscles, vessels and nerves the scans do not have are fitted from the man to her skeleton and skin; the details panel says so for every part.
- **19 layers** in three sections:
  - _Outside in:_ skin, fasciae, muscles, muscle attachments, tendons and ligaments, joints and cartilage, skeleton.
  - _Vessels and nerves:_ arteries, veins, lymphatic system, nerves.
  - _Organs:_ brain and spinal cord, sense organs, respiratory, heart, digestive, urinary, reproductive, endocrine.
- Every layer can be shown or hidden, shown alone (**Solo**) or faded with its own opacity slider. **Only these** shows one whole section, for example all organs.
- **Body side:** show both sides, only the left or only the right. Parts on the midline always stay visible.
- **Peel:** one slider takes the layers away from the outside in, from the skin down to the organs, in one of three ways:
  - _Whole:_ on the whole body.
  - _Half:_ only on the body's left half, so the skin stays on one side and the inside shows on the other.
  - _X-ray:_ what is peeled stays as a clear outline around the rest.
- **Skin tone:** a slider from light to dark, remembered in the browser.
- **Natural tissues:** every part has the colour it has in the body, and every tissue its own surface: pores, creases and fingerprints on the skin, single hairs from the head to the nostrils, fibres that follow the pull of each muscle and end in pale tendon, moist organs with fine vessels, and eyes with a clear cornea. The surfaces are worked out on the graphics card, so the models carry no pictures.
- Thin covering sheets (fasciae, pleura, omentum, meninges) are drawn see-through, so they never hide the organs beneath them.
- Only the skeleton loads at first. Other systems load the first time their layer is switched on, with a progress indicator and a retry button.
- **Quality setting:** _Auto_ uses the lighter phone models on touch screens and small screens and the detailed models elsewhere; _High_ and _Low_ force one or the other. The choice is remembered in the browser.

### Cameras and navigation

- **Orbit camera:** turn freely around the body; once a part is selected, the camera turns around that part.
- **Capsule camera:** stays level; drag up and down to move along the body and sideways to turn around it.
- **Fly to:** double-click or double-tap a part, press <kbd>F</kbd>, or use the Fly to button.
- **View cube:** click a face, edge or corner for front, side, top or diagonal views. Zoom and reset buttons sit below it.
- Hovering a part shows its name next to the pointer. The selected part gets an outline and a soft glow, and its system, name, Latin name and side appear in the details panel.
- **Labels:** pin the name of a part to it with a thin line, in English or, at the MBBS depth, in Latin.

### Selection tools

- **Multi-select:** <kbd>Shift</kbd>, <kbd>Ctrl</kbd> or <kbd>Cmd</kbd> + click, or the Multi-select tool on touch screens. A tray lists the selected parts as removable chips.
- **Isolate:** show only the selected parts and fly to them.
- **Ghost:** turn everything else into faint glass, so the selected parts stay solid and in context.
- **Hide** and **Unhide all**.
- **Undo and redo** for every visibility change (layers, opacity, solo, body side, isolate, ghost, hide), up to 50 steps.

### Views saved in the link

The address bar always holds the current view: body, camera, camera style, layers and their opacity, selection, labels, hidden parts, isolate or ghost, body side, peel and its style, and the open disease, lesson, quiz, animation or diagram with its step. Only what differs from the opening view is written, so links stay short. **Copy link** copies it, and opening the link shows exactly the same view. The link format is versioned: links of the first version still work.

### Reading

- Selecting a part shows its text in Basic or MBBS depth, in sections. A part without a text of its own shows that of the structure it belongs to, and says so.
- The Diseases tab lists infections, cancers, other diseases and microbes. Opening one turns the body to glass and marks the body parts its sources name.
- **Diseases in 3D:** 80 of the 81 disease and microbe pages play as a short walk through the body: where a disease starts or gets in, how it spreads, what it does and what treatment does. The affected organs are stained, microbes travel along the airways, vessels or nerves, and tumours grow and send out cells. Every step shows the sourced sentences it follows, with play, pause and step buttons, half speed and body parts you can select. Helpful and harmful microbes are marked, with the sentence that says so. The pictures are simplified and not to scale, and the player says so.
- Every section names its article, revision, authors and licence, with a link to report an error.

### Studying

- **Study page** (`/study`): cards with a picture for 14 guided journeys, 8 animations, 10 body systems, 15 organs, 12 groups of bones and 17 groups of muscles, each for the man and the woman, and the way to 7 quizzes and the diseases. Every card opens in the 3D view.
- **Guided journeys:** step by step through the body, such as the way of the blood through the heart and lungs, the way of food or the bones from the shoulder to the fingers. Each step lights up its part inside a body of glass and shows its sourced text. The page remembers how far you got.
- **Animations:** heartbeat, breathing, blood flow, the knee-jerk reflex, and the elbow, shoulder, hip and knee with the muscles that move them. Pause them, drag through them or slow them down; the panel names what happens in each phase. They are simplified drawings, not measurements, and say so.
- **Quizzes:** ten questions on bones, muscles, organs, the brain, vessels, nerves or joints. _Find it_ asks you to click a part in the 3D view, _Name it_ lights one up and offers four names. At the MBBS depth the questions use the Latin names. The result lists what to look at again.
- **Flashcards:** for every quiz topic, for your saved parts and for your own study sets. A name you knew comes back after a day, then after longer and longer breaks; one you did not know comes back in the same round.
- **My library** (`/library`): saved parts, notes with simple formatting, saved views and study sets. Everything stays in the browser, without an account, and can be downloaded as a file, loaded on another device or deleted.
- **Your account** (optional): sign in with Google, and the library, the progress and the flashcards are the same on every device. Changes made without a connection are sent later. If two devices changed different things, both changes stay. The account can be deleted at any time, with everything in it.

### Diagrams and study sheets

- **Diagram** (<kbd>D</kbd>): turns the current view into a clean picture with leader lines, on light, dark or clear paper. Labels are names, or numbers with a key for a self-test. The number of labels (4 to 32) and the title can be changed.
- **Save** it as a PNG in three sizes (up to 4800 × 6000 pixels) or as an A4 PDF with real text. The sources of the models are printed at the foot.
- **Study sheet:** prints the picture on A4 pages with its names, the sourced text of the selected part or the open disease, and your own note.

### Search

- Finds every part, group and layer by its English name, its Latin name from Terminologia Anatomica (TA2) or a common synonym from Wikidata: "os femoris" finds the femur, "collarbone" finds the clavicle.
- Typo-tolerant: "femer" still finds the femur.
- Results are grouped by layer, show the Latin name and side, and can be filtered by layer. Use <kbd>↑</kbd> <kbd>↓</kbd> <kbd>Enter</kbd> and <kbd>Esc</kbd>, and press <kbd>/</kbd> to open the search from anywhere. Recent searches are remembered in the browser.
- Choosing a part selects it and flies to it, turning on its layer if needed. A part that lies inside an organ or deep in the brain turns the rest to glass, so it can be seen. Choosing a group keeps its parts solid and ghosts the rest. Choosing a layer shows it in full and fades the others.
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
| <kbd>L</kbd>                   | Pin a label to the selection                                  |
| <kbd>S</kbd>                   | Half view                                                     |
| <kbd>X</kbd>                   | X-ray                                                         |
| <kbd>D</kbd>                   | Diagram                                                       |
| <kbd>Esc</kbd>                 | Clear the selection, then leave isolate or ghost              |
| <kbd>Ctrl</kbd> + <kbd>Z</kbd> | Undo                                                          |
| <kbd>Ctrl</kbd> + <kbd>Y</kbd> | Redo (also <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd>) |
| <kbd>Space</kbd>               | Play or pause the open disease, lesson or animation           |
| <kbd>?</kbd>                   | Help with all shortcuts                                       |
| <kbd>Shift</kbd> + click       | Add a part to the selection                                   |
| Double-click                   | Fly to a part                                                 |

### Accessibility

The whole interface works with the keyboard and shows a visible focus ring. Screen readers hear what the 3D view shows and which part was selected. The texts of both themes have a contrast of at least 4.5 to 1, and buttons are at least 44 px high on phones. Camera flights and fades are replaced by instant cuts when the system, or the setting in the app, asks for less motion.

### Settings and offline use

- **Settings:** dark, light or system theme, quality of the 3D view, size of the labels, less motion, and the depth of the texts. Three short tips greet a first visit.
- **Offline:** the site can be installed as an app. Its pages, and every model, text and picture that was opened before, also work without a connection; with one, the lists and texts always come fresh.

### Pages and screen sizes

- The Home page (`/`) introduces the atlas with a slowly turning 3D skeleton. The atlas itself lives at `/explore`; `/study`, `/library`, `/about`, `/credits`, `/privacy` and `/terms` are light pages that load as separate chunks.
- The layout follows the screen width:

| Width        | Layout                                                                     |
| ------------ | -------------------------------------------------------------------------- |
| 1280 px+     | Three columns: layers and parts panel, 3D view, details                    |
| 1024–1279 px | Icon rail (opens the layers and parts panel as a drawer), 3D view, details |
| 768–1023 px  | Icon rail and 3D view; the details of the selected part open as a drawer   |
| Below 768 px | Full-screen 3D view, Layers button, details card, icon-only toolbar        |

## Screenshots

All screenshots are taken from the running app. The image at the top shows _Only these_ on the Organs section, with the liver selected.

**Home page.**

![The Home page with the title "The human body, layer by layer" next to a turning 3D skeleton](screenshots/home-desktop.webp)

**Study page.** Every card opens in the 3D view.

![The Study page with cards for guided journeys, each with a picture of its part inside a body of glass](screenshots/desktop-study.webp)

**Opening view.** The skeleton, with the layers panel on the left and the details panel on the right.

![The skeleton in the atlas, with the layers panel on the left and the details panel on the right](screenshots/desktop-skeleton.webp)

**Half view.** The skin on one side, the inside on the other.

![A body cut down the middle: skin on one half, the layers beneath it on the other](screenshots/desktop-half.webp)

**Ghost.** The heart stays solid while the skin, muscles, skeleton and vessels around it turn to glass.

![The heart shown solid inside a see-through body](screenshots/desktop-ghost.webp)

**Guided journey.** Each step lights up its part and shows its sourced text.

![A step of the journey of the blood, with its part lit up in the 3D view and the text beside it](screenshots/desktop-lesson.webp)

**Animation.** The heartbeat, with what happens in each phase.

![The beating heart in the 3D view, with the phases of the heartbeat and play controls](screenshots/desktop-animation.webp)

**A disease in 3D.** The body turns to glass and shows where a disease starts, spreads and harms.

![A disease page: the affected organs stained in a body of glass, with the sourced sentences beside it](screenshots/desktop-disease.webp)

**Diagram.** Any view becomes a labelled picture to save or print.

![A labelled diagram on light paper with leader lines, and the options for saving it](screenshots/desktop-diagram.webp)

**Search with Latin names.** "os femoris" finds the left and right femur.

![The search dropdown listing the femur for the Latin search "os femoris"](screenshots/desktop-search.webp)

**Parts tree.** The skeletal system opened down to the bones of the upper limb, which are kept solid while the rest is ghosted.

![The Parts tab with the skeletal system expanded and the bones of the upper limb highlighted](screenshots/desktop-parts.webp)

**On a phone.** The same tools at 375 px: the opening view, a selected part with its details card, the full-screen search and a quiz.

<p>
  <img src="screenshots/phone-skeleton.webp" width="200" alt="The skeleton on a phone screen" />
  <img src="screenshots/phone-selected.webp" width="200" alt="The liver selected on a phone, with its details card" />
  <img src="screenshots/phone-search.webp" width="200" alt="Full-screen search on a phone, finding the femur for the misspelled search femer" />
  <img src="screenshots/phone-quiz.webp" width="200" alt="A quiz question on a phone, with a lit bone and four names to choose from" />
</p>

## How it is built

The app and its data live in two repositories and are hosted in two places, so the large model files never pass through the app's host.

```
Browser
 ├── anatomyoverview.netlify.app                 the app: HTML, JavaScript, CSS, fonts
 │     (this repository, built by Netlify from the release branch)
 │
 ├── durgadas-karmakar07.github.io/AnatomyOverview-data/
 │     (AnatomyOverview-data repository, served by GitHub Pages)
 │     ├── structures.json                       index of every part and group of the man
 │     ├── models/<system>-desktop.glb           his nine body systems, each in a detailed
 │     │   models/<system>-phone.glb             and a lighter phone version
 │     ├── woman/structures.json, woman/models/  the same for the woman
 │     ├── content/<Wikidata id>.json            sourced text and facts for a structure
 │     ├── diseases/<Wikidata id>.json           sourced text and 3D demo of a disease
 │     └── plates/man, plates/woman              pictures of the study cards, rendered by the app
 │
 └── Firebase (Google)                           only for those who sign in: the Google sign-in
                                                 and the library of each account (Firestore)
```

- **The app** (this repository, MIT) is a React single-page app. Netlify serves `index.html` for every path, and `src/main.jsx` picks the page. Each page and the 3D code load as separate chunks, so the first visit stays small. A view link made for `/` (`/#v=1&…`) moves to `/explore` on its own.
- **The data** ([AnatomyOverview-data](https://github.com/durgadas-karmakar07/AnatomyOverview-data), CC BY-SA 4.0) holds the compressed `.glb` models, `structures.json` and `content/`. `structures.json` has 4,346 entries (3,945 parts and 401 groups; the woman's index 4,398 entries) with id, name, Latin name, TA2 number, Wikidata and FMA ids, synonyms, kind, system, body regions, side, parent, children, the model node of each part and whether it has content. Each file in `content/` holds the sourced text and facts for one Wikidata item, shared by the structures that map to it (for example the left and right femur). The address of the data site is set in `src/viewer/data.js`; while developing, the `VITE_DATA_URL` environment variable can point the app at a local copy of the data.
- **Rendering:** the parts are drawn as 52 to 78 batched meshes, one per colour per system, so even all nine systems at once (4 to 5 million triangles) stay interactive. Picking uses each part's own mesh with a bounding-volume tree built in idle time. The models are compressed with meshoptimizer and decoded in the browser.
- **State** lives in one Zustand store (`src/viewer/store.js`): layers, selection, hidden parts, isolate or ghost, history for undo and redo. The view link is read and written by `src/viewer/link.js` and `src/lib/useLinkSync.js`.
- **Activities:** lessons, quizzes, flashcards, animations and diagrams are small modules in `src/activities/` that open inside the atlas and load on first use. Each one has a place in the link (`do=tour.blood.3`).
- **Animations** move the parts of the models themselves: `src/motion/` works out joints, heart walls, ribs and the flow of the blood for every moment.
- **What a visitor saves** (parts, notes, views, study sets, progress, flashcards, settings) stays in the browser's own storage. The app sets no cookies and has no analytics and no server of its own.
- **Accounts:** `src/account/` signs in with Google and keeps the browser's library and the account the same. Each note, view and study set is one Firestore document under `users/<id>`; a version number says whether there is anything new, so most visits read a single document. Every page works from the browser's own storage, and the Firebase code (one separate chunk) only loads for those who sign in.
- **Offline:** `public/sw.js` keeps the app's files and every model, text and picture that was opened. Nothing is saved in advance, so a first visit stays small.
- **Security:** `netlify.toml` sets a strict Content Security Policy that only allows the app itself, the data site and the few addresses of Google that signing in needs. `'wasm-unsafe-eval'` lets the WebAssembly model decoder start; it does not allow JavaScript `eval`. Everything that comes from a link, a loaded file, an account or the browser's storage is checked before it is used. `firestore.rules` lets each user read and change only their own documents, with fixed fields and sizes; it counts once it is published in the Firebase console.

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
| Accounts          | [Firebase](https://firebase.google.com): sign-in with Google and the Firestore database, loaded only for those who sign in                   |
| Export            | PNG through a canvas; the A4 PDF through a small writer of its own (`src/diagram/pdf.js`)                                                    |
| Quality           | ESLint, Prettier, Vitest                                                                                                                     |
| Model pipeline    | Node scripts with [glTF Transform](https://gltf-transform.dev), meshoptimizer, three.js and three-mesh-bvh                                   |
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

Open http://localhost:5173 for the Home page, http://localhost:5173/explore for the atlas or http://localhost:5173/study for the Study page. The skeleton appears after a few seconds.

To open the app from a phone on the same Wi-Fi network, start it with `npm run dev -- --host` and open the "Network" address that Vite prints.

To try the production build locally:

```powershell
npm run build
npm run preview
```

Then open http://localhost:4173. The offline part of the app only runs in this build, not in the development server.

`.env.example` lists the environment variables. None is needed: `VITE_DATA_URL` points the app at a local copy of the data, and the four `VITE_FIREBASE_…` values switch on the sign-in. To try it with a Firebase project of your own, turn on Google under Authentication, create a Firestore database, publish `firestore.rules` there, and copy the four values from the project settings into `.env.local`. For a published site, also add its address to the authorised domains, and put your project's address into `frame-src` in `netlify.toml`.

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
| `npm run plates`       | Renders the pictures of the study cards (see [Pictures](#pictures))           |

## Tests and checks

The unit tests in `tests/` cover the view link format, the viewer store (selection, visibility, undo and redo), search, layers, colours and labels, lessons, quizzes and flashcards, the library, accounts and their sync between several devices, diagrams with their PDF, the study sheet, animations, diseases, offline use, the page shells, and the pipeline scripts that build and validate the data.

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

It checks every entry of `structures.json` (ids, systems, parents, model files), that each part name exists in its model, that every content file gives each section a source with link, licence, revision and import date, and the size budgets: at most 20 MB per file, 5 MB for the first view (JSON counted zipped, as GitHub Pages sends it) and 1 GB for the whole data site.

## Project structure

```
AnatomyOverview/
├── src/
│   ├── main.jsx           entry point: picks the page from the address
│   ├── App.jsx            the atlas page: layout and keyboard shortcuts
│   ├── pages/             Home, Study, Library, About, Credits, Privacy, Terms, not found
│   ├── components/        header, layers panel, parts tree, search, toolbar, details, dialogs
│   ├── activities/        what opens inside the atlas: tour/, quiz/, cards/, motion/, diagram/
│   ├── study/             journeys, study cards, quiz topics and questions, progress
│   ├── library/           saved parts, notes, views, study sets and flashcards
│   ├── account/           Google sign-in, the library in an account, sync between devices
│   ├── motion/            how the parts move in the animations
│   ├── diagram/           picture, labels, page layout, PNG and PDF, study sheet
│   ├── lib/               pages, settings, offline use, view link sync
│   └── viewer/            3D scene, cameras, layers, colours, tissues/, store, search, view link
├── public/                icons, web app manifest, offline worker, picture for shared links
├── pipeline/
│   ├── blender/           scripts of the first export, list of left-out objects
│   ├── models/            both bodies: man.js, woman/, fit/, skin/, validation, model check page
│   ├── content/           Wikidata mapping and synonyms, text import from Wikipedia
│   └── plates/            pictures of the study cards and of this README
├── tests/                 Vitest unit tests
├── screenshots/           images used in this README
├── netlify.toml           build settings, security headers and caching
├── firestore.rules        who may read and change what in the accounts
├── .env.example           environment variables, all of them optional
├── CREDITS.md             every library, font, model and data source
└── LICENSE                MIT
```

## Model pipeline

The 3D models are built by Node scripts from the open source files listed in the data repository's [CREDITS.md](https://github.com/durgadas-karmakar07/AnatomyOverview-data/blob/main/CREDITS.md). Source files stay outside this repository; the commands below assume they sit in `../raw/`, each download in a folder of its own with a manifest (address, version, checksum, licence).

| Folder in `../raw/`                          | What it holds                                                                                  |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `z-anatomy/`, `export/`                      | the Z-Anatomy file with its list of TA2 names, and the systems exported from it                |
| `hra-male/`, `hra-female/`, `hubmap-female/` | the 3D reference organs of the Human Reference Atlas, one folder per organ                     |
| `makehuman/`                                 | the base mesh, joints and zone pictures of MakeHuman and MPFB, the template of both skins      |
| `build/`                                     | what the scripts keep between their steps; it can be deleted and is made again when it is gone |
| `content-cache/`                             | the answers of Wikimedia for the content pipeline                                              |

```powershell
# the man: repair and refine his exported systems, add the scanned organs he lacks, work out
# muscle fibres and shading, and write the desktop and phone files of one system
# (skeletal, joints, insertions, muscular, cardiovascular, lymphoid, nervous, visceral)
node pipeline/models/man.js --raw ../raw --data ../AnatomyOverview-data --system muscular

# add the structures that are not in his first export to structures.json
node pipeline/models/extras.js --data ../AnatomyOverview-data --ta2 ../raw/z-anatomy/ta2/TA2.csv

# the woman: fit the parts her scans do not have from the man to her body, then write the files
# of one system (skeletal first, then joints and the others) and her structures.json
node pipeline/models/fit/build.js --raw ../raw --data ../AnatomyOverview-data --system skeletal
node pipeline/models/woman/build.js --raw ../raw --data ../AnatomyOverview-data --system skeletal
node pipeline/models/woman/build.js --raw ../raw --data ../AnatomyOverview-data --index
node pipeline/models/woman/names.js --data ../AnatomyOverview-data --cache ../raw/content-cache

# skin, nails and hair of both bodies, wrapped around each body from one template; the first
# line is needed once and needs Python with Pillow
python -I pipeline/models/skin/masks.py ../raw/makehuman/mpfb2/src/mpfb/data/textures ../raw/build/skin/masks
node pipeline/models/skin/build.js --raw ../raw --data ../AnatomyOverview-data --level 2

# check both indexes, part names and file sizes in the data repository
node pipeline/models/validate.js --data ../AnatomyOverview-data

# open the models in ../raw/export in a test page (add -- --host to open it from a phone)
npm run model-check
```

- **Tissues.** Every vertex carries how much light reaches it (`occlusion.js`) and a small pattern: the way along a muscle fibre, the ridge field of a fingertip, the way around an iris. The recipes in `src/viewer/tissues/` turn that into colour, relief and shine.
- **Fitting.** `fit/` looks for the same places on the bones and organs both bodies have, places the missing bones joint by joint, and carries muscles, vessels and nerves along with the bones and the skin.
- **Skin.** Both skins are one mesh with the same points: point number 100 lies on the same place of both bodies. The named skin regions of the man are carried to the woman this way.
- **The first export.** The systems of the man were exported from the Z-Anatomy file with the Blender scripts in `pipeline/blender/` (`export-all.js`, `structures.js` and `latin.js` turned them into the first models and index). That step is not needed again. Objects listed in `pipeline/blender/leave_out.json` were never exported: they may come from sources whose licence is not compatible with CC BY-SA 4.0 (see the data repository's CREDITS.md).

## Content pipeline

The text and facts for the detail panel are imported by scripts, never written by hand. Run them in this order from this folder; the data repository sits next to it and answers from Wikimedia are cached in `../raw/content-cache`, so a second run sends no requests (add `--refresh` to ask again).

```powershell
# 1. map every structure to a Wikidata item (by TA2 number, else by name) and add its
#    Wikidata id, FMA id and English synonyms to structures.json
node pipeline/content/wikidata.js --data ../AnatomyOverview-data --cache ../raw/content-cache --review ../raw/reports/wikidata-review.json --contact https://github.com/durgadas-karmakar07/AnatomyOverview

# 2. import the English and Simple English Wikipedia articles and the Wikidata facts of the
#    matched structures into content/, and set hasContent in structures.json
node pipeline/content/import.js --data ../AnatomyOverview-data --cache ../raw/content-cache --limit 3000 --review ../raw/reports/content-review.json --contact https://github.com/durgadas-karmakar07/AnatomyOverview

# 3. the same for the parts that only the woman has
node pipeline/content/import.js --data ../AnatomyOverview-data --cache ../raw/content-cache --body woman --limit 3000 --contact https://github.com/durgadas-karmakar07/AnatomyOverview

# 4. give the parts without an article of their own the one about what they are
node pipeline/content/kinds.js --data ../AnatomyOverview-data --cache ../raw/content-cache --contact https://github.com/durgadas-karmakar07/AnatomyOverview

# 5. import the disease, cancer and microbe pages into diseases/
node pipeline/content/diseases.js --data ../AnatomyOverview-data --cache ../raw/content-cache --review ../raw/reports/diseases-review.json --contact https://github.com/durgadas-karmakar07/AnatomyOverview

# 6. check structures.json, every content file and every disease page
node pipeline/models/validate.js --data ../AnatomyOverview-data
```

- **Mapping.** A structure is matched by its TA2 number (Wikidata property P7173). One without a match is matched by its English name against the labels, then the aliases, of anatomy items. Only a single match counts; when a number or name fits several items, the human item ("human eye") or the item with the same name is taken, and anything else goes to the review list. Muscle attachment areas are not matched.
- **Which article.** An item's own English article; an article it only redirects to a wider subject (Nasopharynx to Pharynx) is not used. Wikidata often has a separate item for the human structure ("human heart") whose own article only redirects to the general one ("Heart"), or has none; then the article named like the general item is used, and the content file says so.
- **Which structures.** The ones whose English Wikipedia article had the most page views in the last 60 days. `--limit` sets how many; 3000 takes every structure with an article of its own.
- **Kinds.** Many parts are one of a kind without an article of their own: the bones of the fingers, the regions of the skin, the places where a muscle is attached. `kinds.js` holds a table, checked by hand, from English Wikipedia articles to the names of such parts, and writes the id of the article into `about`. The panel then names the article ("This is about Phalanx bone").
- **Diseases.** `diseases.js` holds only the list of articles and their groups. The text comes from the same two Wikipedias. The body parts marked in 3D come from Wikidata (anatomical location, afflicts) or, where it names none in the model, are the organs named in the introduction of the article; the page says which.
- **Text.** The English article fills the MBBS level and its Simple English counterpart (from the English article's language links), where there is one, the Basic level. Each article is split into the panel's sections by its headings (overview, structure, blood supply, nerve supply, lymphatic drainage, development, variation, function, clinical significance); sections such as history or other animals are left out. The words are kept as published: only spacing, HTML entities and empty brackets left by removed pronunciations are tidied. Every section stores its article title, revision link, history (authors) link, licence and import date.
- **Facts.** Location, muscle origin, insertion and action, arterial supply, venous and lymphatic drainage, nerve supply, branch of and connects with, from Wikidata (CC0), with the structure ids they match so the panel can select them.
- **Review lists.** `wikidata-review.json` lists names without a match, names that fit several items, matches made by an alias and kinds that differ from Wikidata. `content-review.json` lists, for each imported structure, the sections found in each level and the main sections missing.
- **Wikimedia limits.** Requests go one at a time. Without a contact address in the User-Agent, Wikimedia allows 10 requests a minute and the scripts pace themselves to that; with `--contact` (a URL or an email) the limit is 200 a minute.

## Pictures

The pictures of the study cards and the screenshots of this README are taken from the running app by a script. It needs Microsoft Edge or Google Chrome on the computer and the development server in a second window (`npm run dev`).

```powershell
# the cards of the Study page, 420 × 560 pixels each, into plates/ of the data repository
# (add --body man or woman, and --only liver,heart for single cards)
npm run plates -- --app http://localhost:5173

# the screenshots of this README (add --only home-desktop,phone-quiz for single ones)
node pipeline/plates/screens.js --app http://localhost:5173
```

## Deployment

| Repository                                                                          | Contents                                   | Hosted on                  | Licence      |
| ----------------------------------------------------------------------------------- | ------------------------------------------ | -------------------------- | ------------ |
| AnatomyOverview (this one)                                                          | The app: interface, 3D viewer and pipeline | Netlify                    | MIT          |
| [AnatomyOverview-data](https://github.com/durgadas-karmakar07/AnatomyOverview-data) | 3D models, index, texts and card pictures  | GitHub Pages (from `main`) | CC BY-SA 4.0 |

- Day-to-day work goes to `main`, which Netlify never builds.
- A release is made by pushing `main` to the `release` branch (`git push origin main:release`). Netlify then runs `npm run build` with Node 22 and publishes `dist/`. The `ignore` command in `netlify.toml` skips every other branch.
- `netlify.toml` also sets the security headers and caches the hashed files in `assets/` for a year, so returning visitors download almost nothing.
- When both repositories have changed, push the data first: the app expects the newest data.
- Models and data are never deployed with the app. They are published by pushing the data repository, which GitHub Pages serves with open cross-origin access.

## Content rules

- Every block of anatomy text is imported by a script from a named open source, together with its source link, licence, revision and import date. No anatomy text is written by hand for the app.
- A section without a sourced text is not shown.
- Images are rendered from the app's own 3D view or come from openly licensed sources with credit.
- The part names come from the Z-Anatomy models and the Latin names from Terminologia Anatomica (TA2), both imported by the pipeline with their source and revision.
- Text comes from English Wikipedia (MBBS level) and Simple English Wikipedia (Basic level), both CC BY-SA 4.0; facts and synonyms come from Wikidata (CC0). See [Content pipeline](#content-pipeline).

## Roadmap

Ready: both bodies, sourced texts, diseases in 3D, guided journeys, animations, quizzes, flashcards, the library in the browser, the optional sign-in with Google, diagrams with PNG and PDF, study sheets and offline use.

Planned:

- **More sources:** more text and pictures from openly licensed sources, and parts the models still lack, such as the middle and inner ear.

## Feedback

Found a wrong name, a misplaced part or a bug? Please [open an issue](https://github.com/durgadas-karmakar07/AnatomyOverview/issues) and, for anatomy corrections, cite a source.

## Credits and licences

- **Code:** this repository is released under the [MIT License](LICENSE).
- **Models and data:** the [AnatomyOverview-data](https://github.com/durgadas-karmakar07/AnatomyOverview-data) repository is released under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The man is adapted from [Z-Anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy) (CC BY-SA 4.0), which is based on [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html) by the Database Center for Life Science (CC BY-SA 2.1 Japan). The woman and some of his organs come from the [Human Reference Atlas](https://humanatlas.io/3d-reference-library) of the HuBMAP Consortium (CC BY 4.0). Both skins start from the [MakeHuman](https://github.com/makehumancommunity/makehuman) base mesh (CC0). Latin names come from TA2 as compiled by Z-Anatomy. Text comes from English and Simple English Wikipedia (CC BY-SA 4.0), with a link to the article revision and its authors in every content file; synonyms and facts come from Wikidata (CC0). Its [CREDITS.md](https://github.com/durgadas-karmakar07/AnatomyOverview-data/blob/main/CREDITS.md) lists every source and the areas left out for licence reasons.
- **Screenshots:** the images in `screenshots/` and `public/preview.jpg` show these models and are shared under CC BY-SA 4.0. So are the diagrams and study sheets the app makes.
- **Libraries, fonts and tools:** listed with their licences in [CREDITS.md](CREDITS.md).

## Medical disclaimer

AnatomyOverview is for education only. It is not medical advice and must not be used for diagnosis or treatment. The models are simplified and may contain errors or leave out structures. Always consult a qualified health professional about any medical question.
