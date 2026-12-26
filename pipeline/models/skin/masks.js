// The zones of the clean mesh (lips, nails, ears, lids and so on), as one number per point.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SKIN_POINTS } from './template.js'

const SIZE = 1024

/** Reads one zone picture as plain numbers (made by masks.py). */
export function readPicture(folder, name) {
  const bytes = readFileSync(join(folder, `${name}.bin`))
  if (bytes.length !== SIZE * SIZE) throw new Error(`${name}: not a ${SIZE} x ${SIZE} picture`)
  return bytes
}

/** Brightness (0 to 1) of a picture at a place of the texture map, blended between pixels. */
export function brightness(picture, u, v) {
  const x = Math.min(SIZE - 1.001, Math.max(0, u * SIZE - 0.5))
  const y = Math.min(SIZE - 1.001, Math.max(0, (1 - v) * SIZE - 0.5))
  const [cx, cy] = [Math.floor(x), Math.floor(y)]
  const [fx, fy] = [x - cx, y - cy]
  const at = cy * SIZE + cx
  const top = picture[at] * (1 - fx) + picture[at + 1] * fx
  const bottom = picture[at + SIZE] * (1 - fx) + picture[at + SIZE + 1] * fx
  return (top * (1 - fy) + bottom * fy) / 255
}

/**
 * @param {object} template from readTemplate
 * @param {string} folder with the pictures as plain numbers
 * @returns {(name: string) => Float32Array} zone value of every skin point
 */
export function readMasks(template, folder) {
  const known = new Map()
  return (name) => {
    if (!known.has(name)) {
      const picture = readPicture(folder, name)
      const sum = new Float32Array(SKIN_POINTS)
      const count = new Float32Array(SKIN_POINTS)
      template.quads.forEach((point, corner) => {
        const uv = template.quadUvs[corner] * 2
        sum[point] += brightness(picture, template.uvs[uv], template.uvs[uv + 1])
        count[point] += 1
      })
      known.set(
        name,
        sum.map((value, point) => (count[point] ? value / count[point] : 0)),
      )
    }
    return known.get(name)
  }
}
