// The documents an account holds, by the paths of firestore.rules, and how they come together
// with what lies in this browser. Only plain functions: sync.js does the reading and sending.
import { mergeLibraries, readLibrary } from '../library/library.js'
import { THEMES } from '../lib/settings.js'
import { mergeProgress, readProgress } from '../study/progress.js'

/** Documents sent in one go. */
const MOST_AT_ONCE = 100

const filled = (value) => Object.keys(value).length > 0

/** The settings that go along to other devices; quality and motion belong to the device. */
export const readShared = (saved) =>
  THEMES.some(({ id }) => id === saved?.theme)
    ? { theme: saved.theme, studyMode: saved.studyMode === 'mbbs' ? 'mbbs' : 'basic' }
    : null

/** { library, progress, settings } as documents: { path: fields }. What is empty has none. */
export function toDocs({ library, progress, settings }) {
  const { marks, notes, scenes, sets, recent, cards } = library
  const { lessons, quizzes } = progress
  const docs = {}
  for (const [id, { text, at }] of Object.entries(notes)) docs[`notes/${id}`] = { text, at }
  for (const { id, name, view, at } of scenes) docs[`scenes/${id}`] = { name, view, at }
  for (const { id, name, parts } of sets) docs[`sets/${id}`] = { name, parts }
  if (filled(marks)) docs['state/marks'] = { marks }
  if (filled(recent)) docs['state/recent'] = { recent }
  if (filled(cards)) docs['state/cards'] = { cards }
  if (filled(lessons) || filled(quizzes)) docs['state/progress'] = { lessons, quizzes }
  if (settings) docs['state/settings'] = settings
  return docs
}

/** The way back. Everything is read with the same care as a file from outside. */
export function fromDocs(docs) {
  const all = (kind) =>
    Object.entries(docs)
      .filter(([path]) => path.startsWith(`${kind}/`))
      .map(([path, fields]) => [path.slice(kind.length + 1), fields])
  // Newest first, as the library lists them; the id of a set begins with its time.
  const scenes = all('scenes').map(([id, fields]) => ({ ...fields, id }))
  const sets = all('sets').map(([id, fields]) => ({ ...fields, id }))
  return {
    library: readLibrary({
      marks: docs['state/marks']?.marks,
      notes: Object.fromEntries(all('notes')),
      scenes: scenes.sort((a, b) => b.at - a.at),
      sets: sets.sort((a, b) => (a.id < b.id ? 1 : -1)),
      recent: docs['state/recent']?.recent,
      cards: docs['state/cards']?.cards,
    }),
    progress: readProgress(docs['state/progress']),
    settings: readShared(docs['state/settings']),
  }
}

/** The same content always gives the same text, whatever the order of its fields. */
const inOrder = (value) => {
  if (Array.isArray(value)) return value.map(inOrder)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, inOrder(value[key])]),
  )
}

/** The FNV-1a hash of a text, as 32 bits. */
function hash(text, start) {
  let value = start
  for (let i = 0; i < text.length; i += 1) {
    value = Math.imul(value ^ text.charCodeAt(i), 0x01000193)
  }
  return (value >>> 0).toString(36)
}

/** A short text that changes with the content of a document; undefined when there is none. */
export function sign(fields) {
  if (!fields) return undefined
  const text = JSON.stringify(inOrder(fields))
  return `${hash(text, 0x811c9dc5)}.${hash(text, 0x01234567)}.${text.length}`
}

export const signAll = (docs) =>
  Object.fromEntries(Object.entries(docs).map(([path, fields]) => [path, sign(fields)]))

/** What turns the documents with these signatures into `docs`; null stands for a deletion. */
export function changesTo(docs, signatures) {
  const changes = {}
  for (const [path, fields] of Object.entries(docs)) {
    if (sign(fields) !== signatures[path]) changes[path] = fields
  }
  for (const path of Object.keys(signatures)) {
    if (!docs[path]) changes[path] = null
  }
  return changes
}

/**
 * Sends a list in portions, one after the other. The rules may only check so much in one go: when
 * they refuse a portion, smaller ones follow.
 */
export async function inPortions(list, send) {
  let most = MOST_AT_ONCE
  let rest = list
  while (rest.length) {
    const portion = rest.slice(0, most)
    try {
      await send(portion)
      rest = rest.slice(portion.length)
    } catch (error) {
      if (error.code !== 'permission-denied' || portion.length === 1) throw error
      most = Math.ceil(portion.length / 4)
    }
  }
}

/**
 * The documents both sides should have: `mine` from this browser and `theirs` from the account,
 * with the signatures of what the account held when this browser last looked. What changed on
 * one side counts, a deletion too. What changed on both sides is joined, and there a change
 * wins over a deletion.
 */
export function reconcile(mine, theirs, last) {
  const docs = {}
  const conflict = { mine: {}, theirs: {} }
  for (const path of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    const here = sign(mine[path])
    const there = sign(theirs[path])
    if (here === last[path]) docs[path] = theirs[path]
    else if (there === last[path] || !theirs[path]) docs[path] = mine[path]
    else if (!mine[path]) docs[path] = theirs[path]
    else {
      conflict.mine[path] = mine[path]
      conflict.theirs[path] = theirs[path]
    }
  }
  const a = fromDocs(conflict.mine)
  const b = fromDocs(conflict.theirs)
  const joined = toDocs({
    library: mergeLibraries(a.library, b.library),
    progress: mergeProgress(a.progress, b.progress),
    // A theme chosen for the account is worth more than the first one of a new browser.
    settings: b.settings,
  })
  const both = { ...docs, ...joined }
  // Settings can be changed, but not deleted.
  both['state/settings'] ??= mine['state/settings']
  const some = Object.entries(both).filter(([, fields]) => fields)
  // Through the library once, so that its limits hold for the account as well.
  return toDocs(fromDocs(Object.fromEntries(some)))
}
