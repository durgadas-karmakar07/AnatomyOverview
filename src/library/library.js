// What someone keeps while studying: saved parts, notes, saved views, study sets, the parts seen
// last and the state of the flashcards. It lies in this browser and, for people who sign in, in
// their account; the Library page writes it to a file and reads it back. Everything here is
// plain data, read with care, so that a broken or foreign file never stops the app.

export const LIBRARY_KEY = 'ao.library'
export const MOST_NOTE = 4000
export const MOST_NAME = 80
const MOST = {
  marks: 1000,
  notes: 1000,
  scenes: 200,
  sets: 100,
  parts: 500,
  recent: 24,
  cards: 5000,
}

const isId = (text) => typeof text === 'string' && /^[a-z0-9][\w-]{0,79}$/i.test(text)
/** The text after "#" of our own links and nothing else, so an opened view stays in the atlas. */
const isView = (text) =>
  typeof text === 'string' && text.length <= 8000 && /^v=\d(&[\w=&.,%+*-]*)?$/.test(text)
const list = (value) => (Array.isArray(value) ? value : [])
const entries = (value) => (value && typeof value === 'object' ? Object.entries(value) : [])
const time = (value) => (Number.isFinite(value) && value > 0 ? value : 0)
const idsIn = (value, most) => [...new Set(list(value).filter(isId))].slice(0, most)
/** The beginning of a text. Half an emoji, as at a cut, is left out: no server takes it. */
const cut = (text, most) => text.slice(0, most).replace(/\p{Cs}/gu, '')

export const cleanName = (text, fallback) =>
  cut((typeof text === 'string' ? text : '').replace(/\s+/g, ' ').trim(), MOST_NAME) || fallback

/** The parts of a saved library that make sense. */
export function readLibrary(saved) {
  return {
    marks: idsIn(saved?.marks, MOST.marks),
    notes: Object.fromEntries(
      entries(saved?.notes)
        .filter(([id, note]) => isId(id) && typeof note?.text === 'string' && note.text.trim())
        .slice(0, MOST.notes)
        .map(([id, { text, at }]) => [id, { text: cut(text, MOST_NOTE), at: time(at) }]),
    ),
    scenes: list(saved?.scenes)
      .filter((scene) => isId(scene?.id) && isView(scene.view))
      .slice(0, MOST.scenes)
      .map(({ id, name, view, at }) => ({
        id,
        name: cleanName(name, 'Saved view'),
        view,
        at: time(at),
      })),
    sets: list(saved?.sets)
      .filter((set) => isId(set?.id))
      .slice(0, MOST.sets)
      .map(({ id, name, parts }) => ({
        id,
        name: cleanName(name, 'Study set'),
        parts: idsIn(parts, MOST.parts),
      })),
    recent: idsIn(saved?.recent, MOST.recent),
    cards: Object.fromEntries(
      entries(saved?.cards)
        .filter(([id, card]) => isId(id) && Number.isInteger(card?.box))
        .slice(0, MOST.cards)
        .map(([id, { box, due }]) => [id, { box: Math.min(5, Math.max(0, box)), due: time(due) }]),
    ),
  }
}

/**
 * Two libraries as one: nothing is lost. Of two versions of a note the newer one stays, and a
 * set that is in both has the parts of both.
 */
export function mergeLibraries(mine, other) {
  const both = (key, join = (own) => own) => [
    ...mine[key].map((own) => {
      const twin = other[key].find(({ id }) => id === own.id)
      return twin ? join(own, twin) : own
    }),
    ...other[key].filter(({ id }) => !mine[key].some((each) => each.id === id)),
  ]
  const newer = (key, stamp) => {
    const out = { ...other[key] }
    for (const [id, value] of Object.entries(mine[key])) {
      if (!out[id] || value[stamp] >= out[id][stamp]) out[id] = value
    }
    return out
  }
  return readLibrary({
    marks: [...mine.marks, ...other.marks],
    notes: newer('notes', 'at'),
    scenes: both('scenes'),
    sets: both('sets', (own, twin) => ({ ...own, parts: [...own.parts, ...twin.parts] })),
    recent: [...mine.recent, ...other.recent],
    cards: newer('cards', 'due'),
  })
}

const APP = 'AnatomyOverview'

/** The text of the file with the library and the progress. */
export const writeLibraryFile = (library, progress, now = new Date()) =>
  JSON.stringify(
    { app: APP, version: 1, saved: now.toISOString(), library: readLibrary(library), progress },
    null,
    2,
  )

/** Reads such a file: { library, progress }, or null when it is something else. */
export function readLibraryFile(text) {
  try {
    const file = JSON.parse(text)
    if (file?.app !== APP) return null
    return { library: readLibrary(file.library), progress: file.progress ?? null }
  } catch {
    return null
  }
}
