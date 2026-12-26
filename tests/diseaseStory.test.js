import { describe, expect, it } from 'vitest'
import { validateDiseases } from '../pipeline/models/validate.js'
import { buildIndex } from '../src/viewer/data.js'
import {
  STORY_COLOURS,
  parseStoryLink,
  piecesOf,
  planOf,
  readingTime,
  reliefOf,
  toldOf,
} from '../src/viewer/diseaseStory.js'

const part = (id, system, parent, more = {}) => ({
  id,
  name: id,
  system,
  parent,
  mesh: { node: id },
  ...more,
})
const group = (id, system, children, parent = null) => ({ id, name: id, system, parent, children })

export const index = buildIndex({
  systems: ['visceral', 'cardiovascular', 'regions', 'nervous', 'skeletal'].map((id) => ({ id })),
  structures: [
    group('respiratory-system', 'visceral', ['lungs']),
    group('lungs', 'visceral', ['left-lung', 'right-lung'], 'respiratory-system'),
    part('left-lung', 'visceral', 'lungs'),
    part('right-lung', 'visceral', 'lungs'),
    group('digestive-system', 'visceral', ['digestive-canal', 'liver']),
    group('digestive-canal', 'visceral', ['duodenum', 'jejunum'], 'digestive-system'),
    part('duodenum', 'visceral', 'digestive-canal'),
    part('jejunum', 'visceral', 'digestive-canal'),
    part('liver', 'visceral', 'digestive-system'),
    group('regions-of-human-body', 'regions', ['chest']),
    part('chest', 'regions', 'regions-of-human-body'),
    group(
      'peripheral-nervous-system',
      'nervous',
      Array.from({ length: 40 }, (_, i) => `nerve-${i}`),
    ),
    ...Array.from({ length: 40 }, (_, i) =>
      part(`nerve-${i}`, 'nervous', 'peripheral-nervous-system'),
    ),
    group('central-nervous-system', 'nervous', ['brain']),
    part('brain', 'nervous', 'central-nervous-system'),
  ],
})

/** A sentence with the parts it names, each found by its words. */
const says = (text, ...parts) => ({
  text,
  section: 'Introduction',
  parts: parts.map(([words, role, ...ids]) => ({ at: text.indexOf(words), words, ids, role })),
})
const step = (id, sentences, more = {}) => ({
  id,
  mbbs: { source: 'enwiki', sentences, ...more },
})

const tuberculosis = {
  id: 'Q1',
  group: 'infections',
  germs: [{ name: 'M. tuberculosis', kind: 'bacterium', form: 'rod', evidence: ['A rod.'] }],
  story: [
    step('entry', [says('Inhaled, it reaches the lungs.', ['lungs', 'target', 'lungs'])], {
      routes: [{ kind: 'air', words: 'Inhaled' }],
    }),
    step('spread', [says('From the lungs to the liver.', ['liver', 'target', 'liver'])], {
      ways: [{ kind: 'blood', words: 'From' }],
    }),
    step('harm', [
      says(
        'The skin and the liver suffer.',
        ['skin', 'target', 'regions-of-human-body'],
        ['liver', 'target', 'liver'],
      ),
    ]),
    step('treatment', [says('Treatment requires antibiotics.')]),
  ],
}

describe('the plan of a step', () => {
  it('marks only the parts that the sentences of the step name', () => {
    const entry = planOf(tuberculosis, 0, 'mbbs', index)
    expect(entry.marked).toEqual(['left-lung', 'right-lung'])
    expect(entry.routes).toEqual(['air'])
    expect(entry.movers).toEqual([{ kind: 'bacterium', form: 'rod' }])
    expect(entry.layers).toEqual(['skin', 'respiratory'])
    expect(entry.colour).toBe(STORY_COLOURS.infections)
  })

  it('goes on from the place the step before has reached, along the way it names', () => {
    const spread = planOf(tuberculosis, 1, 'mbbs', index)
    expect(spread.origin.map(({ key }) => key)).toEqual(['lungs'])
    expect(spread.ways).toEqual(['blood'])
    expect(spread.layers).toEqual(expect.arrayContaining(['arteries', 'veins', 'heart']))
    expect(spread.example).toBe(false)
  })

  it('turns what covers an organ to glass, and keeps germs only where they were told of', () => {
    const harm = planOf(tuberculosis, 2, 'mbbs', index)
    const glass = Object.fromEntries(harm.groups.map(({ key, glass: is }) => [key, is]))
    expect(glass).toEqual({ 'regions-of-human-body': true, liver: false })
    expect(harm.settled.map(({ key }) => key)).toEqual(['liver'])
  })

  it('lets treatment fade what the step before has shown', () => {
    const treatment = planOf(tuberculosis, 3, 'mbbs', index)
    expect(treatment.groups.every(({ role, was }) => role === 'healing' && was === 'harm')).toBe(
      true,
    )
    expect(treatment.relief).toBeGreaterThan(0)
    expect(planOf(tuberculosis, 2, 'mbbs', index).relief).toBeNull()
  })

  it('fades only as far as the sentences of the treatment go', () => {
    const relief = (text) => reliefOf({ sentences: [{ text }] })
    expect(relief('Most people can be treated and cured with antibiotics.')).toBe(0)
    expect(relief('In most cases, cholera can be successfully treated.')).toBeGreaterThan(0)
    expect(relief('Syphilis can be effectively treated with antibiotics.')).toBeGreaterThan(0)
    expect(relief('There is no cure for it.')).toBeGreaterThan(0.5)
    for (const text of [
      'If stomach cancer is treated early, it can be cured.',
      'Although none of the available medications can clear the infection, they can stop the virus.',
      'Heart failure can only be cured with a heart transplant, which is not done often.',
    ]) {
      expect(relief(text)).toBeGreaterThanOrEqual(0.3)
      expect(relief(text)).toBeLessThanOrEqual(0.6)
    }
    expect(relief('Treatment is with antibiotics.')).toBeLessThan(0.5)
  })

  it('leaves out a part that only explains where another one is', () => {
    const page = {
      ...tuberculosis,
      group: 'microbes',
      story: [
        step('harm', [
          says(
            'Ulcers of the duodenum (the first part of the small intestine).',
            ['duodenum', 'target', 'duodenum'],
            ['small intestine', 'place', 'jejunum'],
          ),
        ]),
      ],
    }
    const plan = planOf(page, 0, 'mbbs', index)
    expect(plan.marked).toEqual(['duodenum'])
    expect(plan.colour).toBe(STORY_COLOURS.infections)
  })

  it('keeps helpful microbes where they live, not in the organs they influence', () => {
    const page = {
      ...tuberculosis,
      group: 'microbes',
      germs: undefined,
      story: [
        step('home', [says('In the duodenum.', ['duodenum', 'start', 'duodenum'])]),
        step('help', [
          says(
            'The duodenum influences the brain.',
            ['duodenum', 'target', 'duodenum'],
            ['brain', 'target', 'brain'],
          ),
        ]),
        step('help', [says('They protect the host.')]),
      ],
    }
    const keys = (at) => planOf(page, at, 'mbbs', index).settled.map(({ key }) => key)
    expect(keys(1)).toEqual(['duodenum'])
    expect(keys(2)).toEqual(['duodenum'])
    expect(planOf(page, 2, 'mbbs', index).marked).toEqual(['duodenum'])
    expect(planOf(page, 0, 'mbbs', index).movers).toEqual([{ kind: 'grain' }])
  })

  it('takes a system of nerves for the road, not for the goal', () => {
    const rabies = {
      ...tuberculosis,
      story: [
        step('entry', [says('A bite.')], { routes: [{ kind: 'bite', words: 'bite' }] }),
        step(
          'spread',
          [
            says(
              'Along the nerves to the brain.',
              ['nerves', 'target', 'peripheral-nervous-system'],
              ['brain', 'target', 'brain'],
            ),
          ],
          { ways: [{ kind: 'nerves', words: 'nerves' }] },
        ),
      ],
    }
    expect(planOf(rabies, 0, 'mbbs', index).example).toBe(true)
    const spread = planOf(rabies, 1, 'mbbs', index)
    expect(spread.groups.find(({ road }) => road).key).toBe('peripheral-nervous-system')
    expect(spread.reached.map(({ key }) => key)).toEqual(['brain'])
    expect(spread.doors).toEqual([{ key: 'arm', mark: 'arm' }])
  })

  it('grows lumps for a solid tumour, not for a cancer that starts in a whole system', () => {
    const cancer = (id) => ({
      id: 'Q2',
      group: 'cancers',
      story: [step('start', [says('It starts there.', ['there', 'start', id])])],
    })
    expect(planOf(cancer('liver'), 0, 'mbbs', index).lumps).toBe(true)
    expect(planOf(cancer('peripheral-nervous-system'), 0, 'mbbs', index).lumps).toBe(false)
  })
})

describe('what a step does not say', () => {
  const cancer = (structures, ...story) => ({ id: 'Q2', group: 'cancers', structures, story })

  it('grows lumps only in the organ of the page', () => {
    const page = cancer(
      ['duodenum'],
      step('start', [
        says(
          'It starts in the duodenum, liver or gut.',
          ['duodenum', 'start', 'duodenum'],
          ['liver', 'start', 'liver'],
          ['gut', 'start', 'digestive-canal'],
        ),
      ]),
      step('spread', [says('It spreads to the brain.', ['brain', 'target', 'brain'])]),
    )
    const start = planOf(page, 0, 'mbbs', index)
    expect(start.first.flatMap(({ parts }) => parts)).toEqual(['duodenum'])
    expect(start.marked).not.toContain('jejunum')
    // The organ that the cells leave stays on screen.
    const spread = planOf(page, 1, 'mbbs', index)
    expect(spread.groups.map(({ key, role }) => [key, role])).toEqual([
      ['brain', 'target'],
      ['duodenum', 'start'],
    ])
  })

  it('keeps the picture of the steps before, or shows the organ of the page', () => {
    const start = step('start', [says('The liver swells.', ['liver', 'start', 'liver'])])
    const pain = step('harm', [says('There is sudden pain.')])
    const cure = step('treatment', [says('Treatment is surgery.')])
    const page = { id: 'Q3', group: 'heart', structures: ['liver'], story: [start, pain, cure] }
    const roles = (at, of = page) =>
      planOf(of, at, 'mbbs', index).groups.map(({ key, role }) => [key, role])
    expect(roles(1)).toEqual([['liver', 'start']])
    expect(roles(2)).toEqual([['liver', 'healing']])
    expect(planOf(page, 2, 'mbbs', index).groups[0].was).toBe('start')
    expect(roles(0, { ...page, story: [pain, cure] })).toEqual([['liver', 'named']])
  })
})

describe('the doors of the body', () => {
  const entry = (sentences, ...routes) =>
    planOf(
      {
        id: 'Q4',
        group: 'infections',
        story: [
          step('entry', sentences, { routes: routes.map(([kind, words]) => ({ kind, words })) }),
        ],
      },
      0,
      'mbbs',
      index,
    )
  const contact = ['contact', 'contact with']

  it('lets contact in where the sentence says', () => {
    const skin = says('Infection occurs by contact with the skin.')
    const eyes = says('They come into contact with the eyes.', ['eyes', 'start', 'eye'])
    expect(entry([eyes], contact).doors).toEqual([{ key: 'eye', mark: 'eye' }])
    expect(entry([eyes], contact).example).toBe(false)
    expect(entry([skin], contact).doors).toEqual([{ key: 'arm', mark: 'arm' }])
    const saliva = says('By contact with saliva (oral-oral).')
    expect(entry([saliva], contact).doors).toEqual([{ key: 'mouth', mark: 'mouth' }])
  })

  it('leaves the arm out when another way in is named', () => {
    const text = 'Through the air, or by contact with an infected person.'
    const { doors, example } = entry([says(text)], ['air', 'Through the air'], contact)
    expect(doors).toEqual([{ key: 'air', tube: 'air' }])
    expect(example).toBe(false)
    const only = entry([says('By contact with body fluids.')], contact)
    expect(only).toMatchObject({ doors: [{ key: 'arm', mark: 'arm' }], example: true })
  })

  it('gives a way only to the goals it leads to', () => {
    const spread = {
      id: 'Q5',
      group: 'infections',
      story: [
        step(
          'spread',
          [
            says('It reaches the liver.', ['liver', 'target', 'liver']),
            says('It is subsequently absorbed into the bloodstream.'),
            says('It reaches the brain.', ['brain', 'target', 'brain']),
          ],
          { ways: [{ kind: 'blood', words: 'bloodstream' }] },
        ),
      ],
    }
    const ways = planOf(spread, 0, 'mbbs', index).groups.map(({ key, ways: own }) => [key, own])
    expect(Object.fromEntries(ways)).toEqual({ liver: [], brain: ['blood'] })
  })
})

describe('the text of a step', () => {
  it('shows the full text where there is no Simple English one', () => {
    expect(toldOf(tuberculosis.story[0], 'basic').mode).toBe('mbbs')
    expect(toldOf(undefined, 'basic')).toBeNull()
  })

  it('cuts a sentence at the parts it names, and changes no word', () => {
    const sentence = tuberculosis.story[2].mbbs.sentences[0]
    const pieces = piecesOf(sentence)
    expect(pieces.map(({ text }) => text).join('')).toBe(sentence.text)
    expect(pieces.filter(({ ids }) => ids).map(({ text }) => text)).toEqual(['skin', 'liver'])
  })

  it('gives more time to longer steps', () => {
    const long = { sentences: [{ text: 'word '.repeat(60).trim() }] }
    expect(readingTime(long)).toBeGreaterThan(readingTime({ sentences: [{ text: 'Short.' }] }))
  })

  it('reads the step of a link', () => {
    expect(parseStoryLink('Q12204.2')).toEqual({ id: 'Q12204', step: 1 })
    expect(parseStoryLink('Q12204')).toEqual({ id: 'Q12204', step: 0 })
    expect(parseStoryLink('../x')).toBeNull()
  })
})

describe('checks of the published stories', () => {
  const source = {
    name: 'English Wikipedia',
    title: 'Tuberculosis',
    url: 'https://en.wikipedia.org/',
    authors: 'https://en.wikipedia.org/',
    licence: 'CC BY-SA 4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    revision: 1,
    revisionDate: '2026-12-23',
    importedAt: '2026-12-25',
  }
  const good = {
    ...tuberculosis,
    structures: ['lungs'],
    sources: { enwiki: source },
    sections: { overview: { mbbs: { source: 'enwiki', blocks: [{ type: 'p', text: 'x' }] } } },
  }
  const check = (page, steps = page.story.length) =>
    validateDiseases(
      { structures: [...index.byId.values()] },
      new Map([
        [
          'diseases/index.json',
          { groups: [{ id: 'infections' }], pages: [{ id: 'Q1', group: 'infections', steps }] },
        ],
        ['diseases/Q1.json', page],
      ]),
    ).join('\n')
  const changed = (change) => {
    const page = structuredClone(good)
    change(page)
    return check(page)
  }

  it('passes a complete story', () => {
    expect(check(good)).toBe('')
  })

  it('finds words that are not at their place, unknown roles and unknown parts', () => {
    expect(changed((page) => (page.story[0].mbbs.sentences[0].parts[0].at = 2))).toContain(
      'is not at 2',
    )
    expect(changed((page) => (page.story[0].mbbs.sentences[0].parts[0].role = 'x'))).toContain(
      'unknown role "x"',
    )
    expect(changed((page) => (page.story[0].mbbs.sentences[0].parts[0].ids = ['x']))).toContain(
      'structure "x" does not exist',
    )
  })

  it('finds a way or a statement that no sentence makes', () => {
    expect(changed((page) => (page.story[0].mbbs.routes[0].words = 'eaten'))).toContain(
      'no sentence says "eaten"',
    )
    const standing = [{ key: 'helpful', words: 'good', text: 'It is bad.' }]
    expect(changed((page) => (page.standing = standing))).toContain('no sentence says "good"')
  })

  it('finds a germ without a known form, a missing source and a wrong number of steps', () => {
    expect(changed((page) => (page.germs[0].form = 'star'))).toContain('unknown form "star"')
    expect(changed((page) => (page.story[1].mbbs.source = 'nowhere'))).toContain(
      'source is not listed',
    )
    expect(check(good, 2)).toContain('the list does not give its steps')
  })
})
