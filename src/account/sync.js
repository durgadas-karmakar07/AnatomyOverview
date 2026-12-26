// Makes this browser and the account the same. The browser always has its own copy, so the site
// works without a connection; what could not be sent waits here until it can. Every change in
// the account raises its version by one: a look at that number tells whether anything is new.
import { forgetSaved, keepSaved, loadSaved } from '../lib/saved.js'
import { loadSettings, useSettings } from '../lib/settings.js'
import { LIBRARY_KEY, mergeLibraries, readLibrary } from '../library/library.js'
import { useLibrary } from '../library/store.js'
import { PROGRESS_KEY, mergeProgress, readProgress, useProgress } from '../study/progress.js'
import { loadStudyMode, saveStudyMode } from '../viewer/content.js'
import { changesTo, fromDocs, inPortions, reconcile, signAll, toDocs } from './docs.js'
import { forgetAccount, keepAccount, loadAccount } from './store.js'

/** What lay in this browser before somebody signed in and kept it out of the account. */
const ASIDE_KEY = 'ao.aside'
/** Devices that change things at the same moment take turns; more tries than this is a fault. */
const TRIES = 5

/** The account was deleted on another device. */
export class AccountGone extends Error {}
/** The browser can't save any more. */
export class NoRoom extends Error {}
/** Somebody signed out while an answer was on its way. */
class SignedOut extends Error {}
/** Another device came in between: its changes have to be read first. */
class Behind extends Error {}

const some = (value) => Object.keys(value).length > 0
/** Whether the browser has thrown away what an account needs here. */
const isLost = () =>
  [LIBRARY_KEY, PROGRESS_KEY].some((key) => loadSaved(key, (saved) => saved === null))

/** What lies in this browser, read from where all open tabs save it. */
export const here = () => ({
  library: loadSaved(LIBRARY_KEY, readLibrary),
  progress: loadSaved(PROGRESS_KEY, readProgress),
  settings: { theme: loadSettings().theme, studyMode: loadStudyMode() },
})

/** Takes the place of what lies in this browser. Without settings they stay as they are. */
function putHere({ library, progress, settings }) {
  const now = here().settings
  const { theme, studyMode } = settings ?? now
  useLibrary.getState().replaceLibrary(library)
  useProgress.getState().replaceProgress(progress)
  if (theme !== now.theme) useSettings.getState().change('theme', theme)
  if (studyMode !== now.studyMode) {
    saveStudyMode(studyMode)
    // An open atlas shows it at once.
    import('../viewer/store.js').then(({ useViewer }) =>
      useViewer.getState().setStudyMode(studyMode),
    )
  }
  // What did not fit here would look like something that was deleted here.
  const wanted = toDocs({ library, progress, settings: { theme, studyMode } })
  if (some(changesTo(wanted, signAll(toDocs(here()))))) throw new NoRoom('No room to save')
}

/** Whether this browser holds anything the account does not have yet. */
export const isWaiting = () => {
  const account = loadAccount()
  return account !== null && some(changesTo(toDocs(here()), account.last))
}

/** Reads what is new, then sends what is new. */
async function round(backend, account) {
  const { uid } = account
  let { version, last } = account
  const remember = () => {
    const kept = keepAccount({ ...account, version, last, checked: Date.now() })
    if (!kept) throw new NoRoom('No room to save')
  }
  const answerTo = async (question) => {
    const answer = await question
    if (loadAccount()?.uid !== uid) throw new SignedOut()
    return answer
  }

  const found = await answerTo(backend.readVersion(uid))
  if (found === 0 && version > 0) throw new AccountGone('The account was deleted')
  if (isLost()) {
    // Nothing was deleted by hand: everything comes back from the account.
    version = 0
    last = {}
  }
  if (found !== version) {
    const theirs = await answerTo(backend.readDocs(uid))
    // Read after the waiting: something may have been written here in the meantime.
    const mine = toDocs(here())
    const both = reconcile(mine, theirs, last)
    if (some(changesTo(both, signAll(mine)))) putHere(fromDocs(both))
    version = found
    last = signAll(theirs)
  }
  remember()

  await inPortions(Object.entries(changesTo(toDocs(here()), last)), async (portion) => {
    const changes = Object.fromEntries(portion)
    const sent = await answerTo(backend.writeDocs(uid, version, changes))
    if (sent === null) throw new Behind()
    version = sent
    last = Object.fromEntries(
      Object.entries({ ...last, ...signAll(changes) }).filter(([, signature]) => signature),
    )
    remember()
  })
}

/** One tab at a time, so that two never send the same. */
const alone = async (work) =>
  globalThis.navigator?.locks ? navigator.locks.request('ao.account', work) : work()

/** Makes both sides the same. Nothing happens when nobody is signed in. */
export const syncAccount = (backend) =>
  alone(async () => {
    for (let i = 0; i < TRIES; i += 1) {
      const account = loadAccount()
      if (!account) return
      try {
        await round(backend, account)
        return
      } catch (error) {
        if (error instanceof SignedOut) return
        if (!(error instanceof Behind)) throw error
      }
    }
    throw new Error('The account changes too fast')
  })

const readAside = (saved) => ({
  library: readLibrary(saved?.library),
  progress: readProgress(saved?.progress),
})
const join = (a, b) => ({
  library: mergeLibraries(a.library, b.library),
  progress: mergeProgress(a.progress, b.progress),
})

/**
 * Somebody signed in. What lies in this browser goes into the account with the next sync
 * (`add`), or is put aside until they sign out.
 */
export const enterAccount = (person, add) =>
  alone(() => {
    const known = loadAccount()
    if (known?.uid === person.uid) {
      keepAccount({ ...known, ...person })
      return
    }
    const mine = here()
    if (!add && !keepSaved(ASIDE_KEY, join(mine, loadSaved(ASIDE_KEY, readAside)))) {
      throw new NoRoom('No room to save')
    }
    forgetAccount()
    putHere(add ? mine : fromDocs({}))
    if (!keepAccount(person)) throw new NoRoom('No room to save')
  })

/**
 * Nobody is signed in any more: this browser holds again what it held before, and with `keep`
 * also a copy of the account. `first` is work that no sync may come between.
 */
export const leaveAccount = (keep, first) =>
  alone(async () => {
    await first?.()
    // This comes before anything is taken away here, or it would be deleted in the account, too.
    forgetAccount()
    const aside = loadSaved(ASIDE_KEY, readAside)
    putHere(keep ? join(here(), aside) : aside)
    forgetSaved(ASIDE_KEY)
  })
