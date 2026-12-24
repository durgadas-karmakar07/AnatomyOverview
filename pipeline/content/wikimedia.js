// A small client for the Wikimedia services used by the content import: the Wikidata
// query service and the MediaWiki action API of Wikipedia. Answers can be kept in a local
// cache folder, so a second run gives the same result without asking the services again
// (pass `refresh` to ask again).
//
// Wikimedia limits API requests per client: 10 a minute without a contact address in the
// User-Agent, 200 a minute with one (a URL or an email). Requests go one at a time, paced
// to stay under the limit, and a "429 Too Many Requests" waits as long as Retry-After says.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const TOOL = 'anatomy-content-import/1.0'
const ABOUT = 'open-source educational anatomy atlas'

/** The User-Agent: tool, contact address (when given) and what it is for. */
export const userAgent = (contact) =>
  `${TOOL} (${contact ? `${contact}; ` : ''}${ABOUT}) Node.js/${process.versions.node}`

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * @param {object} [options]
 * @param {string} [options.cache] folder for cached answers
 * @param {string} [options.contact] contact URL or email for the User-Agent
 * @param {boolean} [options.refresh] ignore cached answers
 * @param {number} [options.delayMs] pause between two requests (default: under the limit)
 */
export function createClient({ cache, contact, refresh = false, delayMs } = {}) {
  const agent = userAgent(contact)
  const gap = delayMs ?? (contact ? 400 : 6500)
  let last = 0
  let queue = Promise.resolve()
  let requests = 0

  // One request at a time, at least `gap` ms apart.
  function pace() {
    const turn = queue.then(async () => {
      const wait = last + gap - Date.now()
      if (wait > 0) await sleep(wait)
      last = Date.now()
    })
    queue = turn
    return turn
  }

  /** GETs (or POSTs `body`) and returns the JSON answer; null for HTTP 404. */
  async function getJson(url, body) {
    const key = createHash('sha256')
      .update(`${url}\n${body ?? ''}`)
      .digest('hex')
      .slice(0, 40)
    const file = cache ? join(cache, `${key}.json`) : null
    if (file && !refresh && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')).data

    for (let attempt = 0; ; attempt += 1) {
      await pace()
      requests += 1
      let response
      try {
        response = await fetch(url, {
          method: body ? 'POST' : 'GET',
          body,
          signal: AbortSignal.timeout(90_000),
          headers: {
            'User-Agent': agent,
            'Api-User-Agent': agent,
            Accept: 'application/json, application/sparql-results+json',
            ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
          },
        })
      } catch (error) {
        // A dropped connection or a timeout is tried again; other runs reuse the cache.
        if (attempt >= 6) throw error
        console.warn(`  ${error.message}: trying again`)
        await sleep(2000 * 2 ** attempt)
        continue
      }
      if ((response.status === 429 || response.status >= 500) && attempt < 6) {
        const retryAfter = Number(response.headers.get('retry-after'))
        const wait =
          Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 5000 * 2 ** attempt
        console.warn(`  HTTP ${response.status}: waiting ${Math.round(wait / 1000)} s`)
        last = Date.now() + wait
        await sleep(wait)
        continue
      }
      let data = null
      if (response.status !== 404) {
        if (!response.ok) throw new Error(`${url.split('?')[0]}: HTTP ${response.status}`)
        data = await response.json()
      }
      if (file) {
        mkdirSync(cache, { recursive: true })
        writeFileSync(
          file,
          JSON.stringify({ url, body, fetchedAt: new Date().toISOString(), data }),
        )
      }
      return data
    }
  }

  return {
    get requests() {
      return requests
    },
    /** Runs a SPARQL query on the Wikidata query service; returns the result rows. */
    async sparql(query) {
      const body = new URLSearchParams({ query, format: 'json' }).toString()
      const answer = await getJson('https://query.wikidata.org/sparql', body)
      return answer.results.bindings.map((row) =>
        Object.fromEntries(Object.entries(row).map(([name, cell]) => [name, cell.value])),
      )
    },
    /** Calls the MediaWiki action API of a wiki such as en.wikipedia.org. */
    api(host, params) {
      const query = new URLSearchParams({ format: 'json', formatversion: '2', ...params })
      return getJson(`https://${host}/w/api.php?${query}`)
    },
  }
}

/** The Wikidata id at the end of an entity URL ("http://www.wikidata.org/entity/Q1" -> "Q1"). */
export const qid = (url) => url.slice(url.lastIndexOf('/') + 1)

/** The article title in a Wikipedia URL ("https://en.wikipedia.org/wiki/Human_heart"). */
export const articleTitle = (url) =>
  decodeURIComponent(url.slice(url.indexOf('/wiki/') + 6)).replaceAll('_', ' ')

/** Splits a list into pieces of at most `size`. */
export function chunks(list, size) {
  const out = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

/** Reads `--name value` from the command line. */
export function option(name) {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}

export const flag = (name) => process.argv.includes(`--${name}`)
