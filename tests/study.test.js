import { describe, expect, it } from 'vitest'
import { SECTIONS } from '../src/study/catalogue.js'
import { JOURNEYS } from '../src/study/journeys.js'
import { lessonFor, lessonPlace, parseLesson, stepsIn } from '../src/study/lessons.js'
import { partsFor } from '../src/study/parts.js'
import { readProgress } from '../src/study/progress.js'
import {
  choicesFor,
  makeQuiz,
  poolOf,
  randomFrom,
  resultOf,
  shuffled,
  topicPool,
  topicView,
} from '../src/study/quiz.js'
import { QUIZZES } from '../src/study/quizzes.js'
import { buildIndex } from '../src/viewer/data.js'
import { LAYER_BY_ID } from '../src/viewer/layers.js'

const bone = (id, more = {}) => ({
  id,
  name: id.replace(/-(left|right)$/, '').replaceAll('-', ' '),
  system: 'skeletal',
  parent: 'skeletal-system',
  side: /-(left|right)$/.exec(id)?.[1] ?? null,
  mesh: { node: id },
  hasContent: true,
  wikidata: 'Q1',
  ...more,
})

const BONES = ['femur-left', 'femur-right', 'tibia-left', 'tibia-right', 'sacrum', 'patella-left']
const index = buildIndex({
  systems: [{ id: 'skeletal', models: {} }],
  structures: [
    { id: 'skeletal-system', name: 'Skeletal system', system: 'skeletal', children: BONES },
    ...BONES.map((id) => bone(id)),
    bone('femur-origin-left', { system: 'insertions', parent: 'femur-left', hasContent: false }),
  ],
})

describe('Lists of body parts', () => {
  it('reads parts, groups and patterns, and leaves out muscle attachments', () => {
    expect(partsFor(index, ['sacrum', 'nothing'])).toEqual(['sacrum'])
    expect(partsFor(index, ['skeletal-system'])).toHaveLength(6)
    expect(partsFor(index, ['femur-*'])).toEqual(['femur-left', 'femur-right'])
    expect(partsFor(index, ['skeletal-system'], 'left')).toEqual([
      'femur-left',
      'tibia-left',
      'patella-left',
    ])
  })
})

describe('Lessons', () => {
  it('has one place for every card and journey, with layers that exist', () => {
    const all = [...SECTIONS.flatMap(({ cards }) => cards), ...JOURNEYS]
    expect(new Set(all.map(({ id }) => id)).size).toBe(all.length)
    for (const { id, layers } of all) {
      expect(lessonFor(id).steps.length).toBeGreaterThan(0)
      expect(layers.every((layer) => LAYER_BY_ID.has(layer))).toBe(true)
    }
    expect(JOURNEYS.length).toBeGreaterThanOrEqual(12)
  })

  it('writes and reads the place in a lesson', () => {
    expect(lessonPlace('blood', 0)).toBe('blood')
    expect(parseLesson('blood.4')).toMatchObject({ lesson: { id: 'blood' }, step: 3 })
    expect(parseLesson('nothing')).toBeNull()
    expect(parseLesson('<b>')).toBeNull()
  })

  it('leaves out the steps a body has no part for', () => {
    const steps = stepsIn(lessonFor('leg-bones'), index)
    expect(steps.map(({ name }) => name)).toEqual(['femur', 'patella', 'tibia'])
    expect(steps[0].about.id).toBe('femur-left')
  })
})

describe('Quiz', () => {
  const pool = poolOf(index, ['skeleton'])
  const placeOf = ({ parts }) => [BONES.indexOf(parts[0]), 0, 0]

  it('asks for a thing once, whichever side it is on', () => {
    expect(pool.map(({ name }) => name).sort()).toEqual(['femur', 'patella', 'sacrum', 'tibia'])
    expect(pool.find(({ name }) => name === 'femur').parts).toEqual(['femur-left', 'femur-right'])
    expect(poolOf(index, [], ['sacrum']).map(({ id }) => id)).toEqual(['sacrum'])
  })

  it('offers four different names with the right one among them', () => {
    const choices = choicesFor(pool[0], pool, placeOf, randomFrom(3))
    expect(choices).toContain(pool[0])
    expect(new Set(choices.map(({ name }) => name)).size).toBe(4)
  })

  it('asks for a name when a part cannot be seen from outside', () => {
    const hidden = (entry) => entry.name !== 'sacrum'
    const quiz = makeQuiz({ pool, kind: 'find', placeOf, canSee: hidden, random: randomFrom(1) })
    expect(quiz).toHaveLength(4)
    for (const { kind, target, choices } of quiz) {
      expect(kind).toBe(target.name === 'sacrum' ? 'name' : 'find')
      expect(choices.length).toBe(kind === 'name' ? 4 : 0)
    }
  })

  it('mixes both kinds, and the same seed gives the same order', () => {
    const quiz = makeQuiz({ pool, placeOf, canSee: () => true, random: randomFrom(1) })
    expect(new Set(quiz.map(({ kind }) => kind))).toEqual(new Set(['find', 'name']))
    expect(shuffled(BONES, randomFrom(7))).toEqual(shuffled(BONES, randomFrom(7)))
  })

  it('counts the right answers and lists the missed ones', () => {
    const quiz = makeQuiz({ pool, placeOf, canSee: () => true, random: randomFrom(1) })
    const answers = quiz.map((_, i) => ({ right: i > 0 }))
    expect(resultOf(quiz, answers)).toMatchObject({ right: 3, total: 4, percent: 75 })
    expect(resultOf(quiz, answers).missed).toEqual([quiz[0].target])
  })

  it('asks for organs, not for their system, vessels or lymph nodes', () => {
    const part = (id, system, kind, layer, parent) =>
      bone(id, { system, kind, parent, regions: [], name: id.replaceAll('-', ' '), layer })
    const organs = buildIndex({
      systems: [
        { id: 'visceral', models: {} },
        { id: 'lymphoid', models: {} },
      ],
      structures: [
        {
          id: 'urinary-system',
          name: 'Urinary system',
          system: 'visceral',
          children: ['kidney-left', 'urinary-bladder'],
          hasContent: true,
        },
        part('kidney-left', 'visceral', 'organ', 'urinary', 'urinary-system'),
        part('urinary-bladder', 'visceral', 'organ', 'urinary', 'urinary-system'),
        part('spleen', 'lymphoid', 'organ', 'lymphatic'),
        part('parasternal-node', 'lymphoid', 'lymph', 'lymphatic'),
      ],
    })
    const topic = { layers: ['urinary', 'lymphatic'], frame: 'urinary-system', leaveOut: ['lymph'] }
    expect(topicPool(organs, topic).map(({ id }) => id)).toEqual([
      'kidney-left',
      'urinary-bladder',
      'spleen',
    ])
    expect(topicView(organs, topic)).toEqual({
      ids: ['kidney-left', 'urinary-bladder'],
      hidden: ['parasternal-node'],
    })
    expect(topicView(organs, { layers: ['urinary'] })).toEqual({ ids: [], hidden: [] })
  })

  it('only names layers that exist', () => {
    for (const { layers } of QUIZZES) {
      expect(layers.every((layer) => LAYER_BY_ID.has(layer))).toBe(true)
    }
  })
})

describe('Saved progress', () => {
  it('keeps what makes sense and drops the rest', () => {
    const saved = readProgress({
      lessons: { blood: [0, 2, 2, 'x', -1], '<b>': [1], food: 'all' },
      quizzes: { bones: { best: 300, last: 40, times: 2, missed: ['femur-left', 5] }, x: null },
    })
    expect(saved).toEqual({
      lessons: { blood: [0, 2] },
      quizzes: { bones: { best: 100, last: 40, times: 2, missed: ['femur-left'] } },
    })
    expect(readProgress(null)).toEqual({ lessons: {}, quizzes: {} })
  })
})
