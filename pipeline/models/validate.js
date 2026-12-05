// Checks structures.json and the model files of the data repository against the budgets.
// Usage: node pipeline/models/validate.js --data ../AnatomyOverview-data
// Exits with code 1 when any check fails.

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { meshNodeNames, readGlbJson } from './compress.js'

export const BUDGETS = {
  fileBytes: 20_000_000, // every published file (GitHub Pages and jsDelivr)
  siteBytes: 1_000_000_000, // the whole published data site
  firstViewBytes: 5_000_000, // files needed for the first useful view
}

export const KINDS = [
  'bone',
  'muscle',
  'joint',
  'ligament',
  'nerve',
  'artery',
  'vein',
  'lymph',
  'organ',
  'part',
]

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/**
 * @param {object} index parsed structures.json ({ structures: [...], systems?: [...], firstView?: [...] })
 * @param {Map<string, number>} files published files: path relative to the data root -> bytes
 * @param {Map<string, Set<string>>} [nodes] model file -> names of the parts it holds
 * @returns {string[]} problems found; empty when everything passes
 */
export function validate(index, files, nodes) {
  const problems = []
  const structures = Array.isArray(index?.structures) ? index.structures : null
  if (!structures) return ['structures.json has no "structures" array']

  const systems = Array.isArray(index.systems) ? index.systems : null
  const systemIds = new Set(systems?.map((s) => s.id))
  for (const system of systems ?? []) {
    for (const [version, path] of Object.entries(system.models ?? {})) {
      if (!files.has(path)) {
        problems.push(`system "${system.id}": ${version} model "${path}" does not exist`)
      }
    }
  }

  const ids = new Map()
  const usedNodes = new Map()
  structures.forEach((s, i) => {
    const where = s?.id ? `"${s.id}"` : `entry ${i}`
    if (typeof s?.id !== 'string' || !ID_PATTERN.test(s.id)) {
      problems.push(`${where}: missing or invalid id (lowercase letters, digits and hyphens)`)
    } else if (ids.has(s.id)) {
      problems.push(`${where}: duplicate id (also entry ${ids.get(s.id)})`)
    } else {
      ids.set(s.id, i)
    }
    if (typeof s?.system !== 'string' || s.system.trim() === '') {
      problems.push(`${where}: missing system`)
    } else if (systems && !systemIds.has(s.system)) {
      problems.push(`${where}: unknown system "${s.system}"`)
    }
    if (s?.kind !== undefined && !KINDS.includes(s.kind)) {
      problems.push(`${where}: unknown kind "${s.kind}"`)
    }
    if (s?.mesh) {
      if (typeof s.mesh.file !== 'string' || typeof s.mesh.node !== 'string') {
        problems.push(`${where}: mesh needs "file" and "node"`)
      } else if (!files.has(s.mesh.file)) {
        problems.push(`${where}: mesh file "${s.mesh.file}" does not exist`)
      } else if (nodes?.has(s.mesh.file) && !nodes.get(s.mesh.file).has(s.mesh.node)) {
        problems.push(`${where}: part "${s.mesh.node}" is not in ${s.mesh.file}`)
      } else {
        const key = `${s.mesh.file}#${s.mesh.node}`
        if (usedNodes.has(key)) problems.push(`${where}: same part as ${usedNodes.get(key)}`)
        else usedNodes.set(key, where)
      }
    }
  })

  for (const s of structures) {
    if (!s?.id) continue
    if (s.parent != null && !ids.has(s.parent)) {
      problems.push(`"${s.id}": parent "${s.parent}" does not exist`)
    }
    for (const child of s.children ?? []) {
      const c = structures[ids.get(child)]
      if (!c) problems.push(`"${s.id}": child "${child}" does not exist`)
      else if (c.parent !== s.id) problems.push(`"${s.id}": child "${child}" names another parent`)
    }
  }

  let siteBytes = 0
  for (const [path, bytes] of files) {
    siteBytes += bytes
    if (bytes > BUDGETS.fileBytes) {
      problems.push(`${path}: ${mb(bytes)} is over the ${mb(BUDGETS.fileBytes)} file budget`)
    }
  }
  if (siteBytes > BUDGETS.siteBytes) {
    problems.push(`data site: ${mb(siteBytes)} is over the ${mb(BUDGETS.siteBytes)} budget`)
  }

  const firstView = index.firstView ?? []
  let firstViewBytes = 0
  for (const path of firstView) {
    if (!files.has(path)) problems.push(`firstView file "${path}" does not exist`)
    else firstViewBytes += files.get(path)
  }
  if (firstViewBytes > BUDGETS.firstViewBytes) {
    problems.push(
      `first view: ${mb(firstViewBytes)} is over the ${mb(BUDGETS.firstViewBytes)} budget`,
    )
  }

  return problems
}

function mb(bytes) {
  return `${(bytes / 1_000_000).toFixed(2)} MB`
}

/** Lists every published file under root (skips .git), keyed by forward-slash relative path. */
export function listFiles(root) {
  const files = new Map()
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.git') continue
      const full = join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else files.set(relative(root, full).split(sep).join('/'), statSync(full).size)
    }
  }
  walk(root)
  return files
}

function main() {
  const flag = process.argv.indexOf('--data')
  if (flag === -1 || !process.argv[flag + 1]) {
    console.error('Usage: node pipeline/models/validate.js --data <path to the data repository>')
    process.exit(2)
  }
  const root = process.argv[flag + 1]
  let index
  try {
    index = JSON.parse(readFileSync(join(root, 'structures.json'), 'utf8'))
  } catch (error) {
    console.error(`Cannot read structures.json in ${root}: ${error.message}`)
    process.exit(1)
  }
  const files = listFiles(root)
  const nodes = new Map()
  for (const path of files.keys()) {
    if (path.endsWith('.glb')) {
      nodes.set(path, new Set(meshNodeNames(readGlbJson(readFileSync(join(root, path))))))
    }
  }
  const problems = validate(index, files, nodes)
  if (problems.length) {
    console.error(`Validation failed with ${problems.length} problem(s):`)
    for (const p of problems) console.error(`  - ${p}`)
    process.exit(1)
  }
  console.log(`Validation passed: ${index.structures.length} structures, ${files.size} files.`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main()
