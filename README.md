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
