// Fits the muscles, tendons, fasciae, bursae and tendon sheaths of the man to the woman's body.
// Run through fit/build.js --system muscular (about two minutes in three threads).
//
// Every part goes through the same move of space (muscle-space.js), then it is pushed softly out
// of her bones as far as it lies outside his, and under her skin. At last it loses triangles that
// do not show, because her two sides differ and cannot share shapes the way his do.

import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { simplifyShape } from '../mesh.js'
import { isReplaced } from '../woman/build.js'
import { readStructures } from './bodies.js'
import { bodyWarp, carryShape, pushSoftly, readMan, surfaces } from './body.js'
import { muscleSpace } from './muscle-space.js'
import { placesOf, times, withPositions } from './moves.js'

/** Distance that is kept to her skin, metres. */
const UNDER_SKIN = { scalp: 0.0005, sheet: 0.001, other: 0.0015 }
const SHEET = /fascia|aponeurosis|retinaculum|platysma|subcutaneous/
/** Her scalp is only 2 to 4 mm thick; muscle-space.js shares it out between skin and sheets. */
const ON_SKULL = /^(epicranial|temporoparietalis|occipitalis|frontalis)/
export const gapOf = (id) =>
  UNDER_SKIN[ON_SKULL.test(id) ? 'scalp' : SHEET.test(id) ? 'sheet' : 'other']
/** Up to this distance a part keeps as far from the bone as in him, or thin sheets sink in. */
const CLEAR = 0.0006
/** These end on the edges of two bones and would be folded by that. */
const BETWEEN_RIBS = /intercostal/
/** The triangles that stay, and the largest change of form, metres. */
const LIGHTER = { ratio: 0.4, error: 0.0005, metres: true }
const THREADS = 3

/** How far each vertex must stay from her bones: as in him, below 0 where he lies in the bone. */
function clearance(shape, hisBones, clear) {
  return Float32Array.from(placesOf(shape.positions), (place) => {
    const hit = hisBones.nearest(place, 0.03, undefined, clear)
    return Math.min(clear, hit?.distance ?? clear)
  })
}

/** Muscles that lie against an organ, and which one. */
const AGAINST = [
  [/^diaphragm/, /liver|spleen|lobe|ventricle|atrium/],
  [/pharyng|constrictor/, /tongue|trachea/],
  [/^(pubo|ilio)?.*(coccygeus|analis|sphincter)/, /rectum|bladder|uterus/],
  [
    /^(iliacus|psoas|quadratus-lumborum|transvers|rectus-abd|pyramid)/,
    /colon|caecum|ileum|jejunum|bladder/,
  ],
]
const FROM_ORGAN = 0.0005

/** Pushes a part out of the organs it lies against. */
export function outOfOrgans(id, shape, { shapes, solid }) {
  const wanted = AGAINST.filter(([part]) => part.test(id)).map(([, organ]) => organ)
  if (!wanted.length) return shape
  const some = [...shapes.keys()].filter((organ) => wanted.some((each) => each.test(organ)))
  const push = (place) => {
    const hit = solid.nearest(place, 0.05, (organ) => some.includes(organ), FROM_ORGAN)
    return hit && hit.distance < FROM_ORGAN - 0.0001
      ? times(hit.out, FROM_ORGAN - hit.distance)
      : null
  }
  return pushSoftly(shape, push, { reach: 0.018 })
}

/** One part in her body. */
export function fitMuscle(id, shape, { body, at, hisBones, organs }) {
  const clear = BETWEEN_RIBS.test(id) ? 0 : CLEAR
  const allow = clearance(shape, hisBones, clear).map((least) => clear - least)
  let now = carryShape(shape, at)
  now = body.outOfBones(now, { gap: clear, allow })
  now = outOfOrgans(id, now, organs)
  now = body.underSkin(now, { gap: gapOf(id) })
  return now
}

/** Fewer triangles; the place along the fibre needs no more than 256 steps. */
export function lighter(shape) {
  const { pattern, ...rest } = simplifyShape(shape, LIGHTER)
  const coarse = pattern?.map((v, i) =>
    i % 4 === 3 ? Math.min(65280, Math.round(v / 256) * 256) : v,
  )
  return { ...rest, pattern: coarse ?? null }
}

async function openAll({ raw, data, log, steps }) {
  const [body, his] = [await bodyWarp({ raw, data, log }), await readMan(data, 'muscular')]
  const space = await muscleSpace({ raw, data, body, muscles: his, steps })
  const organs = { shapes: space.organs, solid: surfaces(space.organs) }
  return { body, his, ...space, organs }
}

/**
 * @param {{ raw: string, data: string, log?: Function, only?: RegExp, full?: boolean }} options
 *   `only`: some parts, for trying; `full`: keep all triangles, in the order of his file
 * @returns {Promise<{ id: string, shape: object }[]>}
 */
export async function fit({ raw, data, log = () => {}, only = null, full = false }) {
  const his = await readMan(data, 'muscular')
  const structures = readStructures(join(data, 'structures.json'))
  const ids = [...his.keys()].filter(
    (id) => !isReplaced(id, structures) && (!only || only.test(id)),
  )
  // Makes the shared move first if it is missing, with what else is met.
  const { steps } = await openAll({ raw, data, log })
  log('the move is ready')
  const sizeOf = (id) => his.get(id).positions.length
  const queue = [...ids].sort((a, b) => sizeOf(b) - sizeOf(a))
  const found = new Map()
  const work = () =>
    new Promise((resolve, reject) => {
      const worker = new Worker(fileURLToPath(import.meta.url), {
        workerData: { raw, data, steps },
      })
      const next = () => worker.postMessage(queue.shift() ?? null)
      worker.on('message', ({ id, positions }) => {
        if (id) {
          found.set(id, withPositions(his.get(id), positions))
          if (found.size % 100 === 0) log(`${found.size} of ${ids.length} parts`)
        }
        next()
      })
      worker.on('error', reject)
      worker.on('exit', resolve)
    })
  await Promise.all(Array.from({ length: Math.min(THREADS, ids.length) }, work))
  log(`${found.size} parts are fitted`)
  return ids.map((id) => ({ id, shape: full ? found.get(id) : lighter(found.get(id)) }))
}

if (!isMainThread && workerData?.raw && process.argv[1] !== undefined) {
  const tools = await openAll(workerData)
  parentPort.on('message', (id) => {
    if (id === null) {
      parentPort.close()
      return
    }
    const { positions } = fitMuscle(id, tools.his.get(id), tools)
    parentPort.postMessage({ id, positions })
  })
  parentPort.postMessage({})
}
