// Turns on the offline copy of the site (public/sw.js) in the finished build.
import { DATA_URL } from '../viewer/data.js'

/** The saving waits until the page itself is ready, in milliseconds. */
const LATER = 8000

/** The small files of every page (see vite.config.js), so each page opens without a connection. */
async function pageFiles() {
  const response = await fetch('/pages.json')
  const files = response.ok ? await response.json() : []
  return files.map((path) => new URL(path, window.location.origin).href)
}

/** What the page has loaded so far, for the worker that was not yet there to save it. */
const loaded = () => performance.getEntriesByType('resource').map(({ name }) => name)

export function startOffline() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  window.addEventListener('load', async () => {
    try {
      const { controller } = navigator.serviceWorker
      await navigator.serviceWorker.register(`/sw.js?data=${encodeURIComponent(DATA_URL)}`)
      const { active } = await navigator.serviceWorker.ready
      await new Promise((resolve) => setTimeout(resolve, LATER))
      // The worker leaves out what it has already.
      const urls = [...(await pageFiles()), ...(controller ? [] : loaded())]
      active.postMessage({ kind: 'keep', urls })
    } catch (error) {
      // The site works without it.
      console.info('No offline copy:', error.message)
    }
  })
}
