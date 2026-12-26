// Saves a diagram as a PNG picture or as an A4 PDF.
import { pictureFor } from './capture.js'
import { PAGES, layoutPage } from './layout.js'
import { writePdf } from './pdf.js'

const LIGHT = {
  paper: '#fbfaf6',
  ink: '#1d232b',
  soft: '#5d6670',
  line: '#7b848e',
  accent: '#c4453f',
}
export const PAPERS = {
  light: LIGHT,
  dark: { paper: '#0e131a', ink: '#eef2f6', soft: '#93a1b0', line: '#75828f', accent: '#5ee6d6' },
  /** Without a background, for slides and other pages. */
  clear: { ...LIGHT, paper: null },
}
/** How strong the drawn lines are on light paper. */
const INK = 0.55

/** The picture of the view on one of the papers. */
export const pictureOn = (crop, height, paper, { paper: colour } = PAPERS[paper]) =>
  pictureFor(crop, height, { paper: colour, ink: paper === 'dark' ? 0 : INK })

const FAMILIES = {
  screen: {
    sans: "'Inter Variable', sans-serif",
    serif: "'Newsreader Variable', serif",
    italic: "italic 'Newsreader Variable', serif",
  },
  // The fonts of the PDF have the same widths as these.
  pdf: { sans: 'Helvetica, Arial, sans-serif', serif: 'Times, "Times New Roman", serif' },
}

const fontOf = (families, size, look) =>
  look === 'italic'
    ? `italic ${size}px ${families.serif}`
    : `${size}px ${look === 'serif' ? families.serif : families.sans}`

let ruler = null
/** Measures texts in the fonts of the screen or of the PDF. */
export const measureWith = (kind) => (text, size, look) => {
  ruler ??= document.createElement('canvas').getContext('2d')
  ruler.font = fontOf(FAMILIES[kind], size, look)
  return ruler.measureText(text).width
}

const rgb = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
export const blobOf = (canvas, type, quality) =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The picture is too large'))),
      type,
      quality,
    )
  })

function save(blob, name) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

const fileName = (title, ending) =>
  `${
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'diagram'
  }.${ending}`

export async function savePng(content, crop, paper, scale) {
  const colours = PAPERS[paper]
  const layout = layoutPage(PAGES.picture, content, measureWith('screen'))
  const { page, picture, shapes } = layout
  const canvas = document.createElement('canvas')
  canvas.width = page.width * scale
  canvas.height = page.height * scale
  const context = canvas.getContext('2d')
  context.scale(scale, scale)
  if (colours.paper) {
    context.fillStyle = colours.paper
    context.fillRect(0, 0, page.width, page.height)
  }
  const drawn = pictureOn(crop, picture.height * scale, paper)
  context.drawImage(drawn, picture.x, picture.y, picture.width, picture.height)
  context.lineWidth = 1.2
  context.lineJoin = 'round'
  for (const shape of shapes) {
    if (shape.kind === 'line') {
      const [x1, y1, x2, y2, x3, y3] = shape.points
      context.strokeStyle = colours.line
      context.beginPath()
      context.moveTo(x1, y1)
      context.lineTo(x2, y2)
      context.lineTo(x3, y3)
      context.stroke()
    } else if (shape.kind === 'dot') {
      context.fillStyle = colours.accent
      context.beginPath()
      context.arc(shape.x, shape.y, shape.r, 0, 2 * Math.PI)
      context.fill()
    } else {
      context.font = fontOf(FAMILIES.screen, shape.size, shape.look)
      context.textAlign = shape.align === 'middle' ? 'center' : shape.align
      context.fillStyle = shape.soft ? colours.soft : colours.ink
      context.fillText(shape.text, shape.x, shape.y)
    }
  }
  save(await blobOf(canvas, 'image/png'), fileName(content.title, 'png'))
}

/** The answers to a page of numbers, as a page of their own. */
function keyPage(content, measure) {
  const { width, height, margin, title, label } = PAGES.a4
  const shapes = [
    {
      kind: 'text',
      x: margin,
      y: margin + title,
      text: 'Key',
      size: title,
      look: 'serif',
      align: 'start',
    },
  ]
  content.items.forEach((item, i) => {
    const y = margin + title + 24 + i * 17
    const push = (x, text, look, soft) =>
      shapes.push({ kind: 'text', x, y, text, size: label + 1.4, look, align: 'start', soft })
    push(margin, `${i + 1}`, 'sans', true)
    push(margin + 24, item.name, 'sans', false)
    const wide = measure(item.name, label + 1.4, 'sans')
    if (item.latin) push(margin + 24 + wide + 10, item.latin, 'italic', true)
  })
  return { page: { width, height }, picture: null, shapes }
}

export async function savePdf(content, crop, paper) {
  // White paper for printing. A JPEG keeps white as it is, so no edge shows around the picture.
  const colours = paper === 'dark' ? PAPERS.dark : { ...LIGHT, paper: '#ffffff' }
  const measure = measureWith('pdf')
  const layout = layoutPage(PAGES.a4, content, measure)
  // 300 dots per inch: a point is a 72nd of an inch.
  const drawn = pictureOn(crop, (layout.picture.height * 300) / 72, paper, colours)
  const jpeg = await blobOf(drawn, 'image/jpeg', 0.92)
  const pages = content.mode === 'numbers' ? [layout, keyPage(content, measure)] : [layout]
  const file = writePdf(
    pages,
    {
      bytes: new Uint8Array(await jpeg.arrayBuffer()),
      width: drawn.width,
      height: drawn.height,
    },
    {
      colours: Object.fromEntries(Object.entries(colours).map(([key, hex]) => [key, rgb(hex)])),
      measure,
      title: content.title,
    },
  )
  save(new Blob([file], { type: 'application/pdf' }), fileName(content.title, 'pdf'))
}
