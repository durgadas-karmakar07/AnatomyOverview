import { describe, expect, it } from 'vitest'
import { deckFor } from '../src/library/decks.js'
import { ROUND, WAITS, cardsToDo, isDue, nextCard } from '../src/library/flashcards.js'
import {
  mergeLibraries,
  readLibrary,
  readLibraryFile,
  writeLibraryFile,
} from '../src/library/library.js'
import { plainLibrary, useLibrary } from '../src/library/store.js'
import { decodeView } from '../src/viewer/link.js'

const DAY = 86_400_000

describe('Reading a saved library', () => {
  it('keeps what makes sense and drops the rest', () => {
    const library = readLibrary({
      marks: ['heart', 'heart', '<img>', 7],
      notes: {
        heart: { text: 'Four chambers', at: 5 },
        lung: { text: '  ' },
        '"x"': { text: 'a' },
      },
      scenes: [
        {
          id: 'a',
          name: '  My   view ',
          view: 'v=2&on=skeleton,heart.40&cam=0,1,-0.5,0,1.5,2',
          at: 3,
        },
        { id: 'b', name: 'Bad', view: 'javascript:alert(1)' },
        { id: 'c', name: 'Bad', view: 'v=2&on="><script>' },
      ],
      sets: [{ id: 's', name: '', parts: ['heart', null] }, 'x'],
      cards: { heart: { box: 99, due: -4 }, lung: { box: 'x' } },
      other: 1,
    })
    expect(library).toEqual({
      marks: ['heart'],
      notes: { heart: { text: 'Four chambers', at: 5 } },
      scenes: [
        { id: 'a', name: 'My view', view: 'v=2&on=skeleton,heart.40&cam=0,1,-0.5,0,1.5,2', at: 3 },
      ],
      sets: [{ id: 's', name: 'Study set', parts: ['heart'] }],
      recent: [],
      cards: { heart: { box: 5, due: 0 } },
    })
    for (const broken of [null, 4, 'text', [], { marks: {}, notes: [], sets: 'x' }]) {
      expect(readLibrary(broken).marks).toEqual([])
    }
  })

  it('cuts long texts, but never through the middle of an emoji', () => {
    const notes = {
      heart: { text: `${'a'.repeat(3999)}🫀`, at: 1 },
      lung: { text: '🫁 two', at: 1 },
    }
    const library = readLibrary({ notes, sets: [{ id: 's', name: `${'b'.repeat(79)}🫀` }] })
    expect(library.notes.heart.text).toBe('a'.repeat(3999))
    expect(library.notes.lung.text).toBe('🫁 two')
    expect(library.sets[0].name).toBe('b'.repeat(79))
  })

  it('joins two libraries without losing anything', () => {
    const mine = readLibrary({
      marks: ['heart'],
      notes: { heart: { text: 'new', at: 9 }, lung: { text: 'mine', at: 1 } },
      sets: [{ id: 's', name: 'Mine', parts: [] }],
      cards: { heart: { box: 1, due: 5 } },
    })
    const other = readLibrary({
      marks: ['liver', 'heart'],
      notes: { heart: { text: 'old', at: 2 }, lung: { text: 'theirs', at: 4 } },
      sets: [
        { id: 's', name: 'Theirs', parts: [] },
        { id: 't', name: 'Other', parts: [] },
      ],
      cards: { heart: { box: 3, due: 50 } },
    })
    const both = mergeLibraries(mine, other)
    expect(both.marks).toEqual(['heart', 'liver'])
    expect(both.notes.heart.text).toBe('new')
    expect(both.notes.lung.text).toBe('theirs')
    expect(both.sets.map(({ name }) => name)).toEqual(['Mine', 'Other'])
    expect(both.cards.heart).toEqual({ box: 3, due: 50 })
  })

  it('writes a file that reads back, and refuses other files', () => {
    const library = readLibrary({ marks: ['heart'] })
    const text = writeLibraryFile(library, { lessons: { blood: [0] }, quizzes: {} }, new Date(0))
    expect(readLibraryFile(text)).toEqual({
      library,
      progress: { lessons: { blood: [0] }, quizzes: {} },
    })
    expect(readLibraryFile('{"marks":["heart"]}')).toBeNull()
    expect(readLibraryFile('not json')).toBeNull()
  })
})

describe('The library store', () => {
  it('saves parts, notes, views and sets, and takes them away again', () => {
    const library = useLibrary.getState()
    library.toggleMark('heart')
    library.toggleMark('lung')
    library.toggleMark('heart')
    library.setNote('lung', 'Two of them')
    library.addScene('Chest', 'v=2&on=skeleton')
    const set = library.addSet('Exam', ['lung'])
    library.toggleInSet(set, 'heart')
    library.renameSet(set, ' ')
    library.sawPart('lung')
    library.sawPart('heart')
    library.sawPart('lung')
    const state = useLibrary.getState()
    expect(state.marks).toEqual(['lung'])
    expect(state.notes.lung.text).toBe('Two of them')
    expect(state.scenes[0]).toMatchObject({ name: 'Chest', view: 'v=2&on=skeleton' })
    expect(state.sets[0]).toMatchObject({ name: 'Exam', parts: ['lung', 'heart'] })
    expect(state.recent).toEqual(['lung', 'heart'])
    library.setNote('lung', ' ')
    expect(useLibrary.getState().notes).toEqual({})
    library.clearLibrary()
    expect(plainLibrary(useLibrary.getState())).toEqual(readLibrary(null))
  })
})

describe('Flashcards', () => {
  it('waits longer after every right answer and starts again after a wrong one', () => {
    let card = nextCard(undefined, true, 0)
    expect(card).toEqual({ box: 1, due: WAITS[1] * DAY })
    card = nextCard(card, true, 0)
    expect(card.due).toBe(WAITS[2] * DAY)
    for (let i = 0; i < 9; i += 1) card = nextCard(card, true, 0)
    expect(card.box).toBe(WAITS.length - 1)
    expect(nextCard(card, false, 100)).toEqual({ box: 0, due: 100 })
    expect(isDue(undefined, 0)).toBe(true)
    expect(isDue({ box: 1, due: 5 }, 4)).toBe(false)
  })

  it('takes the cards that wait longest first and leaves out the ones for later', () => {
    const entries = Array.from({ length: 30 }, (_, i) => ({ id: `part-${i}` }))
    const cards = { 'part-3': { box: 1, due: 10 }, 'part-4': { box: 2, due: 999 } }
    const round = cardsToDo(entries, cards, 50, () => 0.4).map(({ id }) => id)
    expect(round).toHaveLength(ROUND)
    expect(round).toContain('part-3')
    expect(round).not.toContain('part-4')
  })

  it('knows no deck for a set that is gone', () => {
    const index = { byId: new Map(), innerDetails: new Map() }
    expect(deckFor('set-x', index, { marks: [], sets: [] })).toBeNull()
    expect(deckFor('marks', index, { marks: [], sets: [] }).entries).toEqual([])
  })
})

describe('A link to a part', () => {
  it('is read only when it is an id', () => {
    expect(decodeView('#v=2&show=femur-left').show).toBe('femur-left')
    expect(decodeView('#v=2&show=<b>').show).toBeUndefined()
    expect(decodeView('#v=2').show).toBeUndefined()
  })
})
