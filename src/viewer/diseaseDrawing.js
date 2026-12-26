// The objects of one step of a disease page in the 3D view: germs or cells as instances of one
// light shape, the lines they follow, growing lumps, and the stain on the named body parts.
import {
  CatmullRomCurve3,
  Color,
  GreaterDepth,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  TubeGeometry,
  Vector3,
} from 'three'
import { grownAt, moverAt, moversIn } from './diseaseMotion.js'
import { lumpShape, shapeOf } from './diseaseShapes.js'
import { clearStains, setStain, setStainColour, setStainTime } from './diseaseStain.js'

/** Size of a germ or cell for each metre the camera stands away: always about 14 pixels. */
const UNIT = 0.0125

const helper = new Object3D()
const forward = new Vector3(0, 0, 1)
const ahead = new Vector3()
const nowhere = new Matrix4().makeScale(0, 0, 0)

const lumpShapes = []
const lumpOf = (i) => (lumpShapes[i % 3] ??= lumpShape(0.24, 4, (i % 3) * 2 + 1))

/** Things of the picture are looked at, not picked. */
function add(root, mesh, order) {
  mesh.renderOrder = order
  mesh.frustumCulled = false
  mesh.raycast = () => {}
  root.add(mesh)
  return mesh
}

export class StepDrawing {
  root = new Group()
  made = []

  constructor(plan, picture, distance) {
    this.plan = plan
    this.picture = picture
    this.unit = distance * UNIT
    const colour = new Color(plan.colour)

    this.movers = moversIn(picture, plan.movers.length, { unit: this.unit, relief: plan.relief })
    const solid = this.keep(
      new MeshStandardMaterial({
        color: colour.clone().lerp(new Color('#ffffff'), 0.25),
        emissive: colour,
        emissiveIntensity: 0.38,
        roughness: 0.42,
        // Drawn after the glass of the body, which is see-through too.
        transparent: true,
      }),
    )
    // Drawn a second time, faintly, where an organ covers them.
    const faint = this.keep(
      new MeshBasicMaterial({
        color: colour,
        transparent: true,
        opacity: 0.3,
        depthFunc: GreaterDepth,
        depthWrite: false,
      }),
    )
    this.instances = plan.movers.map((form, i) => {
      const count = this.movers.filter((mover) => mover.form === i).length
      if (!count) return []
      return [
        add(this.root, new InstancedMesh(shapeOf(form), faint, count), 4),
        add(this.root, new InstancedMesh(shapeOf(form), solid, count), 5),
      ]
    })

    const line = this.keep(
      new MeshBasicMaterial({
        color: colour,
        transparent: true,
        opacity: 0.4,
        depthTest: false,
        depthWrite: false,
      }),
    )
    this.trails = picture.flows.map(({ way }) => {
      const curve = new CatmullRomCurve3(way.map((place) => new Vector3(...place)))
      const steps = Math.min(400, way.length * 2)
      const shape = this.keep(new TubeGeometry(curve, steps, this.unit * 0.07, 5))
      add(this.root, new Mesh(shape, line), 3)
      return shape
    })

    const lump = this.keep(
      new MeshStandardMaterial({
        color: colour.clone().lerp(new Color('#d79be0'), 0.35),
        emissive: colour,
        emissiveIntensity: 0.35,
        roughness: 0.38,
        transparent: true,
      }),
    )
    this.lumps = picture.lumps.map(({ at }, i) => {
      const mesh = add(this.root, new Mesh(lumpOf(i), lump), 3)
      mesh.position.set(...at)
      return mesh
    })
  }

  keep(thing) {
    this.made.push(thing)
    return thing
  }

  /** Puts everything where it is at a share (0 to 1) of the step. */
  show(share, seconds) {
    setStainColour(this.plan.colour)
    setStainTime(seconds)
    this.showStains(share)
    this.showMovers(share, seconds)
    const drawn = Math.min(1, share / 0.55)
    for (const shape of this.trails) {
      shape.setDrawRange(0, Math.floor((shape.index.count * drawn) / 30) * 30)
    }
    this.lumps.forEach((mesh, i) => {
      const lump = this.picture.lumps[i]
      const pulse = 1 + 0.025 * Math.sin(seconds * 2 + i)
      mesh.scale.setScalar(Math.max(0.0001, lump.radius * grownAt(lump, share) * pulse))
    })
  }

  showStains(share) {
    const { groups, relief } = this.plan
    const heals = relief !== null
    const deepest = Math.min(...groups.map(({ depth }) => depth))
    groups.forEach(({ key, glass, depth }, i) => {
      const covers = depth > deepest
      const stain = this.picture.stains.find((each) => each.key === key)
      if (!stain) {
        setStain(i)
        return
      }
      const grown = grownAt(stain, share)
      setStain(i, stain.places, {
        patches: stain.patches,
        clouds: stain.clouds,
        // Stain grows by its reach; when it fades it also gets paler.
        grown: heals ? 0.35 + 0.65 * grown : grown,
        strength: Math.min(1, grown * (heals ? 1.4 : 6)),
        // Stain on the skin must not hide the organs that the step is about.
        glass: glass ? (covers ? 0.22 : 0.66) : 0,
      })
    })
  }

  showMovers(share, seconds) {
    const next = this.instances.map(() => 0)
    for (const mover of this.movers) {
      const { place, ahead: way, size } = moverAt(mover, share, seconds)
      let matrix = nowhere
      if (size > 0.001) {
        helper.position.set(...place)
        helper.quaternion.setFromUnitVectors(forward, ahead.set(...way).normalize())
        helper.rotateZ(mover.phase + seconds * 0.4)
        helper.scale.setScalar(size * this.unit)
        helper.updateMatrix()
        matrix = helper.matrix
      }
      for (const mesh of this.instances[mover.form]) mesh.setMatrixAt(next[mover.form], matrix)
      next[mover.form] += 1
    }
    for (const mesh of this.instances.flat()) mesh.instanceMatrix.needsUpdate = true
  }

  dispose() {
    clearStains()
    this.instances.flat().forEach((mesh) => mesh.dispose())
    this.made.forEach((thing) => thing.dispose())
  }
}
