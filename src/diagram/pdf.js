// Writes a small PDF: pages with one picture, thin lines, dots and texts in the fonts every PDF
// reader has. No library is needed for that.

const FONTS = { sans: 'Helvetica', serif: 'Times-Roman', italic: 'Times-Italic' }
const NAMES = { sans: 'F1', serif: 'F2', italic: 'F3' }
// Signs of the Windows character set that lie elsewhere in Unicode.
const SIGNS = { '–': 150, '—': 151, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '…': 133 }

/** A text as bytes of the Windows character set; other letters lose their accents or become "?". */
export function winAnsi(text) {
  const bytes = []
  for (const sign of text.normalize('NFC')) {
    const code = SIGNS[sign] ?? sign.codePointAt(0)
    if (code < 256) bytes.push(code)
    else {
      const plain = sign.normalize('NFD').codePointAt(0)
      bytes.push(plain < 128 ? plain : 63)
    }
  }
  return bytes
}

const hex = (text) =>
  `<${winAnsi(text)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')}>`
const number = (value) => String(Math.round(value * 100) / 100)
const colour = ([r, g, b]) => [r, g, b].map((value) => number(value / 255)).join(' ')

/** The drawing commands of one page. PDF counts from the lower left corner. */
function commandsOf({ page, picture, shapes }, colours, measure, hasPicture) {
  const { width, height } = page
  const y = (value) => number(height - value)
  const out = [`${colour(colours.paper)} rg 0 0 ${number(width)} ${number(height)} re f`]
  if (hasPicture) {
    out.push(
      `q ${number(picture.width)} 0 0 ${number(picture.height)} ${number(picture.x)} ${y(picture.y + picture.height)} cm /P1 Do Q`,
    )
  }
  for (const shape of shapes) {
    if (shape.kind === 'line') {
      const [x1, y1, x2, y2, x3, y3] = shape.points
      out.push(
        `${colour(colours.line)} RG 0.5 w ${number(x1)} ${y(y1)} m ${number(x2)} ${y(y2)} l ${number(x3)} ${y(y3)} l S`,
      )
    } else if (shape.kind === 'dot') {
      // A round line cap of no length is a dot.
      out.push(
        `${colour(colours.accent)} RG 1 J ${number(shape.r * 2)} w ${number(shape.x)} ${y(shape.y)} m ${number(shape.x)} ${y(shape.y)} l S 0 J`,
      )
    } else {
      const { text, size, look, align } = shape
      const shift = { start: 0, middle: 0.5, end: 1 }[align] * measure(text, size, look)
      out.push(
        `BT ${colour(shape.soft ? colours.soft : colours.ink)} rg /${NAMES[look]} ${number(size)} Tf ${number(shape.x - shift)} ${y(shape.y)} Td ${hex(text)} Tj ET`,
      )
    }
  }
  return out.join('\n')
}

/**
 * @param {object[]} layouts pages from `layoutPage`; the first one carries the picture
 * @param {{ bytes: Uint8Array, width: number, height: number }} jpeg
 * @returns {Uint8Array} the file
 */
export function writePdf(layouts, jpeg, { colours, measure, title }) {
  const encode = (text) => Uint8Array.from(text, (sign) => sign.charCodeAt(0) & 255)
  const objects = []
  const add = (...parts) => objects.push(parts.map((p) => (typeof p === 'string' ? encode(p) : p)))
  const first = 7
  const kids = layouts.map((_, i) => `${first + i * 2} 0 R`).join(' ')
  add('<< /Type /Catalog /Pages 2 0 R >>')
  add(`<< /Type /Pages /Kids [${kids}] /Count ${layouts.length} >>`)
  for (const font of Object.values(FONTS)) {
    add(`<< /Type /Font /Subtype /Type1 /BaseFont /${font} /Encoding /WinAnsiEncoding >>`)
  }
  add(
    `<< /Type /XObject /Subtype /Image /Width ${jpeg.width} /Height ${jpeg.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.bytes.length} >>\nstream\n`,
    jpeg.bytes,
    '\nendstream',
  )
  layouts.forEach((layout, i) => {
    const { width, height } = layout.page
    const commands = commandsOf(layout, colours, measure, i === 0)
    add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${number(width)} ${number(height)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> /XObject << /P1 6 0 R >> >> /Contents ${first + i * 2 + 1} 0 R >>`,
    )
    add(`<< /Length ${encode(commands).length} >>\nstream\n${commands}\nendstream`)
  })
  add(`<< /Title ${hex(title)} /Producer (AnatomyOverview) >>`)

  const chunks = [encode('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')]
  let length = chunks[0].length
  const push = (chunk) => {
    chunks.push(chunk)
    length += chunk.length
  }
  const starts = objects.map((parts, i) => {
    const start = length
    push(encode(`${i + 1} 0 obj\n`))
    parts.forEach(push)
    push(encode('\nendobj\n'))
    return start
  })
  const table = length
  push(
    encode(
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts
        .map((start) => `${String(start).padStart(10, '0')} 00000 n \n`)
        .join(
          '',
        )}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${table}\n%%EOF\n`,
    ),
  )
  const file = new Uint8Array(length)
  let at = 0
  for (const chunk of chunks) {
    file.set(chunk, at)
    at += chunk.length
  }
  return file
}
