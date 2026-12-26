import { describe, expect, it } from 'vitest'
import { renderToString } from 'react-dom/server'
import App from '../src/App.jsx'
import SelectionDetails from '../src/components/SelectionDetails.jsx'
import { buildIndex } from '../src/viewer/data.js'
import { useViewer } from '../src/viewer/store.js'

describe('App shell', () => {
  const html = renderToString(<App />)

  it('shows the product name', () => {
    expect(html).toContain('AnatomyOverview')
  })

  it('has the layers, 3D view and details regions', () => {
    expect(html).toContain('aria-label="Layers"')
    expect(html).toContain('aria-label="3D view"')
    expect(html).toContain('aria-label="Details"')
  })

  it('has a switch between the man and the woman, with the man chosen', () => {
    const [, group] = html.match(/aria-label="Man or woman" class="glass[^>]*>(.*?)<\/div>/)
    const buttons = [...group.matchAll(/aria-pressed="(\w+)".*?(Man|Woman)<\/button>/g)]
    expect(buttons.map(([, pressed, label]) => [label, pressed])).toEqual([
      ['Man', 'true'],
      ['Woman', 'false'],
    ])
  })
})

describe('Where a part comes from', () => {
  const licenceUrl = 'https://creativecommons.org/licenses/by/4.0/'
  const part = (id, origin) => ({ id, name: id, system: 'visceral', mesh: { node: id }, origin })
  const index = buildIndex({
    sources: {
      hra: {
        name: 'Human Reference Atlas',
        url: 'https://x.test/',
        licence: 'CC BY 4.0',
        licenceUrl,
      },
    },
    systems: [{ id: 'visceral', models: {} }],
    structures: [part('uterus', 'scan'), part('spleen', 'fitted'), part('prostate')],
  })
  const details = (selectedId) => {
    // Rendering to text reads the state the store began with.
    Object.assign(useViewer.getInitialState(), { index, selectedId, selectedIds: [selectedId] })
    return renderToString(<SelectionDetails />).replace(/<!-- -->/g, '')
  }

  it('credits the scan, marks fitted parts as approximate, and adds nothing for the man', () => {
    expect(details('uterus')).toContain('From a real body: <a')
    expect(details('uterus')).toContain('href="https://x.test/"')
    expect(details('uterus')).toContain(licenceUrl)
    expect(details('spleen')).toContain('position and size are approximate')
    expect(details('prostate')).not.toMatch(/real body|approximate/)
  })
})
