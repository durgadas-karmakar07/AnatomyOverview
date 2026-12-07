import { describe, expect, it } from 'vitest'
import { renderToString } from 'react-dom/server'
import Home from '../src/pages/Home.jsx'

describe('Home page', () => {
  const html = renderToString(<Home />)

  it('has one main heading and leads to the atlas', () => {
    expect(html.match(/<h1/g)).toHaveLength(1)
    expect(html).toContain('href="/explore"')
    expect(html).toContain('Start exploring')
  })

  it('links the organs example to a view of the atlas', () => {
    expect(html).toMatch(/href="\/explore#v=1&amp;on=brain,/)
  })

  it('shows the medical disclaimer', () => {
    expect(html).toContain('For education only')
  })
})
