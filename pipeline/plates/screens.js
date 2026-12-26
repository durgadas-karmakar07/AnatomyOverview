// Renders the pictures of the README (screenshots/) and the preview picture of shared links
// (public/preview.jpg) from the running app.
//
// Start the app first (npm run dev), then:
//   node pipeline/plates/screens.js [--app http://localhost:5173] [--only preview,desktop-organs]
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { openBrowser, sleep } from './browser.js'
import { MODULES } from './render.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const DESKTOP = { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }
const PHONE = { width: 375, height: 812, deviceScaleFactor: 2, mobile: true }
const QUALITY = 82

const ORGANS = 'brain,sense,respiratory,heart,digestive,urinary,reproductive,endocrine'
const ARM_GROUPS = ['skeletal-system', 'bones-of-upper-limb', 'bones-of-free-part-of-upper-limb']

/** Presses the first button or tab with this text or label. */
const press = (label) => `
  const wanted = ${JSON.stringify(label)}
  const found = [...document.querySelectorAll('button,[role=tab]')].find(
    (each) =>
      each.getClientRects().length &&
      (each.textContent.trim() === wanted || each.getAttribute('aria-label') === wanted),
  )
  if (!found) throw new Error('No button ' + wanted)
  found.click()
`
const search = (text) => async (page) => {
  await page.run(`
    const box = [...document.querySelectorAll('input[role=combobox]')]
      .find((each) => each.getClientRects().length)
    box.focus()
    box.click()
  `)
  await sleep(500)
  await page.send('Input.insertText', { text })
  await sleep(900)
}

/** Every picture: its page, and what is done there first. */
const SCREENS = [
  { name: 'home-desktop', path: '/' },
  { name: 'desktop-skeleton', path: '/explore#v=2&cam=0,0.86,0.02,0.35,1.5,3.3' },
  {
    name: 'desktop-organs',
    path: `/explore#v=2&on=${ORGANS}&sel=liver&cam=0,1.17,0.02,0.2,1.5,1.35`,
  },
  {
    name: 'desktop-half',
    path: '/explore#v=2&on=skin,sense,muscles,tendons,skeleton,joints,arteries,veins,heart,respiratory,digestive,urinary,brain&cut=half&peel=5&cam=0,1.3,0.02,0.45,1.5,1.5',
  },
  {
    name: 'desktop-ghost',
    path: '/explore#v=2&on=skin,sense,muscles,skeleton,arteries,veins,heart&ghost=heart&sel=heart&cam=0,1.28,0.02,0.35,1.5,1.3',
  },
  { name: 'desktop-search', path: '/explore#v=2', act: search('os femoris') },
  {
    name: 'desktop-parts',
    path: '/explore#v=2&ghost=bones-of-upper-limb&cam=0,1.12,0.02,0.4,1.5,2',
    async act(page) {
      await page.run(press('Parts'))
      for (const id of ARM_GROUPS) {
        await sleep(250)
        await page.run(`
          const row = document.querySelector('[data-id="${id}"]')
          if (row?.getAttribute('aria-expanded') === 'false') {
            row.focus()
            row.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
          }
        `)
      }
    },
  },
  { name: 'desktop-disease', path: '/explore#v=2&dis=Q12152.2' },
  { name: 'desktop-study', path: '/study' },
  { name: 'desktop-lesson', path: '/explore#v=2&do=tour.blood.2' },
  { name: 'desktop-animation', path: '/explore#v=2&do=motion.heart' },
  { name: 'desktop-diagram', path: `/explore#v=2&on=heart&do=diagram`, rest: 2500 },
  { name: 'phone-skeleton', path: '/explore#v=2', size: PHONE },
  {
    name: 'phone-selected',
    path: `/explore#v=2&on=${ORGANS}&sel=liver&cam=0,1.12,0.02,0.1,1.5,2`,
    size: PHONE,
  },
  {
    name: 'phone-search',
    path: '/explore#v=2',
    size: PHONE,
    async act(page) {
      await page.run(press('Search'))
      await sleep(600)
      await page.send('Input.insertText', { text: 'femer' })
      await sleep(900)
    },
  },
  {
    name: 'phone-quiz',
    path: '/explore#v=2&do=quiz.bones',
    size: PHONE,
    async act(page) {
      await page.run(press('Name it'))
      await sleep(300)
      await page.run(press('Start the quiz'))
      await sleep(3500)
    },
  },
]

/** True when everything the page shows has arrived. */
const READY = `
  if (!location.pathname.startsWith('/explore')) {
    const near = [...document.images].filter(
      (image) => image.getBoundingClientRect().top < innerHeight,
    )
    return Boolean(document.querySelector('footer')) && near.every((image) => image.complete)
  }
  if (!addressOf('/src/viewer/store.js')) return false
  const { useViewer } = await moduleOf('/src/viewer/store.js')
  const { LAYER_BY_ID } = await moduleOf('/src/viewer/layers.js')
  const { index, layers, models, cameraView } = useViewer.getState()
  return Boolean(index && cameraView) && Object.values(layers)
    .filter((layer) => layer.visible && index.layerParts.get(layer.id))
    .every((layer) => models[LAYER_BY_ID.get(layer.id).system])
`

async function open(page, path, size) {
  await page.send('Emulation.setDeviceMetricsOverride', size)
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: size.mobile })
  // Only another hash would not load the page again.
  await page.send('Page.navigate', { url: 'about:blank' })
  await page.send('Page.navigate', { url: page.app + path })
  await sleep(1200)
  for (let i = 0; i < 150 && !(await page.run(READY).catch(() => false)); i += 1) await sleep(200)
  await sleep(1600)
}

const PREVIEW = { width: 1200, height: 630 }
/** The bodies on the preview picture, from left to right, and where the middle of each is. */
const FIGURES = [
  { on: 'muscles,tendons,sense', at: 588 },
  { on: 'arteries,veins,brain,sense,respiratory,heart,digestive,urinary', at: 754 },
  { on: 'nerves,brain,sense', at: 912 },
  { on: 'skeleton,joints', at: 1068 },
]
const FIGURE_HEIGHT = 556

/** The body as it stands in the view, on a clear background. */
const CUT_OUT = `
  const { survey, pictureFor } = await moduleOf('/src/diagram/capture.js')
  const { crop } = survey()
  return pictureFor(crop, ${FIGURE_HEIGHT * 2}, { paper: null }).toDataURL('image/webp', 0.95)
`

/** Puts the bodies, the title and the address on one picture. */
const compose = (figures) => `
  await Promise.all(
    ["500 60px 'Newsreader Variable'", "400 22px 'Inter Variable'", "600 22px 'Inter Variable'"]
      .map((font) => document.fonts.load(font)),
  )
  const picture = async (address) => {
    const image = new Image()
    image.src = address
    await image.decode()
    return image
  }
  const { width, height } = ${JSON.stringify(PREVIEW)}
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const page = canvas.getContext('2d')
  page.fillStyle = '#090c11'
  page.fillRect(0, 0, width, height)
  const glow = page.createRadialGradient(850, 290, 40, 850, 290, 620)
  glow.addColorStop(0, '#1d3147')
  glow.addColorStop(1, 'rgba(9, 12, 17, 0)')
  page.fillStyle = glow
  page.fillRect(0, 0, width, height)
  page.imageSmoothingQuality = 'high'
  for (const { address, at } of ${JSON.stringify(figures)}) {
    const body = await picture(address)
    const wide = (body.width / body.height) * ${FIGURE_HEIGHT}
    page.drawImage(body, at - wide / 2, (height - ${FIGURE_HEIGHT}) / 2, wide, ${FIGURE_HEIGHT})
  }
  const write = (text, x, y, font, colour) => {
    page.font = font
    page.fillStyle = colour
    page.fillText(text, x, y)
  }
  page.drawImage(await picture('/favicon.svg'), 60, 58, 46, 46)
  write('AnatomyOverview', 122, 90, "500 29px 'Newsreader Variable'", '#eef2f6')
  const title = "500 60px 'Newsreader Variable'"
  write('The human', 58, 252, title, '#eef2f6')
  write('body, layer', 58, 318, title, '#eef2f6')
  write('by layer', 58, 384, title, '#eef2f6')
  const text = "400 22px 'Inter Variable'"
  write('A free 3D atlas with about', 60, 440, text, '#a9b5c2')
  write('4,000 parts, lessons, quizzes', 60, 472, text, '#a9b5c2')
  write('and sourced texts', 60, 504, text, '#a9b5c2')
  write('anatomyoverview.netlify.app', 60, 572, "600 20px 'Inter Variable'", '#5ee6d6')
  return canvas.toDataURL('image/jpeg', 0.86)
`

async function preview(page) {
  const figures = []
  for (const { on, at } of FIGURES) {
    await open(page, `/explore#v=2&on=${on}`, { ...DESKTOP, width: 1600, height: 1100 })
    figures.push({ at, address: await page.run(CUT_OUT) })
  }
  return Buffer.from((await page.run(compose(figures))).split(',')[1], 'base64')
}

async function screen(page, { path, size = DESKTOP, act, rest = 0 }) {
  await open(page, path, size)
  if (act) await act(page)
  await sleep(rest)
  const { data } = await page.send('Page.captureScreenshot', { format: 'webp', quality: QUALITY })
  return Buffer.from(data, 'base64')
}

const { values } = parseArgs({
  options: {
    app: { type: 'string', default: 'http://localhost:5173' },
    only: { type: 'string' },
  },
})
const wanted = values.only ? new Set(values.only.split(',')) : null
const page = { ...(await openBrowser()), app: values.app }
try {
  await page.send('Page.enable')
  await page.send('Page.addScriptToEvaluateOnNewDocument', {
    // The tips of the first visit would cover the pictures.
    source: `${MODULES}\ntry { localStorage.setItem('ao.welcome', 'true') } catch {}`,
  })
  const jobs = [
    { name: 'preview', file: join(ROOT, 'public', 'preview.jpg'), make: () => preview(page) },
    ...SCREENS.map((each) => ({
      name: each.name,
      file: join(ROOT, 'screenshots', `${each.name}.webp`),
      make: () => screen(page, each),
    })),
  ]
  for (const { name, file, make } of jobs) {
    if (wanted && !wanted.has(name)) continue
    const picture = await make()
    writeFileSync(file, picture)
    console.log(`${name}: ${(picture.length / 1000).toFixed(1)} KB`)
  }
} finally {
  await page.close()
}
