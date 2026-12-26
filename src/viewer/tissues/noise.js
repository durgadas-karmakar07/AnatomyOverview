// One small block of noise, made in the browser once and shared by every tissue. Reading a
// texture is far cheaper than working noise out per pixel, and the graphics chip averages it
// when it gets smaller than a pixel, so fine grain never flickers from far away.
import {
  Data3DTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGBAFormat,
  RepeatWrapping,
  UnsignedByteType,
} from 'three'

/** Noise cells along one side of the block; the shaders use this to turn metres into cells. */
export const NOISE_CELLS = 16

/** Small repeatable random numbers, so the body looks the same on every visit. */
function randomNumbers(seed) {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10)

/** Soft noise from random numbers on a lattice that repeats at the edges of the block. */
function softNoise(size, cells, seed) {
  const random = randomNumbers(seed)
  const lattice = Float32Array.from({ length: cells ** 3 }, random)
  const steps = Array.from({ length: size }, (_, i) => {
    const at = (i / size) * cells
    const cell = Math.floor(at)
    return [cell, (cell + 1) % cells, ease(at - cell)]
  })
  const at = (x, y, z) => lattice[x + cells * (y + cells * z)]
  const mix = (a, b, t) => a + (b - a) * t
  return (x, y, z) => {
    const [x0, x1, u] = steps[x]
    const [y0, y1, v] = steps[y]
    const [z0, z1, w] = steps[z]
    return mix(
      mix(mix(at(x0, y0, z0), at(x1, y0, z0), u), mix(at(x0, y1, z0), at(x1, y1, z0), u), v),
      mix(mix(at(x0, y0, z1), at(x1, y0, z1), u), mix(at(x0, y1, z1), at(x1, y1, z1), u), v),
      w,
    )
  }
}

/** Distances to the nearest and second nearest of points scattered one per cell. */
function cellNoise(size, cells, seed) {
  const random = randomNumbers(seed)
  const points = Float32Array.from({ length: cells ** 3 * 3 }, random)
  const wrap = (n) => (n + cells) % cells
  return (x, y, z) => {
    const [px, py, pz] = [(x / size) * cells, (y / size) * cells, (z / size) * cells]
    const [cx, cy, cz] = [Math.floor(px), Math.floor(py), Math.floor(pz)]
    let first = 9
    let second = 9
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const at = (wrap(cx + dx) + cells * (wrap(cy + dy) + cells * wrap(cz + dz))) * 3
          const ax = cx + dx + points[at] - px
          const ay = cy + dy + points[at + 1] - py
          const az = cz + dz + points[at + 2] - pz
          const distance = ax * ax + ay * ay + az * az
          if (distance < first) {
            second = first
            first = distance
          } else if (distance < second) second = distance
        }
      }
    }
    return [Math.sqrt(first), Math.sqrt(second)]
  }
}

/**
 * The noise block. Red and green: soft noise with 16 cells a side, independent of each
 * other. Blue: distance to the nearest of 8 scattered points a side (round cells). Alpha: how
 * far a place is from the border between two cells (0 on the border).
 */
function makeNoise(size) {
  const data = new Uint8Array(size ** 3 * 4)
  const red = softNoise(size, NOISE_CELLS, 11)
  const green = softNoise(size, NOISE_CELLS, 29)
  const cell = cellNoise(size, NOISE_CELLS / 2, 47)
  let i = 0
  for (let z = 0; z < size; z += 1) {
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const [first, second] = cell(x, y, z)
        data[i] = red(x, y, z) * 255
        data[i + 1] = green(x, y, z) * 255
        data[i + 2] = Math.min(1, first) * 255
        data[i + 3] = Math.min(1, (second - first) * 1.4) * 255
        i += 4
      }
    }
  }
  const texture = new Data3DTexture(data, size, size, size)
  texture.format = RGBAFormat
  texture.type = UnsignedByteType
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.wrapR = RepeatWrapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.unpackAlignment = 4
  texture.needsUpdate = true
  return texture
}

let block = null

/** The shared noise block; phones get a coarser one that is eight times quicker to make. */
export function noiseBlock(light) {
  block ??= makeNoise(light ? 32 : 64)
  return block
}
