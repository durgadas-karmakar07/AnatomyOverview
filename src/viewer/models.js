// Turns a downloaded .glb into what the viewer draws and picks. Each part keeps its own mesh
// for picking and highlighting, while drawing goes through a few batched meshes per layer:
// thousands of separate draw calls would make the full body far too slow on phones.
import { BatchedMesh, Box3, Group, Matrix4, Mesh, Sphere } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { CENTER, MeshBVH, acceleratedRaycast } from 'three-mesh-bvh'
import { carriedBy, materialsFor } from './materials.js'

let loader = null

function gltfLoader() {
  loader ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  return loader
}

function buildBvh(geometry) {
  geometry.boundsTree ??= new MeshBVH(geometry, { strategy: CENTER, maxLeafTris: 10 })
}

const sphere = new Sphere()

// Picking uses a bounding volume tree per mesh. Building one for every part at once would
// freeze the page on large systems, so a tree is built the first time a ray comes near the
// part, and the rest are built while the browser is idle.
function lazyRaycast(raycaster, intersects) {
  const geometry = this.geometry
  if (!geometry.boundsTree) {
    if (!geometry.boundingSphere) geometry.computeBoundingSphere()
    sphere.copy(geometry.boundingSphere).applyMatrix4(this.matrixWorld)
    if (!raycaster.ray.intersectsSphere(sphere)) return
    buildBvh(geometry)
  }
  acceleratedRaycast.call(this, raycaster, intersects)
}

function prebuildBvh(meshes) {
  const queue = [...new Set(meshes.map((mesh) => mesh.geometry))]
  const whenIdle =
    window.requestIdleCallback ??
    ((callback) => setTimeout(() => callback({ timeRemaining: () => 8 }), 50))
  const step = (deadline) => {
    while (queue.length && deadline.timeRemaining() > 2) buildBvh(queue.pop())
    if (queue.length) whenIdle(step)
  }
  whenIdle(step)
}

/** Geometries can only share a batch when their attributes have the same layout. */
function layout(geometry) {
  const attributes = Object.entries(geometry.attributes).map(
    ([name, a]) => `${name}:${a.array.constructor.name}:${a.itemSize}:${a.normalized}`,
  )
  return `${attributes.sort().join('|')}|indexed:${Boolean(geometry.index)}`
}

// Left parts are mirrored copies of right parts. A mesh with a mirroring matrix is drawn
// with its face winding flipped, which a batch can only do for all its instances at once:
// mirrored parts get their own batch whose object matrix mirrors, and their instance
// matrices are mirrored back, so the batch as a whole is drawn flipped.
const MIRROR = new Matrix4().makeScale(-1, 1, 1)

/**
 * One batched mesh per layer, colour and attribute layout. Returns a group to draw for each
 * layer and, for every part, the batch instances that draw it, so a highlighted or hidden
 * part can be switched off there. Inner details are left out of the batches.
 */
function buildBatches(meshes, index) {
  const groups = new Map()
  for (const mesh of meshes) {
    const partId = mesh.userData.partId
    if (index.innerDetails.has(partId)) continue
    const layer = index.layers.get(partId)
    const colour = index.colours.get(partId)
    const mirrored = mesh.matrixWorld.determinant() < 0
    const key = [layer, colour, mirrored, layout(mesh.geometry)].join('\n')
    if (!groups.has(key)) groups.set(key, { layer, colour, mirrored, members: [] })
    groups.get(key).members.push(mesh)
  }

  const roots = new Map()
  const instances = new Map()
  const instanceMatrix = new Matrix4()
  for (const { layer, colour, mirrored, members } of groups.values()) {
    const geometries = [...new Set(members.map((mesh) => mesh.geometry))]
    let vertices = 0
    let indices = 0
    for (const geometry of geometries) {
      vertices += geometry.attributes.position.count
      indices += geometry.index?.count ?? 0
    }
    const batch = new BatchedMesh(
      members.length,
      vertices,
      indices,
      materialsFor(layer).get(colour, 'base', carriedBy(geometries[0])),
    )
    batch.matrixAutoUpdate = false
    if (mirrored) batch.matrix.copy(MIRROR)
    const geometryIds = new Map(
      geometries.map((geometry) => [geometry, batch.addGeometry(geometry)]),
    )
    const ids = members.map((mesh) => {
      const id = batch.addInstance(geometryIds.get(mesh.geometry))
      instanceMatrix.copy(mesh.matrixWorld)
      if (mirrored) instanceMatrix.premultiply(MIRROR)
      batch.setMatrixAt(id, instanceMatrix)
      const partId = mesh.userData.partId
      if (!instances.has(partId)) instances.set(partId, [])
      instances.get(partId).push({ batch, id })
      return id
    })
    // Picking tests the separate part meshes, which carry a bounding volume tree. The hits
    // are reported on the batch, which is in the scene, with the part id attached. Parts
    // switched off in the batch (highlighted, or on the hidden body side) are skipped.
    batch.raycast = (raycaster, intersects) => {
      const start = intersects.length
      members.forEach((mesh, i) => {
        if (batch.getVisibleAt(ids[i])) mesh.raycast(raycaster, intersects)
      })
      for (let i = start; i < intersects.length; i += 1) {
        intersects[i].partId = intersects[i].object.userData.partId
        intersects[i].object = batch
      }
    }
    if (!roots.has(layer)) roots.set(layer, new Group())
    roots.get(layer).add(batch)
  }
  return { roots, instances }
}

/**
 * Parses a system model. Every part mesh gets `userData.partId`, the id of the nearest node
 * listed in structures.json. Meshes outside the index (guide lines) are left out.
 */
export async function parseModel(buffer, systemId, index) {
  const gltf = await gltfLoader().parseAsync(buffer, '')

  // The glTF loader strips dots and spaces from object names, so the original node
  // name is read back from the file through the loader's associations.
  const { json, associations } = gltf.parser
  const nodeName = (object) => json.nodes[associations.get(object)?.nodes]?.name ?? null

  const meshes = []
  gltf.scene.traverse((object) => {
    if (!object.isMesh) return
    for (let node = object; node; node = node.parent) {
      const name = nodeName(node)
      const structure = name ? index.partByNode(systemId, name) : null
      if (structure) {
        object.userData.partId = structure.id
        object.raycast = lazyRaycast
        meshes.push(object)
        return
      }
    }
  })

  gltf.scene.updateMatrixWorld(true)
  const box = new Box3()
  for (const mesh of meshes) box.expandByObject(mesh)
  const { roots, instances } = buildBatches(meshes, index)
  prebuildBvh(meshes)
  return { meshes, layers: roots, instances, box }
}

export function disposeModel(model) {
  for (const root of model.layers.values()) {
    for (const batch of root.children) batch.dispose()
  }
  for (const mesh of model.meshes) {
    mesh.geometry.boundsTree = null
    mesh.geometry.dispose()
  }
}

// A part with a look of its own (highlighted, or kept solid while the rest is ghosted) is
// drawn by its own meshes, made once per part and shared with the outline effect.
const highlightMeshes = new WeakMap()

export function partMeshes(part) {
  let list = highlightMeshes.get(part)
  if (!list) {
    list = part.meshes.map((mesh) => {
      const copy = new Mesh(mesh.geometry)
      copy.matrixAutoUpdate = false
      copy.matrix.copy(mesh.matrixWorld)
      copy.matrixWorldNeedsUpdate = true
      copy.userData.partId = mesh.userData.partId
      copy.raycast = lazyRaycast
      // Drawn after ghosted glass, which has the default order 0.
      copy.renderOrder = 2
      return copy
    })
    highlightMeshes.set(part, list)
  }
  return list
}

/** Switches a part's copies in the batches on or off. */
export function setBatchedPartVisible(part, visible) {
  for (const { batch, id } of part.instances) batch.setVisibleAt(id, visible)
}
