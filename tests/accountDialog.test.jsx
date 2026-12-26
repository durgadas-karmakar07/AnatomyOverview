import { describe, expect, it } from 'vitest'
import { renderToString } from 'react-dom/server'
import { useAccount } from '../src/account/store.js'
import AccountDialog from '../src/components/AccountDialog.jsx'
import { ANNA } from './fakeAccount.js'

const nobody = { account: null, state: 'saved', open: false, person: null }
const anna = { ...ANNA, photo: '', version: 1, checked: 1, last: {} }
/** Rendering to text reads the state the store began with. */
const render = (state, element) => {
  Object.assign(useAccount.getInitialState(), nobody, state)
  return renderToString(element).replace(/<!-- -->/g, '')
}
const words = (state) => render(state, <AccountDialog />).replace(/<[^>]*>/g, ' ')

describe('The window of the account', () => {
  it('offers to sign in, and says what for', () => {
    const text = words({})
    expect(text).toContain('Continue with Google')
    expect(text).toContain('Everything also works without one.')
    expect(text).not.toContain('Sign out')
    expect(words({ state: 'gone' })).toContain('was deleted on another device')
  })

  it('asks whose things these are before they go into an account', () => {
    const text = words({ person: ANNA })
    expect(text).toContain('Is this yours?')
    expect(text).toContain('Keep it out')
    expect(text).toContain('Add to my account')
  })

  it('tells whether everything is saved', () => {
    expect(words({ account: anna })).toContain('Everything is saved in your account.')
    const waiting = words({ account: anna, state: 'waiting' })
    expect(waiting).toContain('It is safe in this browser')
    expect(waiting).toContain('Try now')
    for (const text of [words({ account: anna }), waiting]) {
      expect(text).toContain('anna@example.com')
      expect(text).toContain('Delete my account')
    }
    const ended = words({ account: anna, state: 'ended' })
    expect(ended).toContain('Sign in again')
    expect(ended).toContain('What you saved as anna@example.com is safe in this browser.')
  })
})
