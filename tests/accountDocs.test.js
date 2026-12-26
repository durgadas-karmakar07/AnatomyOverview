import { describe, expect, it } from 'vitest'
import {
  changesTo,
  fromDocs,
  inPortions,
  reconcile,
  sign,
  signAll,
  toDocs,
} from '../src/account/docs.js'
import { readLibrary } from '../src/library/library.js'
import { randomFrom } from '../src/study/quiz.js'
import { readProgress } from '../src/study/progress.js'

const VIEW = 'v=2&on=skeleton&cam=0,1,2'
const everything = {
  library: readLibrary({
    marks: ['heart', 'lung-left'],
    notes: { heart: { text: 'Four chambers\n♥', at: 5 } },
    scenes: [
      { id: 'b', name: 'New', view: VIEW, at: 9 },
      { id: 'a', name: 'Old', view: VIEW, at: 3 },
    ],
    sets: [
      { id: 'm2', name: 'Exam', parts: ['heart'] },
      { id: 'm1', name: 'Empty', parts: [] },
    ],
    recent: ['heart'],
    cards: { heart: { box: 2, due: 77 } },
  }),
  progress: readProgress({
    lessons: { blood: [0, 1] },
    quizzes: { bones: { best: 80, last: 60, times: 2, missed: ['femur'] } },
  }),
  settings: { theme: 'light', studyMode: 'mbbs' },
}
const nothing = { library: readLibrary(null), progress: readProgress(null), settings: null }

describe('Documents of an account', () => {
  it('hold everything and give it back unchanged', () => {
    const docs = toDocs(everything)
    expect(Object.keys(docs).sort()).toEqual([
      'notes/heart',
      'scenes/a',
      'scenes/b',
      'sets/m1',
      'sets/m2',
      'state/cards',
      'state/marks',
      'state/progress',
      'state/recent',
      'state/settings',
    ])
    expect(fromDocs(docs)).toEqual(everything)
    expect(toDocs(nothing)).toEqual({})
    expect(fromDocs({})).toEqual(nothing)
  })

  it('are read with care', () => {
    const { library, settings } = fromDocs({
      'notes/heart': { text: 7 },
      'scenes/a': { name: 'x', view: 'javascript:alert(1)', at: 1 },
      'sets/a': { id: 'other', name: 'Set', parts: ['<img>', 'heart'] },
      'state/settings': { theme: 'pink' },
      'other/a': { text: 'x' },
    })
    expect(library.notes).toEqual({})
    expect(library.scenes).toEqual([])
    expect(library.sets).toEqual([{ id: 'a', name: 'Set', parts: ['heart'] }])
    expect(settings).toBe(null)
  })

  it('have the same signature whatever the order of their fields', () => {
    expect(sign({ a: 1, b: { c: 2, d: [3, 4] } })).toBe(sign({ b: { d: [3, 4], c: 2 }, a: 1 }))
    const other = [{ a: 1, b: { c: 2, d: [4, 3] } }, { a: 1 }, { a: '1' }, { a: 2 }, {}].map(sign)
    expect(new Set(other).size).toBe(5)
    expect(sign(undefined)).toBe(undefined)
  })

  it('are only sent when they have changed', () => {
    const docs = toDocs(everything)
    const last = signAll(docs)
    expect(changesTo(docs, last)).toEqual({})
    const { 'sets/m1': gone, ...rest } = docs
    const note = { text: 'Two sides', at: 8 }
    expect(gone.name).toBe('Empty')
    expect(changesTo({ ...rest, 'notes/heart': note }, last)).toEqual({
      'notes/heart': note,
      'sets/m1': null,
    })
  })

  it('go in portions, and in smaller ones when the rules refuse', async () => {
    const list = Array.from({ length: 230 }, (_, i) => i)
    const sizes = []
    const refuse = (most) => async (portion) => {
      if (portion.length > most) throw Object.assign(new Error(), { code: 'permission-denied' })
      sizes.push(portion)
    }
    await inPortions(list, refuse(1000))
    expect(sizes.map(({ length }) => length)).toEqual([100, 100, 30])
    expect(sizes.flat()).toEqual(list)
    sizes.length = 0
    await inPortions(list, refuse(9))
    expect(sizes.flat()).toEqual(list)
    expect(sizes[0]).toHaveLength(7)
    await expect(inPortions([1], refuse(0))).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(inPortions(list, () => Promise.reject(new Error('offline')))).rejects.toThrow()
  })
})

describe('Bringing browser and account together', () => {
  const note = (text, at) => ({ text, at })
  const settings = { theme: 'dark', studyMode: 'basic' }
  const together = (mine, theirs, before) =>
    reconcile(
      { ...mine, 'state/settings': settings },
      { ...theirs, 'state/settings': settings },
      signAll({ ...before, 'state/settings': settings }),
    )
  const notesOf = (docs) =>
    Object.fromEntries(
      Object.entries(docs)
        .filter(([path]) => path.startsWith('notes/'))
        .map(([path, { text }]) => [path.slice(6), text]),
    )

  it('takes what changed on one side, also what was deleted there', () => {
    const before = { 'notes/a': note('a', 1), 'notes/b': note('b', 1), 'notes/c': note('c', 1) }
    const mine = { 'notes/a': note('a here', 2), 'notes/b': note('b', 1), 'notes/d': note('d', 2) }
    const theirs = {
      'notes/a': note('a', 1),
      'notes/c': note('c there', 2),
      'notes/e': note('e', 2),
    }
    // c was deleted here but changed there: what somebody wrote stays.
    expect(notesOf(together(mine, theirs, before))).toEqual({
      a: 'a here',
      c: 'c there',
      d: 'd',
      e: 'e',
    })
  })

  it('joins what changed on both sides', () => {
    const before = { 'notes/a': note('a', 1), 'state/marks': { marks: ['x'] } }
    const mine = {
      'notes/a': note('older', 2),
      'state/marks': { marks: ['x', 'mine'] },
      'sets/s': { name: 'Mine', parts: ['p'] },
    }
    const theirs = {
      'notes/a': note('newer', 3),
      'state/marks': { marks: ['x', 'theirs'] },
      'sets/s': { name: 'Theirs', parts: ['q'] },
    }
    const docs = together(mine, theirs, before)
    expect(notesOf(docs)).toEqual({ a: 'newer' })
    expect(docs['state/marks'].marks.sort()).toEqual(['mine', 'theirs', 'x'])
    expect(docs['sets/s']).toEqual({ name: 'Mine', parts: ['p', 'q'] })
  })

  it('loses nothing when a browser meets an account for the first time', () => {
    const mine = { 'notes/a': note('here', 1), 'state/cards': { cards: { a: { box: 1, due: 9 } } } }
    const theirs = {
      'notes/b': note('there', 1),
      'state/cards': { cards: { a: { box: 3, due: 5 }, b: { box: 2, due: 1 } } },
    }
    const docs = together(mine, theirs, {})
    expect(notesOf(docs)).toEqual({ a: 'here', b: 'there' })
    expect(docs['state/cards'].cards).toEqual({ a: { box: 1, due: 9 }, b: { box: 2, due: 1 } })
  })

  it('takes the settings of the account, unless they changed here', () => {
    const dark = { 'state/settings': { theme: 'dark', studyMode: 'basic' } }
    const light = { 'state/settings': { theme: 'light', studyMode: 'mbbs' } }
    expect(reconcile(dark, light, {})).toEqual(light)
    expect(reconcile(dark, light, signAll(dark))).toEqual(light)
    expect(reconcile(dark, light, signAll(light))).toEqual(dark)
    // Settings are never deleted.
    expect(reconcile(dark, {}, signAll(dark))).toEqual(dark)
  })

  it('makes devices agree after any changes, and keeps every note nobody deleted', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const random = randomFrom(seed)
      const pick = (list) => list[Math.floor(random() * list.length)]
      const account = { version: 0, docs: {} }
      const devices = [0, 1, 2].map(() => ({
        version: 0,
        last: {},
        docs: { 'state/settings': settings },
      }))
      const sync = (device) => {
        if (account.version !== device.version) {
          device.docs = reconcile(device.docs, account.docs, device.last)
          device.last = signAll(account.docs)
          device.version = account.version
        }
        const changes = changesTo(device.docs, device.last)
        if (!Object.keys(changes).length) return
        const docs = { ...account.docs, ...changes }
        account.docs = Object.fromEntries(Object.entries(docs).filter(([, fields]) => fields))
        account.version += 1
        device.version = account.version
        device.last = signAll(account.docs)
        expect(changesTo(device.docs, device.last)).toEqual({})
      }
      const written = new Map()
      for (let step = 1; step <= 40; step += 1) {
        const device = pick(devices)
        const id = pick(['a', 'b', 'c', 'd'])
        const path = `notes/${id}`
        const what = random()
        if (what < 0.4) {
          device.docs = { ...device.docs, [path]: note(`text ${step}`, step) }
          written.set(id, step)
        } else if (what < 0.5) {
          const { [path]: old, ...rest } = device.docs
          device.docs = rest
          // Somebody deleted the version they saw; a newer one elsewhere has to survive.
          if (old && written.get(id) === old.at) written.delete(id)
        } else if (what < 0.7) {
          const marks = device.docs['state/marks']?.marks ?? []
          device.docs = { ...device.docs, 'state/marks': { marks: [...new Set([...marks, id])] } }
        } else {
          sync(device)
        }
      }
      for (const device of [...devices, ...devices]) sync(device)
      for (const device of devices) expect(signAll(device.docs)).toEqual(signAll(account.docs))
      for (const [id, at] of written) {
        expect(account.docs[`notes/${id}`], `seed ${seed}, note ${id}`).toEqual(
          note(`text ${at}`, at),
        )
      }
    }
  })
})
