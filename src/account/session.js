// Signing in and out, and when the browser and the account are made the same.
import { useSettings } from '../lib/settings.js'
import { useLibrary } from '../library/store.js'
import { useProgress } from '../study/progress.js'
import { keepAccount, loadAccount, useAccount } from './store.js'
import {
  AccountGone,
  NoRoom,
  enterAccount,
  here,
  isWaiting,
  leaveAccount,
  syncAccount,
} from './sync.js'

const SECOND = 1000
const MINUTE = 60 * SECOND
/** Changes are sent when nothing has changed for this time. */
const SOON = 3 * SECOND
/** The parts seen last change with every click and can wait longer. */
const LATER = 30 * SECOND
/** After a failure the next try comes after a minute, then after two, four and so on. */
const LONGEST = 32 * MINUTE

const ENDED = [
  'auth/id-token-expired',
  'auth/invalid-user-token',
  'auth/null-user',
  'auth/user-disabled',
  'auth/user-not-found',
  'auth/user-token-expired',
  'unauthenticated',
]
const PROBLEMS = {
  'auth/network-request-failed': 'offline',
  'auth/popup-blocked': 'blocked',
  'auth/unauthorized-domain': 'domain',
  'auth/user-mismatch': 'mismatch',
  'auth/web-storage-unsupported': 'cookies',
  'resource-exhausted': 'busy',
  'auth/too-many-requests': 'busy',
  unavailable: 'offline',
}
/** Somebody closed Google's window, or opened it a second time. */
const CLOSED = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled']

/** A short name for what went wrong; null when somebody only changed their mind. */
export function problemOf(error) {
  if (CLOSED.includes(error?.code)) return null
  if (error instanceof NoRoom) return 'room'
  if (PROBLEMS[error?.code]) return PROBLEMS[error.code]
  if (ENDED.includes(error?.code)) return 'ended'
  // A file or an answer that never came; Firestore has no better name for the second.
  if (globalThis.navigator?.onLine === false || error?.code === 'unknown') return 'offline'
  if (error instanceof TypeError && /fetch|import|load/i.test(error.message)) return 'offline'
  return 'other'
}

let connection = null

/** Loads the part that talks to Firebase, once; `withWindow` before Google's window opens. */
export function connect(withWindow = false) {
  connection ??= import('./firebase.js')
    .then(async (firebase) => {
      await firebase.start(withWindow)
      // Google's window was open, but nobody said what to do with what lies in this browser.
      if (firebase.whoIsIn() && !loadAccount()) await firebase.leave()
      return firebase
    })
    .catch((error) => {
      connection = null
      throw error
    })
  return connection
}

/** The same, with the person of this browser signed in there. */
async function connectAsMe(withWindow) {
  const firebase = await connect(withWindow)
  if (firebase.whoIsIn()?.uid === loadAccount()?.uid) return firebase
  throw Object.assign(new Error('Nobody is signed in'), { code: 'auth/null-user' })
}

const waits = {}
let pause = MINUTE

/** Sends what has changed after a while; every new change starts the wait again. */
function sendAfter(wait) {
  clearTimeout(waits[wait])
  waits[wait] = setTimeout(() => isWaiting() && syncNow(), wait)
}

async function run() {
  if (!loadAccount()) return
  if (isWaiting()) useAccount.setState({ state: 'saving' })
  try {
    await syncAccount(await connectAsMe())
    pause = MINUTE
    useAccount.setState({ state: 'saved' })
  } catch (error) {
    if (error instanceof AccountGone) {
      await leaveAccount(true)
      useAccount.setState({ state: 'gone' })
      await connect().then(({ leave }) => leave())
    } else if (ENDED.includes(error?.code)) {
      useAccount.setState({ state: 'ended' })
    } else {
      useAccount.setState({ state: 'waiting' })
      clearTimeout(waits.retry)
      waits.retry = setTimeout(syncNow, pause)
      pause = Math.min(pause * 2, LONGEST)
    }
  }
}

let running = null

/** Makes both sides the same now; never fails, and never runs twice at a time. */
export function syncNow() {
  running ??= run().finally(() => {
    running = null
  })
  return running
}

let started = false

/** From now on every change goes into the account, and what is new there comes here. */
export function startSync() {
  if (started) return
  started = true
  useLibrary.subscribe((state, before) => {
    const changed = Object.keys(state).filter((key) => state[key] !== before[key])
    if (changed.length) sendAfter(changed.every((key) => key === 'recent') ? LATER : SOON)
  })
  useProgress.subscribe(() => sendAfter(SOON))
  useSettings.subscribe(() => sendAfter(SOON))

  const look = () => {
    if (isWaiting() || Date.now() - (loadAccount()?.checked ?? 0) > MINUTE) syncNow()
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) look()
    else if (isWaiting()) syncNow()
  })
  window.addEventListener('online', look)
  look()
}

const NAMES = {
  marks: ['saved part', 'saved parts'],
  notes: ['note', 'notes'],
  scenes: ['saved view', 'saved views'],
  sets: ['study set', 'study sets'],
}

/** What somebody has made in this browser: "3 notes and 1 study set", or '' for nothing. */
export function whatLiesHere() {
  const { library, progress } = here()
  const words = Object.entries(NAMES)
    .map(([key, [one, many]]) => [Object.keys(library[key]).length, one, many])
    .filter(([number]) => number > 0)
    .map(([number, one, many]) => `${number} ${number === 1 ? one : many}`)
  const studied = [library.cards, progress.lessons, progress.quizzes]
  if (studied.some((each) => Object.keys(each).length)) words.push('study progress')
  return new Intl.ListFormat('en-GB').format(words)
}

/** Goes on with the account of `person`; for `add` see enterAccount. */
export async function enter(person, add) {
  try {
    await enterAccount(person, add)
  } catch (error) {
    await cancelSignIn()
    throw error
  }
  useAccount.setState({ person: null, state: 'saving' })
  startSync()
  await syncNow()
}

/**
 * Opens Google's window, straight from a click. When something lies in this browser that is not
 * of this account, the person has to say first what happens with it.
 */
export async function signIn() {
  const person = await (await connect(true)).openGoogle()
  const isNew = loadAccount()?.uid !== person.uid
  if (isNew && whatLiesHere()) useAccount.setState({ person, open: true })
  else await enter(person, true)
}

/** Somebody signed in with Google, but then closed the question. */
export async function cancelSignIn() {
  useAccount.setState({ person: null })
  await (await connect()).leave()
}

/** False when something is not in the account yet; `anyway` signs out all the same. */
export async function signOut(anyway = false) {
  if (!anyway) {
    await running
    await syncNow()
    if (isWaiting()) return false
  }
  await leaveAccount(false)
  // Without a connection Firebase's own files may be missing: then connect() does it next time.
  await connect().then(
    ({ leave }) => leave(),
    () => {},
  )
  return true
}

/** Deletes the account, straight from a click; `keep` leaves a copy in this browser. */
export async function deleteAccount(keep) {
  const firebase = await connectAsMe(true)
  await firebase.confirmPerson()
  try {
    await leaveAccount(keep, firebase.deleteAccount)
  } catch (error) {
    // Some of it may be gone already. As for a new account, the next sync sends everything.
    const account = loadAccount()
    if (account) keepAccount({ ...account, version: 0, last: {} })
    throw error
  }
}
