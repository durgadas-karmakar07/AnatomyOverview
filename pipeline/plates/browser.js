// Drives an installed Edge or Chrome through its DevTools protocol, without any package.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PLACES = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean)

const LIMIT_MS = 40000
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function pageOf(port) {
  for (let i = 0; i < 80; i += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
      const page = list.find(({ type }) => type === 'page')
      if (page) return page.webSocketDebuggerUrl
    } catch {
      // Not up yet.
    }
    await sleep(150)
  }
  throw new Error('The browser did not start')
}

/** Opens a hidden browser with a profile of its own: { send, run, close }. */
export async function openBrowser() {
  const program = PLACES.find((place) => existsSync(place))
  if (!program) throw new Error('No Edge or Chrome found; set BROWSER_PATH')
  const profile = mkdtempSync(join(tmpdir(), 'plates-'))
  const port = 9300 + (process.pid % 600)
  const browser = spawn(
    program,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--enable-gpu',
      '--ignore-gpu-blocklist',
      '--force_high_performance_gpu',
      '--hide-scrollbars',
      'about:blank',
    ],
    { stdio: 'ignore' },
  )
  const socket = new WebSocket(await pageOf(port))
  await new Promise((resolve, reject) => {
    socket.onopen = resolve
    socket.onerror = reject
  })
  let count = 0
  const waiting = new Map()
  socket.onmessage = ({ data }) => {
    const { id, error, result } = JSON.parse(data)
    if (!id) return
    const { resolve, reject } = waiting.get(id)
    waiting.delete(id)
    if (error) reject(new Error(error.message))
    else resolve(result)
  }
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      count += 1
      const timer = setTimeout(() => reject(new Error(`${method} took too long`)), LIMIT_MS)
      const end = (done) => (value) => {
        clearTimeout(timer)
        done(value)
      }
      waiting.set(count, { resolve: end(resolve), reject: end(reject) })
      socket.send(JSON.stringify({ id: count, method, params }))
    })
  /** Runs a script in the page and gives back its value. */
  const run = async (script) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression: `(async () => { ${script} })()`,
      awaitPromise: true,
      returnByValue: true,
    })
    if (exceptionDetails) {
      throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    }
    return result.value
  }
  const close = async () => {
    socket.close()
    browser.kill()
    await sleep(400)
    try {
      rmSync(profile, { recursive: true, force: true })
    } catch {
      // The browser can hold its profile a moment longer; the system clears it later.
    }
  }
  return { send, run, close }
}
