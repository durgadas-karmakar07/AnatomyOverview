import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderToString } from 'react-dom/server'
import { useAccount } from '../src/account/store.js'
import { SiteHeader } from '../src/components/SiteFrame.jsx'
import Home from '../src/pages/Home.jsx'
import Library from '../src/pages/Library.jsx'
import Privacy from '../src/pages/Privacy.jsx'
import { ANNA } from './fakeAccount.js'

const { config } = vi.hoisted(() => ({ config: { HAS_ACCOUNTS: true, CONFIG: {} } }))
vi.mock('../src/account/config.js', () => ({
  get HAS_ACCOUNTS() {
    return config.HAS_ACCOUNTS
  },
  CONFIG: config.CONFIG,
}))

const nobody = { account: null, state: 'saved', open: false, person: null }
const anna = { ...ANNA, photo: '', version: 1, checked: 1, last: {} }
/** Rendering to text reads the state the store began with. */
const render = (state, element) => {
  Object.assign(useAccount.getInitialState(), nobody, state)
  return renderToString(element).replace(/<!-- -->/g, '')
}

describe('The account on the pages', () => {
  afterEach(() => {
    config.HAS_ACCOUNTS = true
  })

  it('stands in the bar: "Sign in", or whoever is signed in', () => {
    expect(render({}, <SiteHeader />)).toContain('Sign in</button>')
    const html = render({ account: anna }, <SiteHeader />)
    expect(html).toContain('aria-label="Your account"')
    expect(html).toContain('>A</span>')
    const photo = 'https://lh3.googleusercontent.com/a/x=s96-c'
    const withPhoto = render({ account: { ...anna, photo } }, <SiteHeader />)
    expect(withPhoto).toContain(`src="${photo}"`)
    expect(withPhoto).toContain('referrerPolicy="no-referrer"')
    const ended = render({ account: anna, state: 'ended' }, <SiteHeader />)
    expect(ended).toContain('aria-label="Your account: sign in again"')
  })

  it('is not mentioned where the site has no accounts', () => {
    config.HAS_ACCOUNTS = false
    expect(render({}, <SiteHeader />)).not.toContain('Sign in')
    expect(render({}, <Library />)).not.toContain('Sign in')
  })

  it('tells on the library page where everything is kept', () => {
    expect(render({}, <Library />)).toContain('they stay in this browser')
    const html = render({ account: anna }, <Library />)
    expect(html).toContain('the same on every device where you sign in')
    expect(html).toContain('kept in your account and in this browser')
  })

  it('tells before signing in what is stored, and where', () => {
    const html = render({}, <Privacy />)
    expect(html).toContain('If you sign in with Google')
    expect(html).toContain('As long as you do not sign in, they are not sent to us')
    expect(html).toContain('Mumbai, India')
    expect(render({}, <Home />)).toContain('Sign in if you want them on all your devices.')
    config.HAS_ACCOUNTS = false
    const without = render({}, <Privacy />)
    expect(without).toContain('They are not sent to us')
    expect(without).not.toContain('Google')
  })
})
