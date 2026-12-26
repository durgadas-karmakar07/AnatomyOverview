// Makes the parts her scan does not have by fitting the man's to the woman's body, one system
// at a time, and leaves them where woman/build.js picks them up.
//
// Usage, in this order the first time (each system needs the ones above it):
//   node pipeline/models/fit/build.js --raw <raw> --data <data repository> --pairs <system>
//     for skeletal, joints, visceral, lymphoid, cardiovascular, nervous: matches the bones and
//     organs both bodies have; needed again only when one of those parts has changed
//   node pipeline/models/fit/build.js --raw <raw> --data <data repository> --system <system>
// Then: woman/build.js --system <system>, woman/build.js --index, validate.js.
//
// Writes <raw>/build/fitted/<system>.glb and the list of its parts in fitted.json. In these
// files the node of a part is named by its id.
//
// To add a system, write a file next to this one and name it in SYSTEMS. It exports
//
//   export async function fit({ raw, data, log }) { ... return parts }
//
//   raw, data  the two folders; `log(text)` prints a line with the time
//   parts      an array of { id, shape }: `id` as in the man's structures.json, `shape` in
//              body space (metres): { positions, normals, indices, detail, pattern }. Keep
//              `detail` and `pattern` as they are in his part.
//
// `fit/body.js` moves any part of the man into her body and explains how to use it. Leave out
// what her scan has: `lacking(data, system)` below lists the ids that are wanted.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { IDENTITY, writeModel } from '../mesh.js'
import { isReplaced } from '../woman/build.js'
import { matchSystem } from './pairs.js'

/** The file that fits each system. */
export const SYSTEMS = {
  skeletal: './skeleton.js',
  joints: './ligaments.js',
  insertions: './attachments.js',
  muscular: './muscles.js',
  cardiovascular: './vessels.js',
  nervous: './nerves.js',
  lymphoid: './vessels.js',
  visceral: './organs.js',
}

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))

/** The parts of the man in a system that her scan does not have and does not replace. */
export function lacking(data, system) {
  const man = new Map(
    readJson(join(data, 'structures.json')).structures.map((each) => [each.id, each]),
  )
  return [...man.values()]
    .filter((each) => each.mesh && each.system === system && !isReplaced(each.id, man))
    .map(({ id }) => id)
}

/**
 * Writes the fitted parts of one system; the other systems in fitted.json stay.
 * @param {string} raw
 * @param {string} system
 * @param {{ id: string, shape: object }[]} parts
 */
export async function writeFitted(raw, system, parts) {
  const folder = join(raw, 'build/fitted')
  mkdirSync(folder, { recursive: true })
  const file = join(folder, `${system}.glb`)
  const written = await writeModel(
    file,
    parts.map(({ id, shape }) => ({ name: id, shape, matrix: IDENTITY })),
  )
  const list = join(folder, 'fitted.json')
  const before = existsSync(list) ? readJson(list).parts : []
  const now = parts.map(({ id }) => ({ id, node: id, system }))
  const ids = new Set(now.map(({ id }) => id))
  const others = before.filter((part) => part.system !== system && !ids.has(part.id))
  writeFileSync(list, `${JSON.stringify({ parts: [...others, ...now] }, null, 1)}\n`)
  return { file, ...written }
}

function option(name) {
  const at = process.argv.indexOf(`--${name}`)
  return at < 0 ? null : process.argv[at + 1]
}

async function run() {
  const [raw, data, system, pairs] = ['raw', 'data', 'system', 'pairs'].map(option)
  const known = SYSTEMS[system ?? pairs]
  if (!raw || !data || !known) {
    console.error(
      'Usage: node pipeline/models/fit/build.js --raw <folder> --data <folder> (--pairs | --system) ' +
        `<${Object.keys(SYSTEMS).join(' | ')}>`,
    )
    process.exit(2)
  }
  const started = performance.now()
  const log = (text) =>
    console.log(`${((performance.now() - started) / 1000).toFixed(1)} s  ${text}`)
  if (pairs) await matchSystem({ raw, data, system: pairs, log })
  if (system) {
    const file = new URL(known, import.meta.url)
    if (!existsSync(file)) throw new Error(`fit/${known.slice(2)} is not written yet`)
    const { fit } = await import(file.href)
    const parts = await fit({ raw, data, system, log })
    const { file: written, bytes, triangles } = await writeFitted(raw, system, parts)
    log(`${written}: ${parts.length} parts, ${(bytes / 1e6).toFixed(2)} MB, ${triangles} triangles`)
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  // Not awaited: the fit files import `lacking` from here and would wait for this one for ever.
  run().catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
}
