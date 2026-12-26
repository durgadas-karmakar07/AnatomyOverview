// The only file that talks to Firebase: Google's sign-in, and the documents of an account with
// the paths of firestore.rules.
import { initializeApp } from 'firebase/app'
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  deleteUser,
  indexedDBLocalPersistence,
  initializeAuth,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  runTransaction,
  writeBatch,
} from 'firebase/firestore/lite'
import { CONFIG } from './config.js'
import { inPortions } from './docs.js'

const COLLECTIONS = ['notes', 'scenes', 'sets']
/** The rules open each of these by its name only, so they are asked for one by one. */
const SINGLES = ['state/marks', 'state/recent', 'state/cards', 'state/progress', 'state/settings']

const app = initializeApp(CONFIG)
const store = getFirestore(app)
let auth = null

/**
 * Finds out whether somebody is signed in from an earlier visit; has to run first. With
 * `withWindow` phones and Safari load what Google's window needs ahead of the click, since they
 * open no window later than that.
 */
export async function start(withWindow) {
  auth ??= initializeAuth(app, {
    persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    popupRedirectResolver: withWindow ? browserPopupRedirectResolver : undefined,
  })
  // Google's window speaks the language of the browser.
  auth.useDeviceLanguage()
  await auth.authStateReady()
}

const google = (options) => new GoogleAuthProvider().setCustomParameters(options)

/** All that is used of a Google account. */
const person = (user) => ({
  uid: user.uid,
  name: user.displayName,
  email: user.email,
  photo: user.photoURL,
})

export const whoIsIn = () => auth.currentUser && person(auth.currentUser)

/** Opens Google's window; has to be called straight from a click. */
export async function openGoogle() {
  // People who share a computer can always choose.
  const provider = google({ prompt: 'select_account' })
  const { user } = await signInWithPopup(auth, provider, browserPopupRedirectResolver)
  return person(user)
}

/** Asks once more who is there: Firebase deletes no account without that. From a click, too. */
export async function confirmPerson() {
  const user = auth.currentUser
  const provider = google({ login_hint: user.email })
  await reauthenticateWithPopup(user, provider, browserPopupRedirectResolver)
}

export const leave = () => signOut(auth)

const head = (uid) => doc(store, 'users', uid)
const versionIn = (found) => (found.exists() ? found.data().version : 0)

/** The number of the last change in the account; 0 when it holds nothing yet. */
export const readVersion = async (uid) => versionIn(await getDoc(head(uid)))

/** Everything in the account: { path: fields }. */
export async function readDocs(uid) {
  const lists = COLLECTIONS.map(async (name) => {
    const { docs } = await getDocs(collection(store, `users/${uid}/${name}`))
    return docs.map((each) => [`${name}/${each.id}`, each.data()])
  })
  const singles = SINGLES.map(async (path) => {
    const found = await getDoc(doc(store, `users/${uid}/${path}`))
    return found.exists() ? [[path, found.data()]] : []
  })
  return Object.fromEntries((await Promise.all([...lists, ...singles])).flat())
}

/**
 * Sends changes ({ path: fields, or null to delete }) on top of `version`. Returns the new
 * version, or null when another device was faster and has to be read first.
 */
export async function writeDocs(uid, version, changes) {
  try {
    return await runTransaction(store, async (transaction) => {
      if (versionIn(await transaction.get(head(uid))) !== version) return null
      for (const [path, fields] of Object.entries(changes)) {
        const place = doc(store, `users/${uid}/${path}`)
        if (fields) transaction.set(place, fields)
        else transaction.delete(place)
      }
      transaction.set(head(uid), { version: version + 1 })
      return version + 1
    })
  } catch (error) {
    // The rules refuse a version that another device has reached a moment before.
    if (error.code === 'permission-denied' && (await readVersion(uid)) !== version) return null
    throw error
  }
}

/** Deletes everything in the account, and the account itself. */
export async function deleteAccount() {
  const user = auth.currentUser
  const own = `users/${user.uid}`
  const places = Object.keys(await readDocs(user.uid)).map((path) => `${own}/${path}`)
  // The head goes last: without it, other devices know that the account is gone.
  await inPortions([...places, own], (portion) => {
    const batch = writeBatch(store)
    for (const place of portion) batch.delete(doc(store, place))
    return batch.commit()
  })
  await deleteUser(user)
}
