import { describe, expect, it } from 'vitest'
import { meshNodeNames, missingNames, readGlbJson } from '../pipeline/models/compress.js'

function glb(json) {
  let text = JSON.stringify(json)
  while (text.length % 4) text += ' '
  const body = Buffer.from(text, 'utf8')
  const header = Buffer.alloc(20)
  header.writeUInt32LE(0x46546c67, 0)
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(20 + body.length, 8)
  header.writeUInt32LE(body.length, 12)
  header.writeUInt32LE(0x4e4f534a, 16)
  return Buffer.concat([header, body])
}

describe('compress helpers', () => {
  const gltf = {
    asset: { version: '2.0' },
    nodes: [
      { name: 'Femur.l', mesh: 0 },
      { name: 'Group' },
      { mesh: 1 },
      { name: 'Femur.r', mesh: 0 },
    ],
  }

  it('reads the JSON chunk of a .glb', () => {
    expect(readGlbJson(glb(gltf))).toEqual(gltf)
  })

  it('rejects a file that is not a .glb', () => {
    expect(() => readGlbJson(Buffer.from('not a model at all'))).toThrow('not a .glb file')
  })

  it('lists only named nodes that carry a mesh', () => {
    expect(meshNodeNames(gltf)).toEqual(['Femur.l', 'Femur.r'])
  })

  it('reports names lost between two versions', () => {
    expect(missingNames(['A', 'B', 'C'], ['C', 'A'])).toEqual(['B'])
    expect(missingNames(['A'], ['A'])).toEqual([])
  })
})
