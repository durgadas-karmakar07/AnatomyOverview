// The objects of an animation in the 3D view. The parts that move keep their own meshes and
// get keys to go between (morph targets), so the movement itself costs nothing to work out;
// blood, air and signals are instances of one ball.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  GreaterDepth,
  Group,
  InstancedMesh,
  Matrix3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  Vector3,
} from 'three'
import { chestRig } from '../motion/chest.js'
import { dotAt, flowsOf } from '../motion/flows.js'
import { heartRig } from '../motion/heart.js'
import { jointRig } from '../motion/joints.js'
import { poseAt } from '../motion/motions.js'
import { pointsOfMesh, roadsFor } from './bodyPoints.js'
import { setWork } from './materials.js'
import { partMeshes } from './models.js'

/** Tones of the dots, in the order of TONES in motion/flows.js. */
const COLOURS = ['#4f7dff', '#ff4a3d', '#bfe8ff', '#ffd54a'].map((colour) => new Color(colour))

const place = new Vector3()

/** The normals of a mesh in the space of the body. */
function normalsOfMesh(mesh) {
  const { normal } = mesh.geometry.attributes
  const turn = new Matrix3().getNormalMatrix(mesh.matrixWorld)
  const normals = new Float32Array(normal.count * 3)
  for (let i = 0; i < normal.count; i += 1) {
    place
      .fromBufferAttribute(normal, i)
      .applyMatrix3(turn)
      .normalize()
      .toArray(normals, i * 3)
  }
  return normals
}

/** Changes in the space of the body as changes in the space of a mesh. */
function toMesh(changes, matrix) {
  for (let i = 0; i < changes.length; i += 3) {
    place.fromArray(changes, i).applyMatrix3(matrix).toArray(changes, i)
  }
  return changes
}

function rigFor(motion, { index, roads, moving, ribs, lungs }) {
  const { geo } = roads
  if (motion.joint) return jointRig(motion.joint, geo, index)
  return motion.id === 'breathing' ? chestRig(geo, moving, { ribs, lungs }) : heartRig(geo, moving)
}

export class MotionDrawing {
  root = new Group()
  moved = []
  time = null

  constructor(motion, { lit, moving, looks, ribs, lungs }, { index, body, parts, phoneLike }) {
    this.motion = motion
    const roads = roadsFor({ body, index, parts })
    this.rig = rigFor(motion, { index, roads, moving, ribs, lungs })
    for (const id of moving) {
      const part = parts.get(id)
      if (!part) continue
      part.meshes.forEach((mesh, i) => this.attach(partMeshes(part)[i], mesh, id, looks[id]))
    }
    this.flows = flowsOf(motion.flows, roads, { few: phoneLike, geo: roads.geo, ids: lit })
    this.addDots()
  }

  /** Gives one mesh its keys. The form it shares with others is not touched. */
  attach(mesh, source, id, look) {
    const shape = this.rig.shape(id, pointsOfMesh(source, Infinity), normalsOfMesh(source))
    if (!shape) return
    const before = { geometry: mesh.geometry, raycast: mesh.raycast, order: mesh.renderOrder }
    const geometry = new BufferGeometry()
    geometry.setIndex(before.geometry.index)
    for (const [name, list] of Object.entries(before.geometry.attributes)) {
      geometry.setAttribute(name, list)
    }
    const back = new Matrix3().setFromMatrix4(new Matrix4().copy(source.matrixWorld).invert())
    const list = (changes) => changes.map((each) => new BufferAttribute(toMesh(each, back), 3))
    geometry.morphTargetsRelative = true
    geometry.morphAttributes.position = list(shape.places)
    if (shape.normals) {
      const turn = new Matrix3().setFromMatrix4(source.matrixWorld).transpose()
      const size = Math.cbrt(Math.abs(turn.determinant())) || 1
      geometry.morphAttributes.normal = shape.normals.map(
        (each) => new BufferAttribute(toMesh(each, turn.clone().multiplyScalar(1 / size)), 3),
      )
    }
    geometry.computeBoundingSphere()
    mesh.geometry = geometry
    mesh.updateMorphTargets()
    // The moved form is picked, not the resting one that the search tree was built for.
    mesh.raycast = Mesh.prototype.raycast
    mesh.frustumCulled = false
    if (look === 'glass') mesh.renderOrder = 3
    this.moved.push({ mesh, before, keys: shape.keys })
  }

  addDots() {
    const count = this.flows.reduce((sum, { dots }) => sum + dots.length, 0)
    this.made = []
    this.dots = []
    if (!count) return
    const ball = new SphereGeometry(1, 12, 9)
    // Dots that are only a few pixels wide shine by themselves.
    const solid = this.flows[0].bright
      ? new MeshBasicMaterial({ transparent: true, toneMapped: false })
      : new MeshStandardMaterial({ roughness: 0.35, transparent: true })
    // Drawn a second time, faintly, where something covers them.
    const faint = new MeshBasicMaterial({
      transparent: true,
      opacity: 0.38,
      depthFunc: GreaterDepth,
      depthWrite: false,
    })
    this.made.push(ball, solid, faint)
    this.dots = [faint, solid].map((material, i) => {
      const mesh = new InstancedMesh(ball, material, count)
      mesh.frustumCulled = false
      mesh.renderOrder = 4 + i
      mesh.raycast = () => {}
      for (let k = 0; k < count; k += 1) mesh.setColorAt(k, COLOURS[0])
      this.root.add(mesh)
      return mesh
    })
  }

  /** Shows a moment of the animation: { share, turns }. */
  show(time) {
    const { keys, glow } = poseAt(this.motion, time, this.rig.count)
    for (const { mesh, keys: own } of this.moved) {
      own.forEach((key, i) => {
        mesh.morphTargetInfluences[i] = keys[key]
      })
    }
    setWork(glow)
    if (!this.dots.length) return
    const matrix = new Matrix4()
    let next = 0
    for (const flow of this.flows) {
      for (let k = 0; k < flow.dots.length; k += 1, next += 1) {
        const { place: at, size, tone } = dotAt(flow, k, time)
        matrix.makeScale(size, size, size).setPosition(...at)
        for (const mesh of this.dots) {
          mesh.setMatrixAt(next, matrix)
          mesh.setColorAt(next, COLOURS[tone])
        }
      }
    }
    for (const mesh of this.dots) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor.needsUpdate = true
    }
  }

  dispose() {
    setWork([0, 0])
    for (const { mesh, before } of this.moved) {
      const { geometry } = mesh
      mesh.geometry = before.geometry
      mesh.raycast = before.raycast
      mesh.renderOrder = before.order
      mesh.frustumCulled = true
      mesh.updateMorphTargets()
      // Only the keys go away: the rest belongs to the model.
      for (const name of Object.keys(geometry.attributes)) geometry.deleteAttribute(name)
      geometry.setIndex(null)
      geometry.dispose()
    }
    for (const mesh of this.dots) mesh.dispose()
    for (const thing of this.made) thing.dispose()
  }
}
