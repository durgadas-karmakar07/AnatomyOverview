// A small reader for the marks our own files and the notes use: headings, lists, tables, bold,
// italic, highlight, code and links. It gives plain data that React draws as text, so nothing
// in a note or a file can become HTML of the page.

const INLINE =
  /\*\*(.+?)\*\*|==(.+?)==|`([^`]+)`|\*([^*\s][^*]*?)\*|\[([^\]]+)\]\(([^()\s]+(?:\([^()\s]*\)[^()\s]*)*)\)|<(https?:\/\/[^\s>]+)>/

/** Only addresses of the web are links. */
export const safeUrl = (url) => (/^https?:\/\/[^\s"'<>]+$/i.test(url) ? url : null)

/** Splits a line into [{ type, text, children, url }]. */
export function readInline(text) {
  const out = []
  let rest = text
  while (rest) {
    const found = INLINE.exec(rest)
    if (!found) {
      out.push({ type: 'text', text: rest })
      break
    }
    if (found.index) out.push({ type: 'text', text: rest.slice(0, found.index) })
    const [all, bold, mark, code, italic, label, url, bare] = found
    if (bold) out.push({ type: 'bold', children: readInline(bold) })
    else if (mark) out.push({ type: 'mark', children: readInline(mark) })
    else if (code) out.push({ type: 'code', text: code })
    else if (italic) out.push({ type: 'italic', children: readInline(italic) })
    else if (bare) out.push({ type: 'link', url: bare, children: [{ type: 'text', text: bare }] })
    else if (safeUrl(url)) out.push({ type: 'link', url, children: readInline(label) })
    else out.push(...readInline(label))
    rest = rest.slice(found.index + all.length)
  }
  return out
}

const cellsOf = (line) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim())

/** Splits a text into blocks: { type: 'h' | 'p' | 'list' | 'table', … }. */
export function readMarkdown(text) {
  const blocks = []
  const lines = String(text ?? '').split(/\r?\n/)
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    if (!line.trim()) continue
    const heading = /^(#{1,4})\s+(.*)$/.exec(line)
    if (heading) {
      blocks.push({ type: 'h', level: heading[1].length, text: heading[2] })
      continue
    }
    if (/^\s*\|/.test(line) && /^\s*\|[\s|:-]+\|?\s*$/.test(lines[i + 1] ?? '')) {
      const rows = []
      const head = cellsOf(line)
      for (i += 2; i < lines.length && /^\s*\|/.test(lines[i]); i += 1) rows.push(cellsOf(lines[i]))
      i -= 1
      blocks.push({ type: 'table', head, rows })
      continue
    }
    const item = /^\s*(?:[-*]|\d+[.)])\s+(.*)$/
    if (item.test(line)) {
      const items = []
      const ordered = /^\s*\d/.test(line)
      for (; i < lines.length && item.test(lines[i]); i += 1) items.push(item.exec(lines[i])[1])
      i -= 1
      blocks.push({ type: 'list', ordered, items })
      continue
    }
    const last = blocks.at(-1)
    // Lines that follow each other are one paragraph, with its line breaks.
    if (last?.type === 'p' && lines[i - 1]?.trim()) last.lines.push(line)
    else blocks.push({ type: 'p', lines: [line] })
  }
  return blocks
}
