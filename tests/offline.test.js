// Runs the offline worker (public/sw.js) with a small stand-in for the browser around it.
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const SITE = 'https://site.test'
const DATA = 'https://data.test/files/'
const code = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')

const hrefOf = (request) => new URL(request.url ?? request, SITE).href
const answer = (text, status = 200, type = 'application/json') => ({
  text,
  status,
  headers: new Headers({ 'content-type': type }),
  clone: () => answer(text, status, type),
})
const page = () => answer('page', 200, 'text/html; charset=UTF-8')

let net
let stored
let handlers
let full

/** Asks the worker for a file as a page would, and waits until its work in the background ends. */
async function ask(href, more = {}) {
  let reply = null
  const work = []
  handlers.fetch({
    request: { url: href, method: 'GET', mode: 'cors', headers: new Headers(), ...more },
    respondWith: (promise) => (reply = promise),
    waitUntil: (promise) => work.push(promise),
  })
  const response = await reply
  for (let i = 0; i < work.length; i += 1) await work[i]
  return response
}

beforeEach(() => {
  net = new Map()
  stored = new Map()
  handlers = {}
  full = false
  const cacheOf = (name) => {
    if (!stored.has(name)) stored.set(name, new Map())
    const files = stored.get(name)
    return {
      add: async (path) => files.set(hrefOf(path), net.get(hrefOf(path))),
      put: async (request, response) => {
        if (full) throw new Error('QuotaExceededError')
        files.set(hrefOf(request), response)
      },
      keys: async () => [...files.keys()].map((url) => ({ url })),
      delete: async ({ url }) => files.delete(url),
    }
  }
  runInNewContext(code, {
    URL,
    Promise,
    setTimeout,
    fetch: vi.fn(async (request) => {
      if (!net.has(hrefOf(request))) throw new TypeError('Failed to fetch')
      return net.get(hrefOf(request))
    }),
    caches: {
      open: async (name) => cacheOf(name),
      keys: async () => [...stored.keys()],
      delete: async (name) => stored.delete(name),
      match: async (request) =>
        [...stored.values()].map((files) => files.get(hrefOf(request))).find(Boolean),
    },
    clients: { claim: async () => {} },
    self: {
      location: { href: `${SITE}/sw.js?data=${encodeURIComponent(DATA)}`, origin: SITE },
      addEventListener: (kind, handler) => (handlers[kind] = handler),
      skipWaiting: async () => {},
    },
  })
})

describe('The offline worker', () => {
  it('gives a file of the data again without a connection', async () => {
    net.set(`${DATA}structures.json`, answer('list'))
    expect((await ask(`${DATA}structures.json`)).text).toBe('list')
    net.clear()
    expect((await ask(`${DATA}structures.json`)).text).toBe('list')
    await expect(ask(`${DATA}other.json`)).rejects.toThrow('Failed to fetch')
  })

  it('takes a fresh list as long as there is a connection', async () => {
    net.set(`${DATA}structures.json`, answer('old'))
    await ask(`${DATA}structures.json`)
    net.set(`${DATA}structures.json`, answer('new'))
    expect((await ask(`${DATA}structures.json`)).text).toBe('new')
  })

  it('opens every page from the one that was saved', async () => {
    net.set(`${SITE}/study`, page())
    await ask(`${SITE}/study`, { mode: 'navigate' })
    net.clear()
    expect((await ask(`${SITE}/library`, { mode: 'navigate' })).text).toBe('page')
  })

  it('still gives the page its file when there is no room to save it', async () => {
    full = true
    net.set(`${DATA}models/skeletal.glb?v=1`, answer('model'))
    expect((await ask(`${DATA}models/skeletal.glb?v=1`)).text).toBe('model')
  })

  it('does not take the start page for a build file that is gone', async () => {
    net.set(`${SITE}/assets/old-1a2b.js`, page())
    await ask(`${SITE}/assets/old-1a2b.js`)
    net.set(`${SITE}/assets/old-1a2b.js`, answer('code', 200, 'text/javascript'))
    expect((await ask(`${SITE}/assets/old-1a2b.js`)).text).toBe('code')
  })

  it('does not save error pages, and keeps only the newest version of a file', async () => {
    net.set(`${DATA}models/a.glb?v=1`, answer('sorry', 503))
    expect((await ask(`${DATA}models/a.glb?v=1`)).status).toBe(503)
    net.set(`${DATA}models/a.glb?v=1`, answer('one'))
    net.set(`${DATA}models/a.glb?v=2`, answer('two'))
    await ask(`${DATA}models/a.glb?v=1`)
    await ask(`${DATA}models/a.glb?v=2`)
    expect([...stored.get('data-v1').keys()]).toEqual([`${DATA}models/a.glb?v=2`])
  })

  it('leaves everything else to the browser', async () => {
    const other = { respondWith: vi.fn(), waitUntil: vi.fn() }
    const request = { method: 'GET', mode: 'cors', headers: new Headers() }
    handlers.fetch({ ...other, request: { ...request, url: 'https://other.test/files/a.json' } })
    handlers.fetch({ ...other, request: { ...request, url: `${DATA}a.json`, method: 'POST' } })
    expect(other.respondWith).not.toHaveBeenCalled()
  })
})
