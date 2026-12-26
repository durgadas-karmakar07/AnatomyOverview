import { describe, expect, it } from 'vitest'
import { pageFor, titleFor } from '../src/lib/pages.js'

describe('pageFor', () => {
  it('shows Home at the root', () => {
    expect(pageFor({ pathname: '/', hash: '' })).toEqual({ page: 'home', redirect: null })
  })

  it('shows the atlas at /explore, with or without a view or trailing slash', () => {
    expect(pageFor({ pathname: '/explore', hash: '' }).page).toBe('explore')
    expect(pageFor({ pathname: '/explore/', hash: '' }).page).toBe('explore')
    expect(pageFor({ pathname: '/explore', hash: '#v=1&sel=femur-left' })).toEqual({
      page: 'explore',
      redirect: null,
    })
  })

  it('moves a view link made for the root to /explore', () => {
    expect(pageFor({ pathname: '/', hash: '#v=1&sel=femur-left' })).toEqual({
      page: 'explore',
      redirect: '/explore#v=1&sel=femur-left',
    })
  })

  it('knows every page and its title', () => {
    for (const page of ['study', 'library', 'about', 'credits', 'privacy', 'terms']) {
      expect(pageFor({ pathname: `/${page}`, hash: '' }).page).toBe(page)
      expect(titleFor(page)).toMatch(/ · AnatomyOverview$/)
    }
    expect(titleFor('home')).toBe('AnatomyOverview')
    expect(titleFor('notFound')).toContain('Page not found')
  })

  it('keeps Home for other hashes, and says so when an address is unknown', () => {
    expect(pageFor({ pathname: '/', hash: '#home-features' }).page).toBe('home')
    expect(pageFor({ pathname: '/nothing-here', hash: '' }).page).toBe('notFound')
  })
})
