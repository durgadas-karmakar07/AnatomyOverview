// Stand-ins for the tests of the account: Firebase in memory, and browsers of their own.
import { vi } from 'vitest'

export const ANNA = {
  uid: 'anna',
  name: 'Anna',
  email: 'anna@example.com',
  photo: 'https://x.test/a.png',
}

/**
 * An account in memory with the functions of src/account/firebase.js. `between` runs once while
 * an answer is on its way, `failure` makes the next questions fail, `most` is how many changes
 * the rules let through in one go, and `popup` is the person who signs in in Google's window.
 */
export function memoryAccount() {
  const account = {
    version: 0,
    docs: {},
    reads: 0,
    writes: 0,
    between: null,
    failure: null,
    most: Infinity,
    popup: ANNA,
    present: null,
  }
  const reach = async () => {
    if (account.failure) throw account.failure
  }
  const pause = async () => {
    await reach()
    const work = account.between
    account.between = null
    await work?.()
  }
  return Object.assign(account, {
    start: async () => {},
    whoIsIn: () => account.present,
    async openGoogle() {
      await pause()
      account.present = account.popup
      return account.popup
    },
    confirmPerson: async () => pause(),
    async leave() {
      account.present = null
    },
    async deleteAccount() {
      // Half of it is gone when the connection breaks.
      const [first] = Object.keys(account.docs)
      delete account.docs[first]
      await pause()
      Object.assign(account, { docs: {}, version: 0, present: null })
    },
    async readVersion() {
      await reach()
      account.reads += 1
      return account.version
    },
    async readDocs() {
      const docs = structuredClone(account.docs)
      account.reads += Object.keys(docs).length
      await pause()
      return docs
    },
    async writeDocs(uid, version, changes) {
      await pause()
      if (version !== account.version) return null
      if (Object.keys(changes).length > account.most) {
        throw Object.assign(new Error('Refused'), { code: 'permission-denied' })
      }
      for (const [path, fields] of Object.entries(changes)) {
        if (fields) account.docs[path] = structuredClone(fields)
        else delete account.docs[path]
        account.writes += 1
      }
      account.version += 1
      return account.version
    },
  })
}

/** A browser with its own storage and its own copy of the site. */
export async function browser({ room = Infinity, firebase } = {}) {
  const saved = new Map()
  const listeners = []
  const window = {
    localStorage: {
      getItem: (key) => saved.get(key) ?? null,
      removeItem: (key) => saved.delete(key),
      setItem(key, value) {
        if (value.length > window.room) throw new Error('QuotaExceededError')
        saved.set(key, value)
      },
    },
    room,
    saved,
    addEventListener: (name, listener) => listeners.push([name, listener]),
    matchMedia: () => ({ matches: false }),
  }
  const document = {
    hidden: false,
    documentElement: { dataset: {} },
    querySelector: () => null,
    addEventListener: window.addEventListener,
  }
  const toFront = () => {
    vi.stubGlobal('window', window)
    vi.stubGlobal('document', document)
  }
  toFront()
  vi.resetModules()
  vi.doMock('../src/account/firebase.js', () => firebase ?? {})
  const [session, sync, store, { useLibrary }, { useProgress }, { useSettings }] =
    await Promise.all([
      import('../src/account/session.js'),
      import('../src/account/sync.js'),
      import('../src/account/store.js'),
      import('../src/library/store.js'),
      import('../src/study/progress.js'),
      import('../src/lib/settings.js'),
    ])
  const library = () => useLibrary.getState()
  return {
    ...session,
    ...sync,
    ...store,
    window,
    document,
    toFront,
    /** Something happens to the page: 'online', 'visibilitychange' and so on. */
    happens: (name) =>
      listeners.filter(([each]) => each === name).forEach(([, listen]) => listen({})),
    state: () => store.useAccount.getState(),
    library,
    progress: () => useProgress.getState(),
    settings: () => useSettings.getState(),
    notes: () =>
      Object.fromEntries(Object.entries(library().notes).map(([id, { text }]) => [id, text])),
  }
}
