// Checks structures.json, the model files and the content files of the data repository:
// ids, links between entries, size budgets, and a complete source for every text block.
// Usage: node pipeline/models/validate.js --data ../AnatomyOverview-data
// Exits with code 1 when any check fails.

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DISEASE_SECTIONS } from '../content/diseases.js'
import { SECTION_KEYS } from '../content/extract.js'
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
    if (s?.wikidata !== undefined && !/^Q\d+$/.test(s.wikidata)) {
      problems.push(`${where}: invalid Wikidata id "${s.wikidata}"`)
    }
    if (
      s?.synonyms !== undefined &&
      (!Array.isArray(s.synonyms) || s.synonyms.some((t) => typeof t !== 'string' || !t.trim()))
    ) {
      problems.push(`${where}: synonyms must be a list of names`)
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

const SOURCE_FIELDS = ['name', 'url', 'licence', 'revision', 'importedAt']
const MODES = ['basic', 'mbbs']
const isText = (text) => typeof text === 'string' && text.trim() !== ''

function blockProblems(block) {
  if (block?.type === 'p' || block?.type === 'h') return isText(block.text) ? null : 'empty text'
  if (block?.type === 'list') {
    return Array.isArray(block.items) && block.items.length && block.items.every(isText)
      ? null
      : 'empty list'
  }
  return `unknown block type "${block?.type}"`
}

/**
 * Checks the content files (content/<Wikidata id>.json) against structures.json: every
 * section names a source with URL, licence, revision and import date, every structure id
 * exists, and `hasContent` is true exactly for the structures a content file lists.
 * @param {object} index parsed structures.json
 * @param {Map<string, object>} contents content file path -> parsed JSON
 * @returns {string[]} problems found
 */
export function validateContent(index, contents) {
  const problems = []
  const byId = new Map((index.structures ?? []).map((s) => [s.id, s]))
  const listed = new Set()
  for (const [path, content] of contents) {
    const id = /^content\/(Q\d+)\.json$/.exec(path)?.[1]
    if (!id) {
      problems.push(`${path}: content files are named content/<Wikidata id>.json`)
      continue
    }
    if (content?.version !== 1) problems.push(`${path}: unknown version ${content?.version}`)
    if (content?.id !== id) problems.push(`${path}: id "${content?.id}" does not match the file`)
    if (!content?.structures?.length) problems.push(`${path}: lists no structures`)
    for (const structureId of content?.structures ?? []) {
      const structure = byId.get(structureId)
      if (!structure) problems.push(`${path}: structure "${structureId}" does not exist`)
      else if (structure.wikidata !== id) {
        problems.push(`${path}: structure "${structureId}" has Wikidata id ${structure.wikidata}`)
      } else listed.add(structureId)
    }
    const sources = content?.sources ?? {}
    for (const [key, source] of Object.entries(sources)) {
      for (const field of SOURCE_FIELDS) {
        if (source?.[field] === undefined || source[field] === null || source[field] === '') {
          problems.push(`${path}: source "${key}" has no ${field}`)
        }
      }
    }
    const sections = Object.entries(content?.sections ?? {})
    if (!sections.length) problems.push(`${path}: has no sections`)
    for (const [key, modes] of sections) {
      if (!SECTION_KEYS.includes(key)) problems.push(`${path}: unknown section "${key}"`)
      for (const [mode, section] of Object.entries(modes ?? {})) {
        const where = `${path}: ${key}.${mode}`
        if (!MODES.includes(mode)) problems.push(`${where}: unknown mode`)
        if (!sources[section?.source])
          problems.push(`${where}: source "${section?.source}" is not listed`)
        const blocks = Array.isArray(section?.blocks) ? section.blocks : []
        if (!blocks.some((block) => block?.type !== 'h')) problems.push(`${where}: has no text`)
        blocks.forEach((block, i) => {
          const problem = blockProblems(block)
          if (problem) problems.push(`${where}: block ${i + 1}: ${problem}`)
        })
      }
    }
    for (const [key, fact] of Object.entries(content?.facts ?? {})) {
      if (!sources[fact?.source]) problems.push(`${path}: fact "${key}" has no listed source`)
      for (const item of fact?.items ?? []) {
        if (!/^Q\d+$/.test(item?.wikidata ?? '') || !isText(item?.name)) {
          problems.push(`${path}: fact "${key}" has an item without id or name`)
        }
        for (const structureId of item?.ids ?? []) {
          if (!byId.has(structureId)) {
            problems.push(`${path}: fact "${key}" names unknown structure "${structureId}"`)
          }
        }
      }
    }
  }
  for (const structure of index.structures ?? []) {
    if (structure.hasContent && !listed.has(structure.id)) {
      problems.push(`"${structure.id}": hasContent is true but no content file lists it`)
    } else if (!structure.hasContent && listed.has(structure.id)) {
      problems.push(`"${structure.id}": a content file lists it but hasContent is false`)
    }
  }
  return problems
}

/**
 * Checks the disease pages (diseases/): the list and the pages match, every structure exists,
 * and every section has text and a listed source with licence, revision and import date.
 * @param {object} index parsed structures.json
 * @param {Map<string, object>} pages file path -> parsed JSON, diseases/index.json included
 * @returns {string[]} problems found
 */
export function validateDiseases(index, pages) {
  if (!pages.size) return []
  const problems = []
  const ids = new Set((index.structures ?? []).map((s) => s.id))
  const list = pages.get('diseases/index.json')
  const groups = new Set((list?.groups ?? []).map((group) => group.id))
  const listed = new Set()
  for (const entry of list?.pages ?? []) {
    const path = `diseases/${entry.id}.json`
    listed.add(path)
    if (!pages.get(path)) problems.push(`diseases/index.json: ${path} does not exist`)
    if (!groups.has(entry.group)) problems.push(`${path}: unknown group "${entry.group}"`)
  }
  for (const [path, page] of pages) {
    if (path === 'diseases/index.json') continue
    if (!listed.has(path)) problems.push(`${path}: not in diseases/index.json`)
    for (const id of page?.structures ?? []) {
      if (!ids.has(id)) problems.push(`${path}: structure "${id}" does not exist`)
    }
    const sources = page?.sources ?? {}
    for (const [key, source] of Object.entries(sources)) {
      for (const field of SOURCE_FIELDS) {
        if (!source?.[field]) problems.push(`${path}: source "${key}" has no ${field}`)
      }
    }
    const sections = Object.entries(page?.sections ?? {})
    if (!sections.length) problems.push(`${path}: has no sections`)
    for (const [key, modes] of sections) {
      if (!DISEASE_SECTIONS.includes(key)) problems.push(`${path}: unknown section "${key}"`)
      for (const [mode, section] of Object.entries(modes)) {
        const where = `${path}: ${key}.${mode}`
        if (!sources[section.source]) problems.push(`${where}: source is not listed`)
        if (!section.blocks?.some((block) => block.type !== 'h')) {
          problems.push(`${where}: has no text`)
        }
      }
    }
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
  const contents = new Map()
  const diseases = new Map()
  for (const path of files.keys()) {
    const target = path.startsWith('content/')
      ? contents
      : path.startsWith('diseases/')
        ? diseases
        : null
    if (!target || !path.endsWith('.json')) continue
    try {
      target.set(path, JSON.parse(readFileSync(join(root, path), 'utf8')))
    } catch (error) {
      target.set(path, null)
      console.error(`Cannot read ${path}: ${error.message}`)
    }
  }
  const problems = [
    ...validate(index, files, nodes),
    ...validateContent(index, contents),
    ...validateDiseases(index, diseases),
  ]
  if (problems.length) {
    console.error(`Validation failed with ${problems.length} problem(s):`)
    for (const p of problems) console.error(`  - ${p}`)
    process.exit(1)
  }
  console.log(
    `Validation passed: ${index.structures.length} structures, ${contents.size} content files, ${Math.max(diseases.size - 1, 0)} disease pages, ${files.size} files.`,
  )
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main()
