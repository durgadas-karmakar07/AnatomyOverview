// Where parts lie, and whether they can be seen from outside, for the quiz.
import { Box3, Raycaster, Vector3 } from 'three'

const box = new Box3()
const point = new Vector3()
const middle = new Vector3()

const partsOf = (state, ids) => ids.map((id) => state.parts.get(id)).filter(Boolean)

/** The middle of some parts as [x, y, z], or null while they are not loaded. */
export function placeOfParts(state, ids) {
  const found = partsOf(state, ids)
  if (!found.length) return null
  box.makeEmpty()
  for (const part of found) for (const mesh of part.meshes) box.expandByObject(mesh)
  return box.getCenter(middle).toArray()
}

/** Points on a part that are tried, and how many of them must be free. */
const TRIES = 14
const FREE_SHARE = 0.3
/** The view is taken from this far away, in metres. */
const AWAY = 1.2

/**
 * Whether a good share of some parts can be seen by somebody who turns the body: from points on
 * their surface a line runs outwards, and nothing else that is shown may stand in its way.
 */
export function canSeeParts(state, ids) {
  const own = new Set(ids)
  const roots = Object.values(state.models)
    .flatMap((model) => [...model.layers])
    .filter(([layer]) => state.layers[layer]?.visible)
    .map(([, root]) => root)
  const ray = new Raycaster()
  ray.firstHitOnly = true
  let tried = 0
  let free = 0
  for (const part of partsOf(state, ids)) {
    for (const mesh of part.meshes) {
      const { position, normal } = mesh.geometry.attributes
      const step = Math.max(1, Math.floor(position.count / TRIES))
      mesh.updateWorldMatrix(true, false)
      for (let i = 0; i < position.count && tried < TRIES * 3; i += step) {
        point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)
        const out = normal
          ? new Vector3().fromBufferAttribute(normal, i).transformDirection(mesh.matrixWorld)
          : point.clone().setY(0).normalize()
        const from = point.clone().addScaledVector(out, AWAY)
        ray.set(from, out.negate())
        ray.far = AWAY + 0.01
        const [hit] = ray.intersectObjects(roots, true)
        const id = hit?.partId ?? hit?.object.userData.partId
        tried += 1
        if (own.has(id)) free += 1
      }
    }
  }
  return tried > 0 && free / tried >= FREE_SHARE
}
