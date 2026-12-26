// The point on a part that its label is tied to: on its open side, near its middle. Flat parts
// with a clear open side (a muscle of the back) also say which way that is, so that the label can
// fade when it turns away.
import { MathUtils, Vector3 } from 'three'

/** Points looked at per part; enough to find its middle and its open side. */
const MOST_POINTS = 900
/** How one-sided a part must be to have an open side: 0 for a ball, 1 for a flat sheet. */
const ONE_SIDED = 0.34
/** Metres behind the middle of the body where the label of any other part begins to fade. */
const BEHIND = 0.06

const toCamera = new Vector3()

/**
 * How strongly a label shows, from 0 (its part faces away, or lies on the far side of the body)
 * to 1. The body stands on the axis x = 0, z = 0.
 */
export function facing({ place, out }, camera) {
  toCamera.copy(camera).sub(place).normalize()
  if (out) return MathUtils.clamp((out.dot(toCamera) + 0.3) / 0.3, 0, 1)
  const flat = Math.hypot(toCamera.x, toCamera.z)
  if (flat < 0.3) return 1
  const depth = (place.x * toCamera.x + place.z * toCamera.z) / flat
  return MathUtils.clamp((depth + BEHIND) / 0.05 + 1, 0, 1)
}

const known = new WeakMap()

/**
 * @param {{ meshes: import('three').Mesh[] }} part a loaded part
 * @returns {{ place: Vector3, out: Vector3 | null }} where the label is tied, and the direction
 *   the part faces
 */
export function anchorOf(part) {
  if (!known.has(part)) known.set(part, findAnchor(part.meshes))
  return known.get(part)
}

function findAnchor(meshes) {
  const places = []
  const normals = []
  const shares = []
  const total = meshes.reduce((sum, { geometry }) => sum + geometry.attributes.position.count, 0)
  const stride = Math.max(1, Math.floor(total / MOST_POINTS))
  for (const { geometry, matrixWorld } of meshes) {
    const { position, normal, _detail: detail } = geometry.attributes
    for (let i = 0; i < position.count; i += stride) {
      places.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(matrixWorld))
      normals.push(
        normal
          ? new Vector3().fromBufferAttribute(normal, i).transformDirection(matrixWorld)
          : new Vector3(),
      )
      // Light that reaches the point past its neighbours: 1 on the open side.
      shares.push(detail ? detail.getY(i) ** 2 + 0.02 : 1)
    }
  }
  const middle = new Vector3()
  const out = new Vector3()
  let weight = 0
  places.forEach((place, i) => {
    middle.add(place)
    out.addScaledVector(normals[i], shares[i])
    weight += shares[i]
  })
  middle.divideScalar(places.length)
  const oneSided = out.length() / weight
  out.normalize()
  const size = Math.max(...places.map((place) => place.distanceTo(middle)), 1e-6)
  let best = places[0]
  let most = -Infinity
  places.forEach((place, i) => {
    const open = oneSided > ONE_SIDED ? normals[i].dot(out) * shares[i] : 0
    const score = open - (1.6 * place.distanceTo(middle)) / size
    if (score > most) {
      most = score
      best = place
    }
  })
  return { place: best.clone(), out: oneSided > ONE_SIDED ? out : null }
}
