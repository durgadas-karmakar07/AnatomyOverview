import { describe, expect, it } from 'vitest'
import { renderToString } from 'react-dom/server'
import App from '../src/App.jsx'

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
})
