import { describe, expect, it } from 'vitest'
import {
  decodeEntities,
  extractSections,
  readExtract,
  sectionForHeading,
  tidy,
} from '../pipeline/content/extract.js'
import {
  buildContent,
  chooseArticle,
  factsQuery,
  generalName,
  rankByViews,
  sameName,
  totalViews,
} from '../pipeline/content/import.js'
import {
  applyWikidata,
  isAttachmentArea,
  kindFromClasses,
  matchStructures,
  nameVariants,
  pickItem,
  synonymsFor,
} from '../pipeline/content/wikidata.js'
import { articleTitle, chunks, qid, userAgent } from '../pipeline/content/wikimedia.js'

// Placeholder text only: the tests check structure, not anatomy.
const ARTICLE = `<p>The <b>alpha</b> (<span></span>; <abbr title="plural">pl.</abbr>: <b>alphas</b> <span></span>), or <b>first</b> &amp; only.
</p><p>Second lead paragraph.</p>

<h2 data-mw-anchor="Structure">Structure</h2>
<p>Structure text.</p>
<h3>Upper part</h3>
<p>Upper text.</p>
<ul><li>Item one</li><li>Item two<ul><li>Nested item</li></ul></li></ul>
<h3>Blood supply</h3>
<p>Supply text.</p>
<h3>Empty part</h3>
<h3>Development</h3>
<p>Development text.</p>
<h2>Function</h2>
<p>Function text.</p>
<h3>Table only</h3>
<h2>Clinical significance</h2>
<h3>Fractures</h3>
<p>Clinical text.</p>
<h2>Other animals</h2>
<p>Animal text.</p>
<h3>Function</h3>
<p>Animal function text.</p>
<h2>References</h2>
<ul><li>Reference</li></ul>`

describe('article text', () => {
  it('keeps the words and repairs only spacing and empty brackets', () => {
    expect(tidy('The alpha (; pl.: alphas ), or first')).toBe('The alpha (pl.: alphas), or first')
    expect(tidy('word ( ) and  more ,')).toBe('word and more,')
    expect(tidy('has been kept.[40] Next [citation needed] part')).toBe('has been kept. Next part')
    expect(decodeEntities('a &amp; b &#8211; c &#x2014; d&nbsp;e')).toBe('a & b – c — d e')
  })

  it('maps headings to panel sections', () => {
    expect(sectionForHeading('Structure')).toBe('structure')
    expect(sectionForHeading('Blood supply')).toBe('bloodSupply')
    expect(sectionForHeading('Innervation')).toBe('nerveSupply')
    expect(sectionForHeading('Lymphatic drainage')).toBe('lymphaticDrainage')
    expect(sectionForHeading('Clinical significance')).toBe('clinical')
    expect(sectionForHeading('Ossification')).toBe('development')
    expect(sectionForHeading('Function')).toBe('function')
    expect(sectionForHeading('Upper part')).toBeNull()
    expect(sectionForHeading('History')).toBeNull()
  })

  it('reads paragraphs, headings and lists', () => {
    const tokens = readExtract(ARTICLE)
    expect(tokens[0]).toEqual({ type: 'p', text: 'The alpha (pl.: alphas), or first & only.' })
    expect(tokens.find((t) => t.type === 'list')).toEqual({
      type: 'list',
      items: ['Item one', 'Item two', 'Nested item'],
    })
  })

  it('groups the text into sections and leaves out the rest', () => {
    const { sections, skipped } = extractSections(ARTICLE)
    expect(Object.keys(sections)).toEqual([
      'overview',
      'structure',
      'bloodSupply',
      'development',
      'function',
      'clinical',
    ])
    expect(sections.overview.heading).toBeNull()
    expect(sections.overview.blocks).toHaveLength(2)
    expect(sections.structure.heading).toBe('Structure')
    expect(sections.structure.blocks.map((b) => b.type)).toEqual(['p', 'h', 'p', 'list'])
    expect(sections.structure.blocks[1]).toEqual({ type: 'h', text: 'Upper part' })
    expect(sections.bloodSupply.blocks).toEqual([{ type: 'p', text: 'Supply text.' }])
    // A subheading with nothing under it is dropped.
    expect(JSON.stringify(sections)).not.toContain('Empty part')
    expect(JSON.stringify(sections)).not.toContain('Table only')
    // "Function" under "Other animals" stays out with its parent.
    expect(JSON.stringify(sections)).not.toContain('Animal')
    expect(sections.clinical.blocks[0]).toEqual({ type: 'h', text: 'Fractures' })
    expect(skipped).toEqual(['Other animals', 'References'])
  })
})

const ITEM = (id) => `Q${id}`

describe('Wikidata mapping', () => {
  const structures = [
    { id: 'alpha-left', name: 'Alpha', ta2: '1', side: 'left' },
    { id: 'alpha-right', name: 'Alpha', ta2: '1', side: 'right' },
    { id: 'beta', name: 'Beta', ta2: '2' },
    { id: 'gammas', name: 'Gammas' },
    { id: 'delta', name: '(Delta)' },
    { id: 'epsilon', name: 'Epsilon' },
    { id: 'alpha-origin', name: 'Alpha muscle (origin)', system: 'insertions' },
  ]
  const ta2Items = new Map([
    ['1', new Set([ITEM(1)])],
    ['2', new Set([ITEM(20), ITEM(21)])],
  ])
  const nameItems = new Map([
    ['gammas', { label: new Set([ITEM(30), ITEM(31)]), alias: new Set() }],
    ['delta', { label: new Set(), alias: new Set([ITEM(4)]) }],
  ])
  const labels = new Map([
    [ITEM(20), 'beta'],
    [ITEM(21), 'human beta'],
    [ITEM(30), 'gamma'],
    [ITEM(31), 'other'],
  ])

  it('spells names the way Wikidata labels them', () => {
    expect(nameVariants('(Left ventricle)')).toEqual(
      expect.arrayContaining(['(Left ventricle)', 'Left ventricle', 'left ventricle']),
    )
  })

  it('skips muscle attachment areas', () => {
    expect(isAttachmentArea({ name: 'Alpha muscle (insertion)', system: 'muscular' })).toBe(true)
    expect(isAttachmentArea({ name: 'Alpha', system: 'skeletal' })).toBe(false)
  })

  it('prefers the human item, then the item with the same name', () => {
    expect(pickItem('Beta', [ITEM(20), ITEM(21)], labels)).toBe(ITEM(21))
    expect(pickItem('Gammas', [ITEM(30), ITEM(31)], labels)).toBe(ITEM(30))
    expect(pickItem('Zeta', [ITEM(30), ITEM(31)], labels)).toBeNull()
  })

  it('matches by TA2 number, then by unique label, then by unique alias', () => {
    const { matches, review, attachmentAreas } = matchStructures(
      structures,
      ta2Items,
      nameItems,
      labels,
    )
    expect(matches.get('alpha-left')).toEqual({ qid: ITEM(1), via: 'ta2' })
    expect(matches.get('alpha-right').qid).toBe(ITEM(1))
    expect(matches.get('beta')).toMatchObject({ qid: ITEM(21), via: 'ta2-label' })
    expect(matches.get('gammas')).toMatchObject({ qid: ITEM(30), via: 'label' })
    expect(matches.get('delta')).toEqual({ qid: ITEM(4), via: 'alias' })
    expect(matches.has('epsilon')).toBe(false)
    expect([...review.unmatched]).toEqual(['Epsilon'])
    expect(attachmentAreas).toBe(1)
  })

  it('leaves several equal candidates for review', () => {
    const { matches, review } = matchStructures(structures, ta2Items, nameItems)
    expect(matches.has('beta')).toBe(false)
    expect(review.ambiguousTa2.get('Beta').items).toEqual([ITEM(20), ITEM(21)])
    expect(review.ambiguousName.get('Gammas')).toEqual([ITEM(30), ITEM(31)])
  })

  it('keeps synonyms that are new, once per spelling', () => {
    const structure = { name: 'Alpha', latin: 'Alphum' }
    const others = new Map([['beta', new Set([ITEM(2)])]])
    expect(
      synonymsFor(
        structure,
        ITEM(1),
        ['alpha', 'first one', 'First-one', 'alphum', 'beta', '123', 'primary'],
        others,
      ),
    ).toEqual(['first one', 'primary'])
  })

  it('suggests a kind from the head word of class names', () => {
    expect(kindFromClasses(['long bone'])).toBe('bone')
    expect(kindFromClasses(['ligament of knee joint'])).toBe('ligament')
    expect(kindFromClasses(['synovial bursa', 'cranial nerve nucleus'])).toBeNull()
  })

  it('writes ids, FMA and synonyms and replaces old values', () => {
    const index = {
      sources: {},
      structures: [
        { id: 'alpha-left', name: 'Alpha', wikidata: 'Q9', synonyms: ['old'] },
        { id: 'epsilon', name: 'Epsilon', wikidata: 'Q8' },
      ],
    }
    const matches = new Map([['alpha-left', { qid: ITEM(1), via: 'ta2' }]])
    const details = new Map([[ITEM(1), { label: 'alpha bone', fma: ['77'] }]])
    const aliases = new Map([[ITEM(1), ['first one']]])
    const out = applyWikidata(index, matches, details, aliases, { name: 'Wikidata' })
    expect(out.structures[0]).toEqual({
      id: 'alpha-left',
      name: 'Alpha',
      wikidata: ITEM(1),
      fma: '77',
      synonyms: ['alpha bone', 'first one'],
    })
    expect(out.structures[1]).toEqual({ id: 'epsilon', name: 'Epsilon' })
    expect(out.sources.wikidata.name).toBe('Wikidata')
  })
})

describe('choosing the article', () => {
  const resolved = new Map([
    ['Alpha', { title: 'Alpha', item: 'Q1', daily: {} }],
    ['Human beta', { title: 'Beta', item: 'Q20', daily: {} }],
    ['Beta', { title: 'Beta', item: 'Q20', daily: {} }],
    ['Gamma part', { title: 'Gamma', item: 'Q30', daily: {} }],
    ['Deltas', { title: 'Deltas', item: 'Q40', daily: {} }],
  ])

  it('reads the general name of a human item', () => {
    expect(generalName('human heart')).toBe('heart')
    expect(generalName('heart')).toBeNull()
    expect(sameName('Lungs', 'lung')).toBe(true)
    expect(sameName('Pharynx', 'nasopharynx')).toBe(false)
  })

  it('takes the article about the item itself', () => {
    expect(chooseArticle('Q1', 'alpha', ['Alpha'], resolved)).toMatchObject({
      title: 'Alpha',
      basis: 'own',
    })
  })

  it('lets a human item use the article of the general item', () => {
    // Own article only redirects to the general one.
    expect(chooseArticle('Q2', 'human beta', ['Human beta'], resolved)).toMatchObject({
      title: 'Beta',
      basis: 'general',
    })
    // No own article: the general name is tried.
    expect(chooseArticle('Q4', 'human delta', ['Deltas'], resolved)).toMatchObject({
      title: 'Deltas',
      basis: 'general',
    })
  })

  it('does not take a redirect to a wider subject', () => {
    expect(chooseArticle('Q3', 'gamma part', ['Gamma part'], resolved)).toBeNull()
    expect(chooseArticle('Q5', 'epsilon', ['Missing'], resolved)).toBeNull()
  })
})

describe('content files', () => {
  const page = (title, revid) => ({
    title,
    revisions: [{ revid, timestamp: '2026-11-05T01:57:35Z' }],
  })

  it('stores each section with its source, revision and licence', () => {
    const idsOf = new Map([
      [
        'Q1',
        [
          { id: 'alpha-left', name: 'Alpha' },
          { id: 'alpha-right', name: 'Alpha' },
        ],
      ],
      ['Q5', [{ id: 'beta-artery', name: 'Beta artery' }]],
    ])
    const content = buildContent({
      id: 'Q1',
      structures: idsOf.get('Q1'),
      articles: {
        enwiki: {
          page: page('Alpha bone', 11),
          sections: {
            clinical: { heading: 'Clinical significance', blocks: [{ type: 'p', text: 'C.' }] },
            overview: { heading: null, blocks: [{ type: 'p', text: 'O.' }] },
          },
        },
        simplewiki: {
          page: page('Alpha', 22),
          sections: { overview: { heading: null, blocks: [{ type: 'p', text: 'S.' }] } },
        },
      },
      facts: {
        arterialSupply: [{ wikidata: 'Q5', label: 'beta artery' }],
        nerveSupply: [{ wikidata: 'Q6', label: 'gamma nerve' }],
      },
      revision: 33,
      idsOf,
      importedAt: '2026-12-11',
    })
    expect(content.id).toBe('Q1')
    expect(content.structures).toEqual(['alpha-left', 'alpha-right'])
    expect(Object.keys(content.sections)).toEqual(['overview', 'clinical'])
    expect(content.sections.overview.mbbs).toEqual({
      source: 'enwiki',
      heading: null,
      blocks: [{ type: 'p', text: 'O.' }],
    })
    expect(content.sections.overview.basic.source).toBe('simplewiki')
    expect(content.sources.enwiki).toMatchObject({
      name: 'English Wikipedia',
      title: 'Alpha bone',
      url: 'https://en.wikipedia.org/w/index.php?title=Alpha_bone&oldid=11',
      authors: 'https://en.wikipedia.org/w/index.php?title=Alpha_bone&action=history',
      licence: 'CC BY-SA 4.0',
      revision: 11,
      importedAt: '2026-12-11',
    })
    expect(content.sources.wikidata).toMatchObject({ licence: 'CC0 1.0', revision: 33 })
    expect(content.facts.arterialSupply.items).toEqual([
      { wikidata: 'Q5', name: 'Beta artery', ids: ['beta-artery'] },
    ])
    expect(content.facts.nerveSupply.items).toEqual([{ wikidata: 'Q6', name: 'gamma nerve' }])
  })

  it('ranks by views and adds up daily views', () => {
    expect(
      rankByViews(
        new Map([
          ['Q2', 5],
          ['Q10', 9],
          ['Q1', 5],
        ]),
      ),
    ).toEqual(['Q10', 'Q1', 'Q2'])
    expect(totalViews({ '2026-10-02': 4, '2026-10-01': null, '2026-10-03': 6 })).toEqual({
      views: 10,
      from: '2026-10-01',
      to: '2026-10-03',
    })
    expect(totalViews(undefined)).toEqual({ views: 0, from: null, to: null })
  })

  it('asks Wikidata for the listed facts only', () => {
    const query = factsQuery(['Q1', 'Q2'])
    expect(query).toContain('wd:Q1 wd:Q2')
    expect(query).toContain('("arterialSupply" wdt:P2286)')
    expect(query).toContain('("nerveSupply" wdt:P3189)')
  })
})

describe('Wikimedia client helpers', () => {
  it('reads ids and titles from URLs', () => {
    expect(qid('http://www.wikidata.org/entity/Q176503')).toBe('Q176503')
    expect(articleTitle('https://en.wikipedia.org/wiki/Human_heart')).toBe('Human heart')
    expect(articleTitle('https://en.wikipedia.org/wiki/Ventricle_%28heart%29')).toBe(
      'Ventricle (heart)',
    )
    expect(chunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
  })

  it('names a contact in the User-Agent only when given', () => {
    expect(userAgent()).toMatch(/^anatomy-content-import\/1\.0 \(open-source/)
    expect(userAgent('https://example.org/tool')).toMatch(
      /^anatomy-content-import\/1\.0 \(https:\/\/example\.org\/tool; open-source/,
    )
  })
})
