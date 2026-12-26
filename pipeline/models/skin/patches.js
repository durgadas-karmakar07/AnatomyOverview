// The patches of the man's original skin, one per named region, as single sheets.
//
// The exported model gives every patch a thickness, so each border there has a rim and an
// inner side. The source file still has the thin sheets, and those meet edge to edge.

import { join } from 'node:path'
import { openBlend } from '../blend.js'
import { readModel, smoothNormals } from '../mesh.js'

/**
 * @param {string} raw folder of the downloads
 * @returns {Promise<{ name: string, shape: object, matrix: number[] }[]>}
 */
export async function originalPatches(raw) {
  const blend = openBlend(join(raw, 'z-anatomy/extracted/Z-Anatomy/Startup.blend'))
  const { parts } = await readModel(join(raw, 'export/regions.glb'))
  return parts
    .filter((part) => !/hair|eyelash/i.test(part.name))
    .map(({ name, matrix }) => {
      const mesh = blend.mesh(name)
      if (!mesh) throw new Error(`no mesh for "${name}" in the source file`)
      const { positions, indices } = mesh
      const normals = smoothNormals(positions, indices)
      return { name, matrix, shape: { positions, normals, indices, detail: null, pattern: null } }
    })
}
