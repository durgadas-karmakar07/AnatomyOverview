// Checks structures.json, the model files and the content files of the data repository:
// ids, links between entries, size budgets, and a complete source for every text block. The
// woman's index (woman/structures.json) is checked the same way when it is there, and against
// the man's: what both have must be the same structure.
// Usage: node pipeline/models/validate.js --data ../AnatomyOverview-data
// Exits with code 1 when any check fails.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { FACT_PROPERTIES, FORMS, STANDINGS } from '../content/disease-facts.js'
import { ROLES } from '../content/disease-roles.js'
import { ROUTES, WAYS } from '../content/disease-rules.js'
import { LEAST_STEPS, STEP_IDS } from '../content/disease-story.js'
import { DISEASE_SECTIONS } from '../content/diseases.js'
import { MOTIONS, motionParts } from '../../src/motion/motions.js'
import { buildIndex } from '../../src/viewer/data.js'
import { reliefOf } from '../../src/viewer/diseaseStory.js'
import { SECTION_KEYS } from '../content/extract.js'
import { PLATE, platesOf } from '../plates/render.js'
import { meshNodeNames, readGlbJson } from './compress.js'

export const BUDGETS = {
  fileBytes: 20_000_000, // every published file (GitHub Pages and jsDelivr)
  siteBytes: 1_000_000_000, // the whole published data site
  firstViewBytes: 5_000_000, // files needed for the first useful view
  womanModelBytes: 8_000_000, // each model file of the woman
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

const WOMAN_INDEX = 'woman/structures.json'
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/**
 * @param {object} index parsed structures.json ({ structures: [...], systems?: [...], firstView?: [...] })
 * @param {Map<string, number>} files published files: path relative to the data root -> bytes
 * @param {Map<string, Set<string>>} [nodes] model file -> names of the parts it holds
 * @param {Map<string, number>} [sent] like `files`, with the bytes that travel for each file
 * @returns {string[]} problems found; empty when everything passes
 */
export function validate(index, files, nodes, sent = files) {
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
    else firstViewBytes += sent.get(path)
  }
  if (firstViewBytes > BUDGETS.firstViewBytes) {
    problems.push(
      `first view: ${mb(firstViewBytes)} is over the ${mb(BUDGETS.firstViewBytes)} budget`,
    )
  }

  return problems
}

const ORIGINS = ['scan', 'fitted', 'drawn']
/** What the two bodies must agree on for a structure that both have. */
const SHARED_FIELDS = ['name', 'latin', 'ta2', 'wikidata', 'fma', 'side']

/**
 * Checks what is special about the woman's index: it says whose body it is, every part says
 * where it comes from, all her files are in woman/, and structures she shares with the man
 * carry the same names and numbers. `validate` checks the rest.
 * @param {object} index parsed woman/structures.json
 * @param {object} man parsed structures.json
 * @param {Map<string, number>} files published files: path -> bytes
 * @returns {string[]} problems found
 */
export function validateWoman(index, man, files) {
  const problems = []
  if (index?.body !== 'woman') problems.push('woman/structures.json: "body" must be "woman"')
  const his = new Map((man.structures ?? []).map((s) => [s.id, s]))
  const filled = new Set()
  for (const s of index?.structures ?? []) {
    if (s.mesh) filled.add(s.system)
    if (s.mesh && !ORIGINS.includes(s.origin)) {
      problems.push(`"${s.id}": origin must be ${ORIGINS.join(' or ')}`)
    }
    if (s.mesh?.file && !s.mesh.file.startsWith('woman/')) {
      problems.push(`"${s.id}": mesh file "${s.mesh.file}" is not hers`)
    }
    if (!s.mesh && !s.children?.length) problems.push(`"${s.id}": group without any part`)
    const same = his.get(s.id)
    if (!same) continue
    for (const field of SHARED_FIELDS) {
      // A group of the man can be one part of the woman; groups have no side.
      if (field === 'side' && !(s.mesh && same.mesh)) continue
      if (s[field] !== same[field]) {
        problems.push(`"${s.id}": ${field} differs from the man's (${s[field]}, ${same[field]})`)
      }
    }
  }
  for (const { id } of index?.systems ?? []) {
    if (!filled.has(id)) problems.push(`system "${id}": holds no part of the woman`)
  }
  for (const [path, bytes] of files) {
    if (path.startsWith('woman/models/') && bytes > BUDGETS.womanModelBytes) {
      problems.push(`${path}: ${mb(bytes)} is over the ${mb(BUDGETS.womanModelBytes)} budget`)
    }
  }
  return problems.map((problem) => (problem.startsWith('woman/') ? problem : `woman: ${problem}`))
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
 * exists, and `hasContent` is true exactly for the structures a content file lists. A structure
 * without a text of its own may name the one about what it is (`about`).
 * @param {object} index parsed structures.json
 * @param {Map<string, object>} contents content file path -> parsed JSON
 * @param {object} [woman] parsed woman/structures.json: the texts serve both bodies
 * @returns {string[]} problems found
 */
export function validateContent(index, contents, woman = null) {
  const problems = []
  const byId = new Map(
    [...(woman?.structures ?? []), ...(index.structures ?? [])].map((s) => [s.id, s]),
  )
  const listed = new Set()
  const kinds = new Set([...byId.values()].map(({ about }) => about))
  for (const [path, content] of contents) {
    const id = /^content\/(Q\d+)\.json$/.exec(path)?.[1]
    if (!id) {
      problems.push(`${path}: content files are named content/<Wikidata id>.json`)
      continue
    }
    if (content?.version !== 1) problems.push(`${path}: unknown version ${content?.version}`)
    if (content?.id !== id) problems.push(`${path}: id "${content?.id}" does not match the file`)
    if (!content?.structures?.length && !kinds.has(id))
      problems.push(`${path}: lists no structures`)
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
  for (const [whose, structures] of [
    ['', index.structures ?? []],
    ['woman: ', woman?.structures ?? []],
  ]) {
    for (const { id, hasContent, about } of structures) {
      if (about && hasContent) problems.push(`${whose}"${id}": has a text of its own and "about"`)
      if (about && !contents.has(`content/${about}.json`)) {
        problems.push(`${whose}"${id}": "about" names ${about}, which has no content file`)
      }
      if (hasContent && !listed.has(id)) {
        problems.push(`${whose}"${id}": hasContent is true but no content file lists it`)
      } else if (!hasContent && listed.has(id)) {
        problems.push(`${whose}"${id}": a content file lists it but hasContent is false`)
      }
    }
  }
  return problems
}

// Words that tell where something else lies, or deny a place; the finder of places marks
// most of them itself (disease-places.js).
const ONLY_WHERE =
  /\b(?:below|beneath|behind|near|over|above|between|against|beside|under|rather than|instead of|except|base of|in contrast to)\s+(?:[\p{L}'-]+\s+){0,3}$/iu
const SOUND_LEFTOVERS = /:,|\(-|\bor;/

/**
 * Places in the stories that a person should look at: parts shown as reached or harmed though
 * the words before them may only say where something is, and treatments shown as a full cure.
 */
export function doubtsIn(pages) {
  const doubts = []
  for (const [path, page] of pages) {
    for (const { id, ...modes } of page?.story ?? []) {
      for (const [mode, told] of Object.entries(modes)) {
        const where = `${path}: ${id}.${mode}`
        for (const { text, parts = [] } of told.sentences) {
          for (const { at, words, role } of parts) {
            const before = text.slice(0, at)
            if (role === 'place' || !ONLY_WHERE.test(before)) continue
            doubts.push(`${where}: "${before.slice(-40)}[${words}]"`)
          }
        }
        if (id === 'treatment' && reliefOf(told) === 0) doubts.push(`${where}: shown as a cure`)
      }
    }
  }
  return doubts
}

const GERM_KINDS = ['bacterium', 'virus', 'parasite', 'fungus']

/**
 * Checks the story of a disease page: known steps in the right form, whole sentences with a
 * listed source, and every body part at its place in the sentence, with a role and a structure
 * that one of the bodies has.
 */
function validateStory(path, page, ids) {
  const problems = []
  const { story, sources = {} } = page
  if (story.length < LEAST_STEPS) problems.push(`${path}: story has fewer than two steps`)
  if (new Set(story.map(({ id }) => id)).size !== story.length) {
    problems.push(`${path}: story tells a step twice`)
  }
  for (const { id, ...modes } of story) {
    if (!STEP_IDS.includes(id)) problems.push(`${path}: unknown step "${id}"`)
    if (!modes.mbbs) problems.push(`${path}: ${id} has no MBBS sentences`)
    for (const [mode, told] of Object.entries(modes)) {
      const where = `${path}: ${id}.${mode}`
      if (!sources[told.source]) problems.push(`${where}: source is not listed`)
      if (!told.sentences?.length) problems.push(`${where}: has no sentences`)
      const all = (told.sentences ?? []).map(({ text }) => text).join('\n')
      for (const { text, section, parts = [] } of told.sentences ?? []) {
        if (!text || !section) problems.push(`${where}: a sentence has no text or no section`)
        if (SOUND_LEFTOVERS.test(text ?? '')) {
          problems.push(`${where}: a sentence holds pieces of a pronunciation`)
        }
        for (const { at, words, ids: named, role } of parts) {
          if (!words || text.slice(at, at + words.length) !== words) {
            problems.push(`${where}: "${words}" is not at ${at} of its sentence`)
          }
          if (!ROLES.includes(role)) problems.push(`${where}: unknown role "${role}"`)
          for (const each of named) {
            if (!ids.has(each)) problems.push(`${where}: structure "${each}" does not exist`)
          }
        }
      }
      for (const [list, known] of [
        [told.routes, ROUTES],
        [told.ways, WAYS],
      ]) {
        for (const { kind, words } of list ?? []) {
          if (!(kind in known)) problems.push(`${where}: unknown way "${kind}"`)
          if (!all.includes(words)) problems.push(`${where}: no sentence says "${words}"`)
        }
      }
    }
  }
  return problems
}

/** Checks the germs, the good or bad of a microbe, and the facts of a disease page. */
function validateGerms(path, page) {
  const problems = []
  const standings = [page, ...(page.germs ?? [])].flatMap(({ standing }) => standing ?? [])
  for (const { key, words, text } of standings) {
    if (!(key in STANDINGS)) problems.push(`${path}: unknown standing "${key}"`)
    if (!text?.includes(words)) problems.push(`${path}: no sentence says "${words}"`)
  }
  for (const { name, kind, form, evidence, source } of page.germs ?? []) {
    if (!GERM_KINDS.includes(kind)) problems.push(`${path}: unknown kind of germ "${kind}"`)
    if (form && !(form in FORMS)) problems.push(`${path}: unknown form "${form}"`)
    if (form && !evidence?.length) problems.push(`${path}: no sentence gives the form of ${name}`)
    if (source && !SOURCE_FIELDS.every((field) => source[field])) {
      problems.push(`${path}: the source of ${name} is not complete`)
    }
  }
  for (const { key, items } of page.facts ?? []) {
    if (!(key in FACT_PROPERTIES)) problems.push(`${path}: unknown fact "${key}"`)
    if (!items?.length) problems.push(`${path}: fact "${key}" is empty`)
    if (!page.sources?.wikidata) problems.push(`${path}: facts without Wikidata as a source`)
  }
  return problems
}

/**
 * Checks the disease pages (diseases/): the list and the pages match, every structure exists,
 * every section has text and a listed source with licence, revision and import date, and the
 * story, germs and facts are complete.
 * @param {object} index parsed structures.json
 * @param {Map<string, object>} pages file path -> parsed JSON, diseases/index.json included
 * @param {object | null} woman the woman's index, when there is one
 * @returns {string[]} problems found
 */
export function validateDiseases(index, pages, woman = null) {
  if (!pages.size) return []
  const problems = []
  const ids = new Set((index.structures ?? []).map((s) => s.id))
  // Sentences about the breast or the uterus name parts that only she has.
  const inBoth = new Set([...ids, ...(woman?.structures ?? []).map((s) => s.id)])
  const list = pages.get('diseases/index.json')
  const groups = new Set((list?.groups ?? []).map((group) => group.id))
  const listed = new Set()
  for (const entry of list?.pages ?? []) {
    const path = `diseases/${entry.id}.json`
    listed.add(path)
    if (!pages.get(path)) problems.push(`diseases/index.json: ${path} does not exist`)
    if (!groups.has(entry.group)) problems.push(`${path}: unknown group "${entry.group}"`)
    const steps = pages.get(path)?.story?.length
    if (steps !== entry.steps) problems.push(`${path}: the list does not give its steps`)
  }
  for (const [path, page] of pages) {
    if (path === 'diseases/index.json') continue
    if (!listed.has(path)) problems.push(`${path}: not in diseases/index.json`)
    for (const id of page?.structures ?? []) {
      if (!inBoth.has(id)) problems.push(`${path}: structure "${id}" does not exist`)
    }
    if (page?.story) problems.push(...validateStory(path, page, inBoth))
    if (page) problems.push(...validateGerms(path, page))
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

/** Every study card has its picture, for each body it is shown for, and none is too large. */
/** Parts without a text of their own have one about what they are; kinds.js adds it at the end. */
export const validateKinds = ({ structures }, name) =>
  structures.some(({ about }) => about)
    ? []
    : [`${name} has no "about" texts (run pipeline/content/kinds.js)`]

/** Every animation needs its moving parts, and the parts its phases name, in both bodies. */
export function validateMotions(json, name) {
  const index = buildIndex(json)
  return MOTIONS.flatMap((motion) => {
    const { moving, looks } = motionParts(motion, index)
    const named = motion.phases.flatMap((phase) => phase.ids ?? [])
    const unknown = [...named, motion.about, ...Object.keys(looks), ...(motion.near ?? [])].filter(
      (id) => !index.byId.has(id),
    )
    if (!moving.length) return [`animation ${motion.id}: ${name} has no parts for it`]
    return unknown.map((id) => `animation ${motion.id}: ${name} has no ${id}`)
  })
}

export function validatePlates(files) {
  const problems = []
  const known = new Set()
  for (const body of ['man', 'woman']) {
    for (const id of platesOf(body)) {
      const path = `plates/${body}/${id}.webp`
      known.add(path)
      const size = files.get(path)
      if (size === undefined) problems.push(`${path}: missing (npm run plates)`)
      else if (size > PLATE.bytes) problems.push(`${path}: ${size} bytes is too large`)
    }
  }
  for (const path of files.keys()) {
    if (path.startsWith('plates/') && !known.has(path)) problems.push(`${path}: no card uses it`)
  }
  return problems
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
  let woman = null
  if (existsSync(join(root, WOMAN_INDEX))) {
    try {
      woman = JSON.parse(readFileSync(join(root, WOMAN_INDEX), 'utf8'))
    } catch (error) {
      console.error(`Cannot read ${WOMAN_INDEX}: ${error.message}`)
      process.exit(1)
    }
  }
  const files = listFiles(root)
  const nodes = new Map()
  for (const path of files.keys()) {
    if (path.endsWith('.glb')) {
      nodes.set(path, new Set(meshNodeNames(readGlbJson(readFileSync(join(root, path))))))
    }
  }
  // GitHub Pages sends JSON zipped, so that is what the first view costs a visitor.
  const sent = new Map(files)
  for (const path of [index, woman].flatMap((body) => body?.firstView ?? [])) {
    if (!path.endsWith('.json') || !files.has(path)) continue
    sent.set(path, gzipSync(readFileSync(join(root, path))).length)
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
    ...validate(index, files, nodes, sent),
    ...(woman ? validate(woman, files, nodes, sent).map((problem) => `woman: ${problem}`) : []),
    ...(woman ? validateWoman(woman, index, files) : []),
    ...validateContent(index, contents, woman),
    ...validateDiseases(index, diseases, woman),
    ...validatePlates(files),
    ...[
      [index, 'the man'],
      [woman, 'the woman'],
    ].flatMap(([json, name]) =>
      json ? [...validateKinds(json, name), ...validateMotions(json, name)] : [],
    ),
  ]
  const doubts = doubtsIn(diseases)
  if (doubts.length) {
    console.log(`${doubts.length} place(s) in the disease stories to look at:`)
    for (const doubt of doubts) console.log(`  - ${doubt}`)
  }
  if (problems.length) {
    console.error(`Validation failed with ${problems.length} problem(s):`)
    for (const p of problems) console.error(`  - ${p}`)
    process.exit(1)
  }
  console.log(
    `Validation passed: ${index.structures.length} structures, ${woman ? `${woman.structures.length} of the woman, ` : ''}${contents.size} content files, ${Math.max(diseases.size - 1, 0)} disease pages, ${files.size} files.`,
  )
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main()
