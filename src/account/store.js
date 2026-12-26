// Who is signed in in this browser, for every page. Small on purpose: signing in, syncing and
// Firebase itself are in files that are only loaded for people who use an account.
import { create } from 'zustand'
import { forgetSaved, keepSaved, loadSaved, onSavedElsewhere } from '../lib/saved.js'
import { HAS_ACCOUNTS } from './config.js'

const ACCOUNT_KEY = 'ao.account'

const text = (value) => (typeof value === 'string' ? value : '')
const count = (value) => (Number.isInteger(value) && value > 0 ? value : 0)
/** The photo only from where Google keeps them; anything else is left out. */
const photoOf = (value) => (/^https:\/\/lh3\.googleusercontent\.com\//.test(value) ? value : '')

/**
 * A saved account that makes sense, or null when nobody is signed in: the person, and what the
 * account held when this browser looked last, at the time `checked`: the number of its last
 * change (`version`) and the signatures of its documents (`last`, see docs.js).
 */
export const readAccount = (saved) =>
  text(saved?.uid)
    ? {
        uid: saved.uid,
        name: text(saved.name),
        email: text(saved.email),
        photo: photoOf(saved.photo),
        version: count(saved.version),
        checked: count(saved.checked),
        last: saved.last && typeof saved.last === 'object' ? saved.last : {},
      }
    : null

export const loadAccount = () => loadSaved(ACCOUNT_KEY, readAccount)

export const useAccount = create(() => ({
  account: loadAccount(),
  /**
   * How the account is doing: 'saved', 'saving', 'waiting' (for a connection, everything is safe
   * in this browser), 'ended' (Google asks to sign in again) or 'gone' (deleted on another
   * device).
   */
  state: 'saved',
  /** Whether the window of the account is open. */
  open: false,
  /** Signed in with Google, but still has to say what happens with what lies in this browser. */
  person: null,
}))

/** False when the browser has no room for it. */
export function keepAccount(saved) {
  const account = readAccount(saved)
  useAccount.setState({ account })
  return keepSaved(ACCOUNT_KEY, account)
}

export function forgetAccount() {
  useAccount.setState({ account: null })
  forgetSaved(ACCOUNT_KEY)
}

export const openAccount = () => useAccount.setState({ open: true })
export const closeAccount = () => useAccount.setState({ open: false, person: null })

const whenIdle = (work) =>
  window.requestIdleCallback ? requestIdleCallback(work, { timeout: 5000 }) : setTimeout(work, 1500)

/** Looks after the account while a page is open; does nothing as long as nobody signs in. */
export function startAccount() {
  if (!HAS_ACCOUNTS) return
  const start = () =>
    import('./session.js')
      .then(({ startSync }) => startSync())
      .catch((error) => console.info('The account is not up to date:', error.message))
  onSavedElsewhere(ACCOUNT_KEY, readAccount, (account) => {
    useAccount.setState({ account })
    if (account) start()
  })
  if (loadAccount()) whenIdle(start)
}
