import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ANNA, browser, memoryAccount } from './fakeAccount.js'

const SECOND = 1000
const MINUTE = 60 * SECOND
const failing = (code) => Object.assign(new Error(code), { code })
const BORIS = { uid: 'boris', name: 'Boris', email: 'boris@example.com', photo: '' }

describe('Signing in and out', () => {
  let account
  let page

  beforeEach(async () => {
    vi.useFakeTimers()
    account = memoryAccount()
    page = await browser({ firebase: account })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('asks nothing when the browser holds nothing', async () => {
    page.library().sawPart('heart')
    await page.signIn()
    expect(page.state()).toMatchObject({ account: { uid: 'anna' }, person: null, state: 'saved' })
    expect(account.docs['state/recent']).toEqual({ recent: ['heart'] })
  })

  it('asks what happens with what lies here, and does it', async () => {
    page.library().setNote('heart', 'Four chambers')
    page.library().toggleMark('heart')
    page.library().toggleMark('femur')
    page.progress().sawStep('blood', 1)
    expect(page.whatLiesHere()).toBe('2 saved parts, 1 note and study progress')
    await page.signIn()
    expect(page.state()).toMatchObject({ account: null, person: ANNA, open: true })
    expect(account.docs).toEqual({})
    await page.enter(ANNA, true)
    expect(page.state()).toMatchObject({ account: { uid: 'anna' }, person: null, state: 'saved' })
    expect(account.docs['notes/heart'].text).toBe('Four chambers')

    // The next person at this computer keeps it out, and gets an empty library.
    await page.signOut()
    page.library().setNote('femur', 'not for Boris')
    account.popup = BORIS
    Object.assign(account, { docs: {}, version: 0 })
    await page.signIn()
    await page.enter(BORIS, false)
    expect(page.notes()).toEqual({})
    expect(Object.keys(account.docs)).toEqual(['state/settings'])
    await page.signOut()
    expect(page.notes()).toEqual({ femur: 'not for Boris' })
  })

  it('is undone when somebody closes the question', async () => {
    page.library().setNote('heart', 'Four chambers')
    await page.signIn()
    await page.cancelSignIn()
    expect(page.state()).toMatchObject({ account: null, person: null })
    expect(account.present).toBe(null)
    expect(page.notes()).toEqual({ heart: 'Four chambers' })
  })

  it('takes nothing with it that the account does not have', async () => {
    await page.signIn()
    page.library().setNote('heart', 'Four chambers')
    account.failure = failing('unknown')
    expect(await page.signOut()).toBe(false)
    expect(page.state()).toMatchObject({ account: { uid: 'anna' }, state: 'waiting' })
    account.failure = null
    expect(await page.signOut()).toBe(true)
    expect(page.state().account).toBe(null)
    expect(page.notes()).toEqual({})
    expect(account.docs['notes/heart'].text).toBe('Four chambers')
    expect(account.present).toBe(null)
  })

  it('can be done without a connection when somebody insists', async () => {
    await page.signIn()
    page.library().setNote('heart', 'Four chambers')
    account.failure = failing('unknown')
    expect(await page.signOut(true)).toBe(true)
    expect(page.state().account).toBe(null)
    expect(page.notes()).toEqual({})
  })

  it('goes on where it was when Google asks to sign in again', async () => {
    page.library().setNote('heart', 'Four chambers')
    await page.signIn()
    await page.enter(ANNA, true)
    account.present = null
    page.library().setNote('femur', 'Longest bone')
    await page.syncNow()
    expect(page.state()).toMatchObject({ account: { uid: 'anna' }, state: 'ended' })
    expect(Object.keys(page.notes())).toEqual(['heart', 'femur'])
    await page.signIn()
    expect(page.state()).toMatchObject({ person: null, state: 'saved' })
    expect(account.docs['notes/femur'].text).toBe('Longest bone')
  })

  it('leaves a copy when the account was deleted on another device', async () => {
    page.library().setNote('heart', 'Four chambers')
    await page.signIn()
    await page.enter(ANNA, true)
    Object.assign(account, { docs: {}, version: 0 })
    await page.syncNow()
    expect(page.state()).toMatchObject({ account: null, state: 'gone' })
    expect(page.notes()).toEqual({ heart: 'Four chambers' })
    expect(account.present).toBe(null)
  })

  it('deletes the account, with or without a copy here', async () => {
    page.library().setNote('heart', 'Four chambers')
    await page.signIn()
    await page.enter(ANNA, true)
    await page.deleteAccount(true)
    expect(account).toMatchObject({ docs: {}, version: 0, present: null })
    expect(page.state().account).toBe(null)
    expect(page.notes()).toEqual({ heart: 'Four chambers' })
    await page.signIn()
    await page.enter(ANNA, true)
    await page.deleteAccount(false)
    expect(page.notes()).toEqual({})
    expect(account.docs).toEqual({})
  })

  it('loses nothing when deleting the account stops half way', async () => {
    page.library().setNote('heart', 'Four chambers')
    await page.signIn()
    await page.enter(ANNA, true)
    const before = structuredClone(account.docs)
    account.confirmPerson = async () => {
      account.failure = failing('unknown')
    }
    await expect(page.deleteAccount(false)).rejects.toThrow()
    account.failure = null
    expect(account.docs).not.toEqual(before)
    expect(page.state().account.uid).toBe('anna')
    await page.syncNow()
    expect(account.docs).toEqual(before)
    expect(page.notes()).toEqual({ heart: 'Four chambers' })
  })

  it('names what went wrong', async () => {
    const { problemOf, NoRoom } = page
    expect(problemOf(failing('auth/popup-closed-by-user'))).toBe(null)
    expect(problemOf(failing('auth/popup-blocked'))).toBe('blocked')
    expect(problemOf(failing('unknown'))).toBe('offline')
    expect(problemOf(new TypeError('Failed to fetch dynamically imported module'))).toBe('offline')
    expect(problemOf(new TypeError('x is not a function'))).toBe('other')
    expect(problemOf(failing('auth/user-token-expired'))).toBe('ended')
    expect(problemOf(new NoRoom())).toBe('room')
  })
})

describe('When changes are sent', () => {
  let account
  let page
  const wait = (time) => vi.advanceTimersByTimeAsync(time)

  beforeEach(async () => {
    vi.useFakeTimers()
    account = memoryAccount()
    page = await browser({ firebase: account })
    await page.signIn()
    await wait(MINUTE + SECOND)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('waits until somebody stops writing', async () => {
    const { reads, writes } = account
    page.library().setNote('heart', 'Four')
    await wait(2 * SECOND)
    page.library().setNote('heart', 'Four chambers')
    await wait(2 * SECOND)
    expect(account).toMatchObject({ reads, writes })
    await wait(2 * SECOND)
    expect(account).toMatchObject({ reads: reads + 1, writes: writes + 1 })
    expect(account.docs['notes/heart'].text).toBe('Four chambers')
  })

  it('takes more time for the parts seen last, and none for what did not change', async () => {
    const { reads, writes } = account
    page.library().sawPart('heart')
    await wait(20 * SECOND)
    page.library().sawPart('femur')
    await wait(20 * SECOND)
    expect(account).toMatchObject({ reads, writes })
    await wait(11 * SECOND)
    expect(account).toMatchObject({ reads: reads + 1, writes: writes + 1 })
    page.library().toggleMark('heart')
    page.library().toggleMark('heart')
    await wait(MINUTE)
    expect(account).toMatchObject({ reads: reads + 1, writes: writes + 1 })
  })

  it('looks for news when somebody comes back to the page', async () => {
    await account.writeDocs('anna', account.version, { 'notes/heart': { text: 'New', at: 5 } })
    page.happens('visibilitychange')
    await wait(0)
    expect(page.notes()).toEqual({ heart: 'New' })
    // Not again within a minute.
    const { reads } = account
    page.happens('visibilitychange')
    await wait(0)
    expect(account.reads).toBe(reads)
  })

  it('tries again after a failure, at once when there is a connection again', async () => {
    account.failure = failing('unavailable')
    page.library().setNote('heart', 'Four chambers')
    await wait(4 * SECOND)
    expect(page.state().state).toBe('waiting')
    account.failure = null
    await wait(MINUTE)
    expect(page.state().state).toBe('saved')
    expect(account.docs['notes/heart'].text).toBe('Four chambers')

    account.failure = failing('unavailable')
    page.library().setNote('heart', 'Four chambers, four valves')
    await wait(4 * SECOND)
    account.failure = null
    page.happens('online')
    await wait(0)
    expect(page.state().state).toBe('saved')
    expect(account.docs['notes/heart'].text).toBe('Four chambers, four valves')
  })
})
