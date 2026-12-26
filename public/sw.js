/* global clients */
// Keeps the site working without a connection: its own files, and every model, text and picture
// that was opened before. With a connection the pages and lists always come fresh from the net,
// so nobody is left with an old version. The address of the data comes in as ?data=...

const DATA_URL = new URL(self.location.href).searchParams.get('data') ?? ''
const SITE = 'site-v1'
const DATA = 'data-v1'
/** Older entries make room for newer ones. */
const MOST = { [SITE]: 160, [DATA]: 900 }
/** After this time without an answer the saved copy is used, in milliseconds. */
const PATIENCE = 6000

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SITE)
      .then((cache) => cache.add('/'))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((name) => !(name in MOST)).map((name) => caches.delete(name))),
      )
      .then(() => clients.claim()),
  )
})

const isAsset = ({ origin, pathname }) =>
  origin === self.location.origin && /^\/(assets\/|favicon|icon-|manifest)/.test(pathname)
const isData = ({ href }) => DATA_URL !== '' && href.startsWith(DATA_URL)
/** Files whose name or version changes with their content never need to be asked for again. */
const neverChanges = (url) => url.pathname.startsWith('/assets/') || url.searchParams.has('v')

async function save(name, request, response) {
  const cache = await caches.open(name)
  await cache.put(request, response)
  const saved = await cache.keys()
  const { pathname } = new URL(request.url ?? request, self.location.href)
  const outdated = saved.filter((each, i) => {
    const url = new URL(each.url)
    const older = url.pathname === pathname && url.href !== new URL(request.url ?? request).href
    return older || i < saved.length - MOST[name]
  })
  await Promise.all(outdated.map((each) => cache.delete(each)))
}

/** A file that is gone can be answered with the start page: that is not the file. */
const isWrongFile = (request, response) =>
  response.headers.get('content-type')?.includes('text/html') &&
  new URL(request.url ?? request).pathname !== '/'

/** Saves a copy on the side: the page gets its file at once, even when there is no room left. */
function keep(event, name, request, response) {
  // Only whole, readable answers: an error page or a part of a file must not be saved.
  if (response.status === 200 && !isWrongFile(request, response)) {
    event.waitUntil(save(name, request, response.clone()).catch(() => {}))
  }
  return response
}

/** The saved copy first; only files that never change. */
async function savedFirst(event, name, request) {
  const saved = await caches.match(request)
  return saved ?? keep(event, name, request, await fetch(request))
}

/** The net first; the saved copy when there is no connection or a very slow one. */
async function freshFirst(event, name, request, saveAs = request) {
  const saved = await caches.match(saveAs)
  const fresh = fetch(request).then((response) => keep(event, name, saveAs, response))
  if (!saved) return fresh
  // An answer that comes too late for this visit is still saved for the next one.
  event.waitUntil(fresh.catch(() => {}))
  const late = new Promise((resolve) => {
    setTimeout(resolve, PATIENCE, saved)
  })
  return Promise.race([fresh.catch(() => saved), late])
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || request.headers.has('range')) return
  const url = new URL(request.url)
  if (request.mode === 'navigate' && url.origin === self.location.origin) {
    // Every page of the site is the same file (see the redirect in netlify.toml).
    event.respondWith(freshFirst(event, SITE, request, new URL('/', self.location.origin).href))
    return
  }
  const name = isAsset(url) ? SITE : isData(url) ? DATA : null
  if (!name) return
  event.respondWith(
    neverChanges(url) ? savedFirst(event, name, request) : freshFirst(event, name, request),
  )
})

// The files of the very first visit were loaded before this worker ran: the page names them.
self.addEventListener('message', (event) => {
  const { kind, urls } = event.data ?? {}
  if (kind !== 'keep' || !Array.isArray(urls)) return
  event.waitUntil(
    Promise.all(
      urls.slice(0, 400).map(async (href) => {
        const url = new URL(href)
        const name = isAsset(url) ? SITE : isData(url) ? DATA : null
        if (!name || (await caches.match(href))) return
        await fetch(href, { mode: 'cors' })
          .then((response) => keep(event, name, href, response))
          .catch(() => {})
      }),
    ),
  )
})
