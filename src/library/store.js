// The library of this browser, shared by the atlas and the Library page.
import { create } from 'zustand'
import { keepSaved, loadSaved, onSavedElsewhere } from '../lib/saved.js'
import { nextCard } from './flashcards.js'
import { LIBRARY_KEY, MOST_NOTE, cleanName, mergeLibraries, readLibrary } from './library.js'

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
const without = (list, id) => list.filter((each) => (each.id ?? each) !== id)
const KEYS = Object.keys(readLibrary(null))

/** Only what is saved, without the functions of the store. */
export const plainLibrary = (state) => Object.fromEntries(KEYS.map((key) => [key, state[key]]))

export const useLibrary = create((set, get) => {
  const change = (patch) => {
    set(patch)
    set({ full: !keepSaved(LIBRARY_KEY, plainLibrary(get())) })
  }
  const changeSet = (id, patch) =>
    change({
      sets: get().sets.map((each) => (each.id === id ? { ...each, ...patch(each) } : each)),
    })

  return {
    ...loadSaved(LIBRARY_KEY, readLibrary),
    /** True when the browser could not save the last change. */
    full: false,

    toggleMark(id) {
      const { marks } = get()
      change({ marks: marks.includes(id) ? without(marks, id) : [id, ...marks] })
    },

    /** An empty text takes the note away. */
    setNote(id, text) {
      const notes = { ...get().notes }
      if (text.trim()) notes[id] = { text: text.slice(0, MOST_NOTE), at: Date.now() }
      else delete notes[id]
      change({ notes })
    },

    addScene(name, view) {
      const scene = { id: newId(), name: cleanName(name, 'Saved view'), view, at: Date.now() }
      change({ scenes: [scene, ...get().scenes] })
    },
    renameScene: (id, name) =>
      change({
        scenes: get().scenes.map((each) =>
          each.id === id ? { ...each, name: cleanName(name, each.name) } : each,
        ),
      }),
    removeScene: (id) => change({ scenes: without(get().scenes, id) }),

    addSet(name, parts = []) {
      const id = newId()
      change({ sets: [{ id, name: cleanName(name, 'Study set'), parts }, ...get().sets] })
      return id
    },
    renameSet: (id, name) => changeSet(id, (each) => ({ name: cleanName(name, each.name) })),
    removeSet: (id) => change({ sets: without(get().sets, id) }),
    toggleInSet: (id, part) =>
      changeSet(id, ({ parts }) => ({
        parts: parts.includes(part) ? without(parts, part) : [...parts, part],
      })),

    /** A part was looked at. */
    sawPart(id) {
      const { recent } = get()
      if (recent[0] !== id) change({ recent: [id, ...without(recent, id)].slice(0, 24) })
    },

    answerCard(id, knew) {
      const { cards } = get()
      change({ cards: { ...cards, [id]: nextCard(cards[id], knew, Date.now()) } })
    },

    /** Adds a library from a file to this one. */
    addLibrary: (other) => change(mergeLibraries(plainLibrary(get()), readLibrary(other))),
    /** Takes the place of everything saved. */
    replaceLibrary: (library) => change(readLibrary(library)),
    clearLibrary: () => change(readLibrary(null)),
  }
})

// All open pages show the same library, and none writes over what another one has saved.
onSavedElsewhere(LIBRARY_KEY, readLibrary, (library) => useLibrary.setState(library))
