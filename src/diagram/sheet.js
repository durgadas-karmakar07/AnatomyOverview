// What a study sheet holds beside its picture: the texts of its subject, the notes about it and
// the sources of both.
import { sectionsIn } from '../components/sections.js'
import { readDataFile, textOwner } from '../viewer/content.js'

/** A sheet about more parts than the first has the overview of each, and never more than these. */
const WHOLE_TEXTS = 2
const MOST_SUBJECTS = 6

/** The parts by the text they have, each text once: left and right share one. */
function withTexts(index, ids) {
  const found = new Map()
  for (const id of ids) {
    const owner = textOwner(index, id)
    const text = owner && (owner.about ?? owner.wikidata)
    if (!text || found.has(text)) continue
    // A part without a text of its own is told by what it belongs to.
    const { name, latin } = owner
    found.set(text, { id: owner.id, name, latin, path: `content/${text}.json` })
  }
  return [...found.values()]
}

/** A group stands for a picture when at least this share of what is seen belongs to it. */
const MOST_OF_IT = 0.6

/**
 * The nearest structure that most of the picture belongs to, or null: "Heart" for the heart with
 * its vessels, which hang under the arteries and veins.
 * @param {object} index
 * @param {Map<string, number[][]>} cells the parts seen, with the places where they are seen
 */
export function mainGroup(index, cells) {
  const seen = new Map()
  let total = 0
  for (const [id, places] of cells) {
    total += places.length
    const way = new Set()
    for (let next = id; next && !way.has(next); next = index.byId.get(next)?.parent) way.add(next)
    ;[...way].reverse().forEach((each, depth) => {
      const share = (seen.get(each)?.share ?? 0) + places.length
      seen.set(each, { id: each, depth, share })
    })
  }
  return (
    [...seen.values()]
      .filter(({ share }) => share >= total * MOST_OF_IT)
      .sort((a, b) => b.depth - a.depth)[0]?.id ?? null
  )
}

/**
 * What the texts of the sheet are about: the chosen parts, or what most of the picture belongs to.
 * @param {object} index
 * @param {{ first?: string[], focus?: { ids: string[] } | null, seen: { cells: Map } }} view
 */
export function subjectsOf(index, { first = [], focus = null, seen }) {
  if (first.length) return withTexts(index, first).slice(0, MOST_SUBJECTS)
  const subjects = focus ? withTexts(index, focus.ids) : []
  if (subjects.length && subjects.length <= MOST_SUBJECTS) return subjects
  const lit = new Set(focus?.ids)
  const cells = focus ? new Map([...seen.cells].filter(([id]) => lit.has(id))) : seen.cells
  const group = mainGroup(index, cells)
  return group ? withTexts(index, [group]) : []
}

/** The notes about the subjects and the parts with a label, newest first. */
export function notesFor(notes, index, subjects, items) {
  const ids = new Set([...subjects, ...items].map(({ id }) => id))
  for (const { id, side } of items) {
    // One label stands for both sides, so the note can be on the other one.
    if (side) ids.add(id.replace(/-(left|right)$/, side === 'left' ? '-right' : '-left'))
  }
  return [...ids]
    .filter((id) => notes[id] && index.byId.has(id))
    .map((id) => ({ id, name: index.byId.get(id).name, ...notes[id] }))
    .sort((a, b) => b.at - a.at)
}

/** Reads the texts in the study mode, and the list of sources they name. */
export async function readTexts(subjects, studyMode) {
  const sources = new Map()
  const texts = await Promise.all(
    subjects.map(async (subject) => {
      const file = await readDataFile(subject.path)
      const { mode, sections } = sectionsIn(file, studyMode)
      const shown = subjects.length > WHOLE_TEXTS ? sections.slice(0, 1) : sections
      return { ...subject, mode, sections: shown, file }
    }),
  )
  for (const { sections, file } of texts) {
    for (const { source } of sections) sources.set(file.sources[source].url, file.sources[source])
  }
  return { texts, sources: [...sources.values()] }
}
