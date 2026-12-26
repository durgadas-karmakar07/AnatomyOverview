// The sourced text: one file per structure (content/) and per disease page (diseases/), from
// the data repository. Files are read once and kept for the visit.
import { useEffect, useState } from 'react'
import { DATA_URL } from './data.js'

const files = new Map()

/** Reads a JSON file of the data repository once. */
export function readDataFile(path) {
  if (!files.has(path)) {
    const request = fetch(new URL(path, DATA_URL)).then((response) => {
      if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}`)
      return response.json()
    })
    // A failed read is forgotten, so "Try again" asks for the file again.
    request.catch(() => files.delete(path))
    files.set(path, request)
  }
  return files.get(path)
}

/** Reads a JSON file of the data repository: { status, data, retry }. No path, no read. */
export function useDataFile(path) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState({ path: null, status: 'loading', data: null })

  useEffect(() => {
    if (!path) return
    let current = true
    readDataFile(path).then(
      (data) => current && setResult({ path, status: 'ready', data }),
      () => current && setResult({ path, status: 'error', data: null }),
    )
    return () => {
      current = false
    }
  }, [path, attempt])

  const retry = () => {
    setResult({ path: null, status: 'loading', data: null })
    setAttempt((count) => count + 1)
  }
  // While another file is on its way, the last one is not shown under the new title.
  if (result.path !== path) return { status: 'loading', data: null, retry }
  return { ...result, retry }
}

/**
 * The structure whose text to show for a part: the part itself, or the nearest structure it
 * belongs to that has text ("Heart" for one of its valves). Null when there is none. Instead of
 * a text of its own a structure can have one about what it is: `about` ("Phalanx bone").
 */
export function textOwner(index, id) {
  const seen = new Set()
  for (let next = id; next && !seen.has(next); next = index.byId.get(next)?.parent) {
    seen.add(next)
    const structure = index.byId.get(next)
    if (structure?.hasContent || structure?.about) return structure
  }
  return null
}

const MODE_KEY = 'ao.studyMode'

export function loadStudyMode() {
  try {
    return window.localStorage.getItem(MODE_KEY) === 'mbbs' ? 'mbbs' : 'basic'
  } catch {
    return 'basic'
  }
}

export function saveStudyMode(mode) {
  try {
    window.localStorage.setItem(MODE_KEY, mode)
  } catch {
    // Private browsing can block storage; the choice then lasts for this visit only.
  }
}
