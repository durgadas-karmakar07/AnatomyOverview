// Lays out a diagram page: title, picture, labels in two columns, and the credits at the foot.
// The result is a list of lines, dots and texts in page units, which the screen (SVG), the PNG
// (canvas) and the PDF all draw in the same way.
import { placeLabels } from '../viewer/labelLayout.js'

/** Breaks a text into lines that fit a width; `measure(text)` gives its width. */
export function wrap(text, width, measure, most = 3) {
  const lines = []
  for (const word of text.split(' ')) {
    const line = lines.length ? `${lines.at(-1)} ${word}` : word
    if (lines.length && measure(line) <= width) lines[lines.length - 1] = line
    else lines.push(word)
  }
  if (lines.length <= most) return lines
  return [
    ...lines.slice(0, most - 1),
    `${lines
      .slice(most - 1)
      .join(' ')
      .slice(0, 24)}…`,
  ]
}

export const PAGES = {
  /** A4 in points. */
  a4: { width: 595, height: 842, margin: 34, label: 8.6, column: 118, title: 21, note: 6.4 },
  /** A picture for slides and notes, in pixels at 1×. */
  picture: { width: 1200, height: 1500, margin: 52, label: 17, column: 236, title: 40, note: 12.5 },
}

/** The picture on a study sheet, as high as its form needs; the page around it has the title. */
export function sheetPage(aspect) {
  const [width, label, column] = [680, 10.5, 128]
  const wide = width - 2 * (column + label * 2)
  const height = Math.min(620, Math.max(320, wide / aspect + label * 4))
  return { width, height, margin: 0, label, column, title: 0, note: 0 }
}

/** The page on the screen: as large as its place. */
export function screenPage(width, height) {
  const phone = width < 600
  return {
    width,
    height,
    margin: phone ? 10 : 22,
    label: phone ? 10.5 : 12.5,
    column: phone ? Math.min(96, width * 0.25) : Math.min(180, width * 0.24),
    title: phone ? 18 : 24,
    note: 0,
    /** Room for the bar at the foot. */
    foot: phone ? 116 : 78,
  }
}

/**
 * @param {object} page one of PAGES or `screenPage`
 * @param {{ title: string, subtitle: string, notes: string[], aspect: number, items: object[],
 *   mode: 'names' | 'numbers' | 'none', latin: boolean }} content
 * @param {(text: string, size: number, look: 'sans' | 'serif' | 'italic') => number} measure
 * @returns {{ picture: { x, y, width, height }, shapes: object[] }}
 */
export function layoutPage(page, content, measure) {
  const { width, height, margin } = page
  const { title, subtitle, notes, aspect, items, mode, latin } = content
  const shapes = []
  const text = (x, y, value, size, options) =>
    shapes.push({ kind: 'text', x, y, text: value, size, look: 'sans', align: 'start', ...options })

  // Title and subtitle at the top, credits at the foot.
  let top = margin + page.title
  const titleLines = page.title
    ? wrap(title, width - 2 * margin, (t) => measure(t, page.title, 'serif'), 2)
    : []
  titleLines.forEach((line, i) => {
    text(margin, top + i * page.title * 1.15, line, page.title, { look: 'serif' })
  })
  top += Math.max(0, titleLines.length - 1) * page.title * 1.15
  if (subtitle && page.title) {
    top += page.label * 1.75
    text(margin, top, subtitle, page.label, { soft: true })
  }
  top += page.label * 1.6

  const noteLines = page.note
    ? notes.flatMap((note) =>
        wrap(note, width - 2 * margin, (t) => measure(t, page.note, 'sans'), 4),
      )
    : []
  let bottom = height - margin - (page.foot ?? 0) - noteLines.length * page.note * 1.45
  noteLines.forEach((line, i) => {
    text(margin, bottom + (i + 1) * page.note * 1.45, line, page.note, { soft: true })
  })
  if (noteLines.length) bottom -= page.note * 1.2

  // The picture between the two columns of labels, or on the whole page without them.
  const labelled = mode !== 'none'
  const beside = labelled ? page.column + page.label * 2 : 0
  const room = { width: width - 2 * (margin + beside), height: bottom - top }
  const scale = Math.min(room.width / aspect, room.height)
  const picture = {
    x: (width - scale * aspect) / 2,
    y: top + (room.height - scale) / 2,
    width: scale * aspect,
    height: scale,
  }

  const line = page.label * 1.28
  const labels = (labelled ? items : []).map((item, i) => {
    const value = mode === 'numbers' ? String(i + 1) : (latin && item.latin) || item.name
    const look = mode === 'names' && latin && item.latin ? 'italic' : 'sans'
    const lines = wrap(value, page.column, (t) => measure(t, page.label, look))
    return {
      id: item.id,
      look,
      lines,
      x: picture.x + item.u * picture.width,
      y: picture.y + item.v * picture.height,
      width: Math.max(...lines.map((t) => measure(t, page.label, look))),
      height: lines.length * line,
    }
  })
  const places = placeLabels(
    labels,
    { left: margin, right: width - margin, top, bottom },
    { gap: page.label * 0.55 },
  )
  for (const label of labels) {
    const { side, y } = places.get(label.id)
    const left = side === 'left'
    // Beside the picture, never over it.
    const x = left
      ? picture.x - page.label * 1.4 - label.width
      : picture.x + picture.width + page.label * 1.4
    const edge = left ? x + label.width + page.label * 0.45 : x - page.label * 0.45
    const bend = left ? edge + page.label * 0.9 : edge - page.label * 0.9
    shapes.push({ kind: 'line', points: [edge, y, bend, y, label.x, label.y] })
    shapes.push({ kind: 'dot', x: label.x, y: label.y, r: page.label * 0.17 })
    label.lines.forEach((value, i) => {
      const middle = y - label.height / 2 + (i + 0.5) * line
      text(left ? x + label.width : x, middle + page.label * 0.35, value, page.label, {
        look: label.look,
        align: left ? 'end' : 'start',
        id: label.id,
        strong: mode === 'numbers',
      })
    })
  }
  return { page, picture, shapes }
}
