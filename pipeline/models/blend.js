// Reads meshes straight out of an uncompressed .blend file, without Blender. The exported
// models carry no materials, but the original marks which faces of a muscle are tendon, which
// faces of a tooth are root, and so on. This brings that back.
//
// A .blend file is a list of blocks. The last one (DNA1) describes every structure in the
// file, so fields are found by name and the reader does not depend on the Blender version.

import { readFileSync } from 'node:fs'
import { BufferAttribute, BufferGeometry, Vector3 } from 'three'
import { MeshBVH } from 'three-mesh-bvh/src/index.js'

const BLOCK_HEADER = 24

// Layer types of a mesh (CustomData), in the numbering of Blender's file format.
const LAYER = { material: 11, uvOld: 16, vertex: 0, face: 25, corner: 26, vector: 48, uv: 49 }

class Blend {
  constructor(buffer) {
    this.buffer = buffer
    const magic = buffer.toString('latin1', 0, 12)
    if (!magic.startsWith('BLENDER-v')) {
      throw new Error('not an uncompressed 64-bit little-endian .blend file')
    }
    this.version = Number(magic.slice(9, 12))
    // Blocks point at each other by the address they had in memory. Every data block (a mesh,
    // an object) is followed by its own arrays, and only the data blocks have addresses that
    // are unique in the whole file: arrays are looked up among those of their owner first.
    this.byAddress = new Map()
    this.blocks = []
    let dna = null
    let owner = null
    for (let at = 12; at + BLOCK_HEADER <= buffer.length;) {
      const code = buffer.toString('latin1', at, at + 4).replace(/\0+$/, '')
      const length = buffer.readInt32LE(at + 4)
      const block = {
        code,
        length,
        address: buffer.readBigUInt64LE(at + 8),
        struct: buffer.readInt32LE(at + 16),
        count: buffer.readInt32LE(at + 20),
        start: at + BLOCK_HEADER,
      }
      if (code === 'ENDB') break
      if (code === 'DNA1') dna = block
      this.blocks.push(block)
      if (code === 'DATA' && owner) {
        block.owner = owner
        owner.arrays.set(block.address, block)
      } else {
        block.arrays = new Map()
        this.byAddress.set(block.address, block)
        owner = block
      }
      at = block.start + length
    }
    if (!dna) throw new Error('the .blend file has no structure description')
    this.readStructures(dna)
  }

  readStructures(dna) {
    const { buffer } = this
    let at = dna.start + 4 // "SDNA"
    const align = () => {
      at = dna.start + Math.ceil((at - dna.start) / 4) * 4
    }
    const strings = () => {
      at += 4 // "NAME" or "TYPE"
      const count = buffer.readInt32LE(at)
      at += 4
      const list = []
      for (let i = 0; i < count; i += 1) {
        const end = buffer.indexOf(0, at)
        list.push(buffer.toString('latin1', at, end))
        at = end + 1
      }
      align()
      return list
    }
    const names = strings()
    const types = strings()
    at += 4 // "TLEN"
    const sizes = types.map((_, i) => buffer.readUInt16LE(at + i * 2))
    at += types.length * 2
    align()
    at += 4 // "STRC"
    const count = buffer.readInt32LE(at)
    at += 4
    /** Structures by name: { size, fields: Map<field name, { offset, pointer }> } */
    this.structs = new Map()
    this.structNames = []
    for (let i = 0; i < count; i += 1) {
      const type = types[buffer.readUInt16LE(at)]
      const size = sizes[buffer.readUInt16LE(at)]
      const fieldCount = buffer.readUInt16LE(at + 2)
      at += 4
      const fields = new Map()
      let offset = 0
      for (let f = 0; f < fieldCount; f += 1) {
        const fieldSize = sizes[buffer.readUInt16LE(at)]
        const fieldType = types[buffer.readUInt16LE(at)]
        const raw = names[buffer.readUInt16LE(at + 2)]
        at += 4
        const pointer = raw.startsWith('*') || raw.startsWith('(')
        const repeat = [...raw.matchAll(/\[(\d+)\]/g)].reduce((n, m) => n * Number(m[1]), 1)
        fields.set(raw.replace(/^[*(]+/, '').replace(/[[)].*$/, ''), {
          offset,
          pointer,
          type: fieldType,
        })
        offset += (pointer ? 8 : fieldSize) * repeat
      }
      this.structs.set(type, { size, fields })
      this.structNames.push(type)
    }
  }

  /** Where a field lies inside a structure; `path` goes into nested structures. */
  offset(struct, path) {
    let at = 0
    let current = struct
    for (const name of path.split('.')) {
      const field = this.structs.get(current)?.fields.get(name)
      if (!field) throw new Error(`the .blend file has no ${struct}.${path}`)
      at += field.offset
      current = field.type
    }
    return at
  }

  has(struct, name) {
    return Boolean(this.structs.get(struct)?.fields.has(name))
  }

  int(block, struct, path, index = 0) {
    const at = block.start + index * this.structs.get(struct).size + this.offset(struct, path)
    return this.buffer.readInt32LE(at)
  }

  pointer(block, struct, path, index = 0) {
    const at = block.start + index * this.structs.get(struct).size + this.offset(struct, path)
    return this.follow(block, this.buffer.readBigUInt64LE(at))
  }

  /** The block an address stands for, seen from another block. */
  follow(from, address) {
    return (from.owner ?? from).arrays.get(address) ?? this.byAddress.get(address) ?? null
  }

  text(at, limit) {
    const end = this.buffer.indexOf(0, at)
    return this.buffer.toString('utf8', at, Math.min(end, at + limit))
  }

  /** The name of a data block, without its two-letter type. */
  idName(block) {
    return this.text(block.start + this.offset('ID', 'name') + 2, 64)
  }

  /** The names of the materials a mesh or an object lists, in slot order. */
  materials(block, struct, count) {
    const list = this.pointer(block, struct, 'mat')
    if (!list) return []
    return Array.from({ length: Math.min(count, list.length / 8) }, (_, i) => {
      const material = this.follow(list, this.buffer.readBigUInt64LE(list.start + i * 8))
      return material ? this.idName(material) : null
    })
  }

  /** The layers of one CustomData field of a mesh: { type, name, data }. */
  layers(mesh, field) {
    const count = this.int(mesh, 'Mesh', `${field}.totlayer`)
    const list = this.pointer(mesh, 'Mesh', `${field}.layers`)
    if (!list) return []
    const { size } = this.structs.get('CustomDataLayer')
    return Array.from({ length: count }, (_, i) => ({
      type: this.int(list, 'CustomDataLayer', 'type', i),
      name: this.text(list.start + i * size + this.offset('CustomDataLayer', 'name'), 68),
      data: this.pointer(list, 'CustomDataLayer', 'data', i),
    }))
  }
}

/** Blender points up along z; glTF points up along y. */
const toGltf = (x, y, z) => [x, z, -y]

function readMesh(blend, block) {
  const { buffer } = blend
  const totals = Object.fromEntries(
    ['totvert', 'totpoly', 'totloop'].map((name) => [name, blend.int(block, 'Mesh', name)]),
  )
  const vertexLayers = blend.layers(block, 'vdata')
  const cornerLayers = blend.layers(block, 'ldata')
  const faceLayers = blend.layers(block, 'pdata')

  const positions = new Float32Array(totals.totvert * 3)
  const old = vertexLayers.find((layer) => layer.type === LAYER.vertex && layer.data)
  const modern = vertexLayers.find((layer) => layer.name === 'position' && layer.data)
  const source = modern ?? old
  if (!source) return null
  const stride = modern ? 12 : source.data.length / totals.totvert
  for (let v = 0; v < totals.totvert; v += 1) {
    const at = source.data.start + v * stride
    positions.set(
      toGltf(buffer.readFloatLE(at), buffer.readFloatLE(at + 4), buffer.readFloatLE(at + 8)),
      v * 3,
    )
  }

  const corners = cornerLayers.find((layer) => layer.type === LAYER.corner && layer.data)?.data
  const faces = faceLayers.find((layer) => layer.type === LAYER.face && layer.data)?.data
  if (!corners || !faces) return null
  const materialLayer = faceLayers.find(
    (layer) => layer.type === LAYER.material && layer.name === 'material_index' && layer.data,
  )
  const indices = []
  const material = []
  const triangleCorners = []
  for (let f = 0; f < totals.totpoly; f += 1) {
    const at = faces.start + f * 12
    const start = buffer.readInt32LE(at)
    const count = buffer.readInt32LE(at + 4)
    const slot = materialLayer
      ? buffer.readInt32LE(materialLayer.data.start + f * 4)
      : buffer.readInt16LE(at + 8)
    for (let c = 1; c + 1 < count; c += 1) {
      const loop = [start, start + c, start + c + 1]
      for (const each of loop) indices.push(buffer.readUInt32LE(corners.start + each * 8))
      triangleCorners.push(...loop)
      material.push(slot)
    }
  }

  const uvLayer = cornerLayers.find(
    (layer) => (layer.type === LAYER.uv || layer.type === LAYER.uvOld) && layer.data,
  )
  return {
    positions,
    indices: Uint32Array.from(indices),
    material: Uint16Array.from(material),
    /** Texture coordinates of each triangle corner, when the mesh has them. */
    uv: uvLayer
      ? Float32Array.from(
          triangleCorners.flatMap((loop) => {
            const size = uvLayer.type === LAYER.uv ? 8 : 12
            const at = uvLayer.data.start + loop * size
            return [buffer.readFloatLE(at), buffer.readFloatLE(at + 4)]
          }),
        )
      : null,
  }
}

/**
 * Opens a .blend file. `mesh(objectName)` gives an object's own mesh (before modifiers) in
 * glTF axes, with the material name of every triangle.
 */
export function openBlend(file) {
  const blend = new Blend(readFileSync(file))
  const objects = new Map()
  for (const block of blend.blocks) {
    if (block.code !== 'OB') continue
    const data = blend.pointer(block, 'Object', 'data')
    if (data?.code === 'ME') objects.set(blend.idName(block), { block, data })
  }
  const cache = new Map()
  return {
    version: blend.version,
    names: () => [...objects.keys()],
    /** The name of the mesh an object uses; mirrored objects share one mesh. */
    meshName: (name) => (objects.has(name) ? blend.idName(objects.get(name).data) : null),
    mesh(name) {
      const object = objects.get(name)
      if (!object) return null
      if (!cache.has(object.data)) {
        const mesh = readMesh(blend, object.data)
        const slots = blend.buffer.readInt16LE(object.data.start + blend.offset('Mesh', 'totcol'))
        if (mesh) mesh.materials = blend.materials(object.data, 'Mesh', slots)
        cache.set(object.data, mesh)
      }
      const mesh = cache.get(object.data)
      if (!mesh) return null
      // A slot can take its material from the object instead of from the mesh.
      const own = blend.materials(
        object.block,
        'Object',
        blend.int(object.block, 'Object', 'totcol'),
      )
      const materials = mesh.materials.map((material, i) => material ?? own[i] ?? null)
      return { ...mesh, materials: materials.length ? materials : own }
    },
  }
}

/**
 * Which material the original gives each triangle of an exported shape: the material of the
 * nearest original triangle. The export may have more triangles than the original, because
 * modifiers were applied, so triangles are matched by place and not by number.
 * @returns {(string | null)[] | null} one name per triangle, or null without an original
 */
export function trianglesByMaterial(shape, original) {
  if (!original?.indices.length) return null
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(original.positions, 3))
  geometry.setIndex(new BufferAttribute(Uint32Array.from(original.indices), 1))
  const tree = new MeshBVH(geometry, { indirect: true, maxLeafTris: 6 })
  const center = new Vector3()
  const hit = {}
  const out = []
  for (let i = 0; i < shape.indices.length; i += 3) {
    center.set(0, 0, 0)
    for (let c = 0; c < 3; c += 1) {
      const v = shape.indices[i + c] * 3
      center.x += shape.positions[v] / 3
      center.y += shape.positions[v + 1] / 3
      center.z += shape.positions[v + 2] / 3
    }
    tree.closestPointToPoint(center, hit)
    out.push(original.materials[original.material[hit.faceIndex]] ?? null)
  }
  return out
}
