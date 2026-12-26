import { describe, expect, it } from 'vitest'
import { renderToString } from 'react-dom/server'
import { DiseaseStanding } from '../src/components/DiseaseFacts.jsx'
import DiseasePlayer from '../src/components/DiseasePlayer.jsx'
import { buildIndex } from '../src/viewer/data.js'
import { planOf } from '../src/viewer/diseaseStory.js'
import { useViewer } from '../src/viewer/store.js'

const index = buildIndex({
  systems: [{ id: 'visceral' }],
  structures: [{ id: 'lung', name: 'Lung', system: 'visceral', parent: null, mesh: {} }],
})
const source = {
  name: 'English Wikipedia',
  title: 'Test',
  url: 'https://x.test/',
  authors: 'https://x.test/authors',
  licence: 'CC BY-SA 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
}
const step = (id) => ({
  id,
  mbbs: {
    source: 'enwiki',
    sentences: [
      {
        text: 'It reaches the lung and the uterus.',
        section: 's',
        parts: [
          { at: 15, words: 'lung', ids: ['lung'], role: 'target' },
          { at: 28, words: 'uterus', ids: ['uterus'], role: 'target' },
        ],
      },
    ],
  },
})
const page = {
  id: 'Q1',
  name: 'Test',
  group: 'infections',
  story: [step('entry'), step('harm')],
  sources: { enwiki: source },
}
const render = (element) => renderToString(element).replace(/<!-- -->/g, '')
const player = (state = {}) => {
  // Rendering to text reads the state the store began with.
  Object.assign(useViewer.getInitialState(), {
    index,
    diseasePage: page,
    diseaseStep: 0,
    diseasePlan: planOf(page, 0, 'mbbs', index),
    studyMode: 'mbbs',
    ...state,
  })
  return render(<DiseasePlayer />)
}

describe('the player of a disease story', () => {
  it('names its steps and controls for screen readers', () => {
    const html = player()
    expect(html).toContain('aria-label="Test, step by step"')
    expect(html).toMatch(/aria-current="step" aria-label="Step 1 of 2: [^"]+"/)
    expect(html).toContain('aria-label="Previous step" title="Previous step" disabled=""')
    expect(html).toContain('aria-label="Play"')
    expect(player({ diseasePlaying: true })).toContain('aria-label="Pause"')
  })

  it('links the parts this body has, and leaves the others as text', () => {
    const html = player()
    expect(html).toMatch(/<button[^>]*title="Show in 3D"[^>]*>lung<\/button>/)
    expect(html).not.toMatch(/>uterus<\/button>/)
    expect(html.replace(/<[^>]+>/g, '')).toContain('It reaches the lung and the uterus.')
  })

  it('credits the article and says that the picture is a drawing', () => {
    const html = player()
    expect(html).toContain(`href="${source.url}"`)
    expect(html).toContain(`href="${source.licenceUrl}"`)
    expect(html).toContain('not to scale')
    expect(html).not.toContain('No Basic text')
    expect(player({ studyMode: 'basic' })).toContain('No Basic text for this step yet')
  })

  it('stays away from a page without a story', () => {
    expect(player({ diseasePage: { ...page, story: undefined }, diseasePlan: null })).toBe('')
  })
})

describe('whether a microbe helps or harms', () => {
  it('shows the sentence that says so with every badge', () => {
    const standing = [
      { key: 'helpful', words: 'protects', text: 'It protects the host.' },
      { key: 'unknown', words: 'x', text: 'x' },
    ]
    const html = render(<DiseaseStanding standing={standing} source={source} />)
    expect(html).toContain('Helpful')
    expect(html).toContain('>protects</strong> the host.')
    expect(html).toContain(source.licenceUrl)
    expect(render(<DiseaseStanding source={source} />)).toBe('')
  })
})
