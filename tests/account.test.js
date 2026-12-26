import { describe, expect, it } from 'vitest'
import { ANNA, browser, memoryAccount } from './fakeAccount.js'

describe('An account on several devices', () => {
  it('takes along what lies in the browser, and brings it to the next device', async () => {
    const account = memoryAccount()
    const laptop = await browser()
    laptop.library().toggleMark('heart')
    laptop.library().setNote('heart', 'Four chambers')
    laptop.library().addSet('Exam', ['femur'])
    laptop.progress().finishedQuiz('bones', 70, ['femur'])
    laptop.settings().change('theme', 'light')
    await laptop.enterAccount(ANNA, true)
    expect(laptop.isWaiting()).toBe(true)
    await laptop.syncAccount(account)
    expect(laptop.isWaiting()).toBe(false)
    expect(Object.keys(account.docs)).toHaveLength(5)
    // The photo only comes from Google.
    expect(laptop.loadAccount()).toMatchObject({ uid: 'anna', name: 'Anna', photo: '' })

    const phone = await browser()
    await phone.enterAccount(ANNA, true)
    await phone.syncAccount(account)
    expect(phone.library().marks).toEqual(['heart'])
    expect(phone.notes()).toEqual({ heart: 'Four chambers' })
    expect(phone.library().sets).toMatchObject([{ name: 'Exam', parts: ['femur'] }])
    expect(phone.progress().quizzes.bones.best).toBe(70)
    expect(phone.settings().theme).toBe('light')

    // A look without news costs one read and no write.
    const { reads, writes } = account
    await phone.syncAccount(account)
    expect(account).toMatchObject({ reads: reads + 1, writes })
  })

  it('carries changes and deletions to the other device', async () => {
    const account = memoryAccount()
    const laptop = await browser()
    laptop.library().setNote('heart', 'Four chambers')
    laptop.library().setNote('femur', 'Longest bone')
    await laptop.enterAccount(ANNA, true)
    await laptop.syncAccount(account)
    const phone = await browser()
    await phone.enterAccount(ANNA, true)
    await phone.syncAccount(account)
    phone.library().setNote('femur', '')
    phone.library().setNote('lung-left', 'Two lobes')
    await phone.syncAccount(account)
    laptop.toFront()
    laptop.library().setNote('heart', 'Four chambers, four valves')
    await laptop.syncAccount(account)
    phone.toFront()
    await phone.syncAccount(account)
    const notes = { heart: 'Four chambers, four valves', 'lung-left': 'Two lobes' }
    expect(phone.notes()).toEqual(notes)
    laptop.toFront()
    expect(laptop.notes()).toEqual(notes)

    laptop.library().clearLibrary()
    await laptop.syncAccount(account)
    phone.toFront()
    await phone.syncAccount(account)
    expect(phone.notes()).toEqual({})
    expect(Object.keys(account.docs)).toEqual(['state/settings'])
  })

  it('loses nothing when something changes in the middle of a sync', async () => {
    const account = memoryAccount()
    const laptop = await browser()
    await laptop.enterAccount(ANNA, true)
    laptop.library().setNote('heart', 'from the laptop')
    // Another device is faster by a moment.
    account.between = () =>
      account.writeDocs('anna', 0, { 'notes/femur': { text: 'other', at: 1 } })
    await laptop.syncAccount(account)
    expect(laptop.notes()).toEqual({ heart: 'from the laptop', femur: 'other' })
    expect(account.docs['notes/heart'].text).toBe('from the laptop')

    // Somebody goes on writing while the answer is on its way.
    await account.writeDocs('anna', account.version, { 'notes/femur': { text: 'again', at: 2 } })
    account.between = async () => laptop.library().setNote('lung-left', 'written meanwhile')
    await laptop.syncAccount(account)
    expect(laptop.notes()).toEqual({
      heart: 'from the laptop',
      femur: 'again',
      'lung-left': 'written meanwhile',
    })
    expect(account.docs['notes/lung-left'].text).toBe('written meanwhile')
  })

  it('sends a big library in as many goes as the rules want', async () => {
    const account = Object.assign(memoryAccount(), { most: 11 })
    const laptop = await browser()
    const notes = Object.fromEntries(
      Array.from({ length: 130 }, (_, i) => [`part-${i}`, { text: `Note ${i}`, at: i + 1 }]),
    )
    laptop.library().addLibrary({ notes })
    await laptop.enterAccount(ANNA, true)
    await laptop.syncAccount(account)
    expect(laptop.isWaiting()).toBe(false)
    expect(Object.keys(account.docs)).toHaveLength(131)
    const phone = await browser()
    await phone.enterAccount(ANNA, true)
    await phone.syncAccount(account)
    expect(phone.library().notes).toEqual(notes)
  })

  it('keeps what lay here before out of the account, and gives it back afterwards', async () => {
    const account = memoryAccount()
    account.docs = { 'notes/heart': { text: 'of Anna', at: 1 } }
    account.version = 4
    const shared = await browser()
    shared.library().setNote('femur', 'of somebody else')
    shared.progress().finishedQuiz('bones', 50, [])
    await shared.enterAccount(ANNA, false)
    await shared.syncAccount(account)
    expect(shared.notes()).toEqual({ heart: 'of Anna' })
    expect(shared.progress().quizzes).toEqual({})
    expect(account.docs['notes/femur']).toBe(undefined)

    await shared.leaveAccount(false)
    expect(shared.loadAccount()).toBe(null)
    expect(shared.notes()).toEqual({ femur: 'of somebody else' })
    expect(shared.progress().quizzes.bones.best).toBe(50)
    // Nothing of this reaches the account.
    await shared.syncAccount(account)
    expect(account.docs['notes/heart'].text).toBe('of Anna')
    expect([...shared.window.saved.keys()].sort()).toEqual(['ao.library', 'ao.progress'])
  })

  it('ends when somebody signs out while an answer is on its way', async () => {
    const account = memoryAccount()
    account.docs = { 'notes/heart': { text: 'of Anna', at: 1 } }
    account.version = 1
    const laptop = await browser()
    await laptop.enterAccount(ANNA, true)
    account.between = () => laptop.leaveAccount(false)
    await laptop.syncAccount(account)
    expect(laptop.loadAccount()).toBe(null)
    expect(laptop.notes()).toEqual({})
    expect(account.docs['notes/heart'].text).toBe('of Anna')
  })

  it('can leave a copy here, and tells when the account was deleted elsewhere', async () => {
    const account = memoryAccount()
    const laptop = await browser()
    laptop.library().setNote('heart', 'Four chambers')
    await laptop.enterAccount(ANNA, true)
    await laptop.syncAccount(account)
    Object.assign(account, { docs: {}, version: 0 })
    await expect(laptop.syncAccount(account)).rejects.toThrow(laptop.AccountGone)
    expect(laptop.notes()).toEqual({ heart: 'Four chambers' })
    await laptop.leaveAccount(true)
    expect(laptop.loadAccount()).toBe(null)
    expect(laptop.notes()).toEqual({ heart: 'Four chambers' })
  })

  it('never takes a wiped or full browser for a deletion', async () => {
    const account = memoryAccount()
    const laptop = await browser()
    laptop.library().setNote('heart', 'Four chambers')
    await laptop.enterAccount(ANNA, true)
    await laptop.syncAccount(account)
    laptop.window.saved.delete('ao.library')
    await laptop.syncAccount(account)
    expect(laptop.notes()).toEqual({ heart: 'Four chambers' })
    expect(account.docs['notes/heart'].text).toBe('Four chambers')

    const long = { text: 'x'.repeat(3000), at: 9 }
    await account.writeDocs('anna', account.version, { 'notes/femur': long })
    laptop.window.room = 2000
    await expect(laptop.syncAccount(account)).rejects.toThrow(laptop.NoRoom)
    expect(Object.keys(account.docs).sort()).toEqual([
      'notes/femur',
      'notes/heart',
      'state/settings',
    ])
    laptop.window.room = Infinity
    await laptop.syncAccount(account)
    expect(Object.keys(laptop.notes()).sort()).toEqual(['femur', 'heart'])
    expect(account.docs['notes/femur']).toEqual(long)
  })
})
