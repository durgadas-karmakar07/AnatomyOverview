import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { toDocs } from '../src/account/docs.js'
import { readDocs } from '../src/account/firebase.js'
import { readLibrary } from '../src/library/library.js'
import { readProgress } from '../src/study/progress.js'

const { held, places } = vi.hoisted(() => ({ held: {}, places: [] }))

// A database that opens only what firestore.rules opens: "match /notes/{part}" all notes at
// once or one of them, "match /state/marks" only this one document.
vi.mock('firebase/app', () => ({ initializeApp: () => ({}) }))
vi.mock('firebase/auth', () => ({}))
vi.mock('firebase/firestore/lite', () => {
  const pathOf = (store, ...parts) => parts.join('/')
  const open = (...names) => {
    if (names.some((name) => places.includes(name))) return
    throw Object.assign(new Error(`Closed: ${names[0]}`), { code: 'permission-denied' })
  }
  return {
    getFirestore: () => ({}),
    collection: pathOf,
    doc: pathOf,
    getDocs: async (path) => {
      open(`${path.split('/')[2]}/*`)
      const inside = Object.keys(held).filter((each) => each.startsWith(`${path}/`))
      return { docs: inside.map((each) => ({ id: each.split('/')[3], data: () => held[each] })) }
    },
    getDoc: async (path) => {
      const [, , list, id] = path.split('/')
      open(`${list}/${id}`, `${list}/*`)
      return { exists: () => path in held, data: () => held[path] }
    },
  }
})

const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')
for (const [, list, name] of rules.matchAll(/match \/(\w+)\/(\{\w+\}|\w+) \{/g)) {
  places.push(`${list}/${name.startsWith('{') ? '*' : name}`)
}

const docs = toDocs({
  library: readLibrary({
    marks: ['heart'],
    notes: { heart: { text: 'Four chambers', at: 5 }, 'femur-left': { text: 'Long', at: 6 } },
    scenes: [{ id: 'a', name: 'Front', view: 'v=2', at: 3 }],
    sets: [{ id: 'm1', name: 'Exam', parts: ['heart'] }],
    recent: ['heart'],
    cards: { heart: { box: 2, due: 77 } },
  }),
  progress: readProgress({ lessons: { blood: [0, 1] } }),
  settings: { theme: 'light', studyMode: 'mbbs' },
})

describe('Reading an account under the access rules', () => {
  it('finds a place in the rules for every document of the app', () => {
    const lists = Object.keys(docs).map((path) => path.split('/')[0])
    expect(new Set(lists)).toEqual(new Set(['notes', 'scenes', 'sets', 'state']))
    for (const path of Object.keys(docs)) {
      const [list] = path.split('/')
      expect(places.includes(path) || places.includes(`${list}/*`), path).toBe(true)
    }
  })

  it('brings everything back, and nothing of anybody else', async () => {
    for (const [path, fields] of Object.entries(docs)) held[`users/anna/${path}`] = fields
    held['users/bob/notes/heart'] = { text: 'Of somebody else', at: 9 }
    expect(await readDocs('anna')).toEqual(docs)
    expect(await readDocs('nobody')).toEqual({})
  })
})
