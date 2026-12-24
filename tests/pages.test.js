import { describe, expect, it } from 'vitest'
import { pageFor } from '../src/lib/pages.js'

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

  it('keeps Home for other hashes, and says so when an address is unknown', () => {
    expect(pageFor({ pathname: '/', hash: '#home-features' }).page).toBe('home')
    expect(pageFor({ pathname: '/about', hash: '' }).page).toBe('notFound')
  })
})
