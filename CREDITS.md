# Credits

AnatomyOverview is built on the work of many people. Every library, font, model and text source used by the app is listed here.

## Libraries

| Library                                                                                    | Use                               | Licence   |
| ------------------------------------------------------------------------------------------ | --------------------------------- | --------- |
| [React](https://react.dev) and React DOM                                                   | User interface                    | MIT       |
| [Vite](https://vite.dev) and @vitejs/plugin-react                                          | Development server and build      | MIT       |
| [Tailwind CSS](https://tailwindcss.com) and @tailwindcss/vite                              | Styling                           | MIT       |
| [three.js](https://threejs.org)                                                            | 3D rendering                      | MIT       |
| [meshoptimizer](https://github.com/zeux/meshoptimizer) decoder, bundled with three.js      | Decoding compressed models        | MIT       |
| [React Three Fiber](https://github.com/pmndrs/react-three-fiber) (@react-three/fiber)      | three.js in React                 | MIT       |
| [drei](https://github.com/pmndrs/drei) (@react-three/drei)                                 | View cube and camera helpers      | MIT       |
| [camera-controls](https://github.com/yomotsu/camera-controls), used through drei           | Orbit and capsule cameras, fly-to | MIT       |
| [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh)                              | Fast picking of parts             | MIT       |
| [postprocessing](https://github.com/pmndrs/postprocessing) and @react-three/postprocessing | Hover and selection outlines      | Zlib; MIT |
| [Zustand](https://github.com/pmndrs/zustand)                                               | App state                         | MIT       |
| [Tabler Icons](https://tabler.io/icons) (@tabler/icons-react)                              | Icons                             | MIT       |
| [MiniSearch](https://github.com/lucaong/minisearch)                                        | Typo-tolerant search              | MIT       |

Signing in uses the [Firebase JavaScript SDK](https://github.com/firebase/firebase-js-sdk) (Apache-2.0), which brings along [idb](https://github.com/jakearchibald/idb) (ISC). The coloured "G" on the sign-in button is a trademark of Google LLC, used as its [branding guidelines](https://developers.google.com/identity/branding-guidelines) ask.

## Development tools

| Tool                                                                                                      | Use                                | Licence          |
| --------------------------------------------------------------------------------------------------------- | ---------------------------------- | ---------------- |
| [ESLint](https://eslint.org), @eslint/js, globals, eslint-plugin-react-hooks, eslint-plugin-react-refresh | Linting                            | MIT              |
| [Prettier](https://prettier.io)                                                                           | Formatting                         | MIT              |
| [Vitest](https://vitest.dev)                                                                              | Unit tests                         | MIT              |
| [glTF Transform](https://gltf-transform.dev) (@gltf-transform/cli, core, extensions and functions)        | Reading and writing models         | MIT              |
| [meshoptimizer](https://github.com/zeux/meshoptimizer)                                                    | Simplifying and compressing models | MIT              |
| [Blender](https://www.blender.org) (not bundled; ran the scripts of the first export)                     | First export of the man's models   | GPL-3.0-or-later |

## Fonts

Self-hosted through [Fontsource](https://fontsource.org).

| Font                                                       | Authors                                          | Licence                   |
| ---------------------------------------------------------- | ------------------------------------------------ | ------------------------- |
| [Inter](https://github.com/rsms/inter)                     | The Inter Project Authors                        | SIL Open Font License 1.1 |
| [Newsreader](https://github.com/productiontype/Newsreader) | The Newsreader Project Authors (Production Type) | SIL Open Font License 1.1 |

## 3D models and content

Models and text are served from [AnatomyOverview-data](https://github.com/durgadas-karmakar07/AnatomyOverview-data). Their sources and licences are listed in that repository's CREDITS.md.

## Screenshots and pictures

The images in `screenshots/`, the picture for shared links (`public/preview.jpg`), the pictures of the study cards and the diagrams the app makes are rendered from its own 3D view. They show the models of [Z-Anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy) (CC BY-SA 4.0), based on [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html) (CC BY-SA 2.1 Japan), and of the [Human Reference Atlas](https://humanatlas.io/3d-reference-library) (CC BY 4.0), and are shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
