// Takes a picture of the 3D view for a diagram, cut to what is on it, and finds out which parts
// can be seen where.
import { Color, Raycaster, Vector2 } from 'three'
import { firstPart } from '../viewer/picking.js'
import { stage } from '../viewer/stage.js'
import { useViewer } from '../viewer/store.js'

/** Height of the small picture that finds the edges of the body, in pixels. */
const SMALL = 220
/** Rays across the picture that look for parts. */
const RAYS = 58
const WHOLE = { x: 0, y: 0, width: 1, height: 1 }

/**
 * Draws a share of the view once, at any size and on a clear background, and puts the renderer
 * back as it was. The view cube, the outlines and the labels are not part of the scene.
 */
function draw(crop, height) {
  const { gl, scene, camera, size, viewport, invalidate } = stage.get()
  const aspect = size.width / size.height
  const most = Math.min(gl.capabilities.maxTextureSize, 8192)
  const shape = (crop.width / crop.height) * aspect
  const tall = Math.round(Math.min(height, most, most / shape))
  const wide = Math.max(1, Math.round(tall * shape))
  const full = { width: wide / crop.width, height: tall / crop.height }
  const before = { clear: gl.autoClear, alpha: gl.getClearAlpha() }
  const colour = gl.getClearColor(new Color())
  const picture = document.createElement('canvas')
  picture.width = wide
  picture.height = tall
  try {
    gl.setPixelRatio(1)
    gl.setSize(wide, tall, false)
    camera.setViewOffset(
      full.width,
      full.height,
      crop.x * full.width,
      crop.y * full.height,
      wide,
      tall,
    )
    gl.autoClear = true
    gl.setClearColor(0x000000, 0)
    gl.setRenderTarget(null)
    gl.render(scene, camera)
    picture.getContext('2d').drawImage(gl.domElement, 0, 0)
  } finally {
    camera.clearViewOffset()
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    gl.autoClear = before.clear
    gl.setClearColor(colour, before.alpha)
    gl.setPixelRatio(viewport.dpr)
    gl.setSize(size.width, size.height, false)
    invalidate()
  }
  return picture
}

const alphaOf = (picture) => {
  const { width, height } = picture
  const { data } = picture.getContext('2d').getImageData(0, 0, width, height)
  return (x, y) => data[(y * width + x) * 4 + 3]
}

/** The share of the view that has something on it, with a little room, or null. */
function cropOf(picture) {
  const { width, height } = picture
  const alpha = alphaOf(picture)
  let [left, top, right, bottom] = [width, height, -1, -1]
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (alpha(x, y) < 24) continue
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
  }
  if (right < left) return null
  const x = Math.max(0, left - 2) / width
  const y = Math.max(0, top - 2) / height
  return {
    x,
    y,
    width: Math.min(1, (right + 3) / width) - x,
    height: Math.min(1, (bottom + 3) / height) - y,
  }
}

/** The parts seen in the crop: id -> the places on a grid where a ray meets them first. */
function lookAt(crop, picture) {
  const state = useViewer.getState()
  const { scene, camera } = stage.get()
  const body = scene.getObjectByName('body')
  const alpha = alphaOf(picture)
  const rows = Math.max(8, Math.round((RAYS * picture.height) / picture.width))
  const ray = new Raycaster()
  ray.firstHitOnly = true
  const point = new Vector2()
  const cells = new Map()
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < RAYS; column += 1) {
      const u = (column + 0.5) / RAYS
      const v = (row + 0.5) / rows
      if (alpha(Math.floor(u * picture.width), Math.floor(v * picture.height)) < 100) continue
      point.set((crop.x + u * crop.width) * 2 - 1, 1 - (crop.y + v * crop.height) * 2)
      ray.setFromCamera(point, camera)
      const id = firstPart(ray.intersectObject(body, true), state)
      if (!id) continue
      if (!cells.has(id)) cells.set(id, [])
      cells.get(id).push([column, row])
    }
  }
  return { cells, columns: RAYS, rows }
}

/** Looks at the view as it is now: { crop, aspect, cells, columns, rows }, or null when empty. */
export function survey() {
  const crop = cropOf(draw(WHOLE, SMALL))
  if (!crop) return null
  const small = draw(crop, SMALL)
  return { crop, aspect: small.width / small.height, ...lookAt(crop, small) }
}

/**
 * The picture for the page, `height` pixels tall, on its paper, or on none when `paper` is null.
 * Light paper gets a thin line of ink where the picture changes, like a drawing.
 */
export function pictureFor(crop, height, { paper, ink = 0 }) {
  const picture = draw(crop, height)
  const page = document.createElement('canvas')
  page.width = picture.width
  page.height = picture.height
  const context = page.getContext('2d', { willReadFrequently: ink > 0 })
  if (paper) {
    context.fillStyle = paper
    context.fillRect(0, 0, page.width, page.height)
  }
  context.drawImage(picture, 0, 0)
  if (ink) drawInk(context, page.width, page.height, ink)
  return page
}

/** Darkens every pixel by how much the light changes around it (the Sobel operator). */
function drawInk(context, width, height, strength) {
  const image = context.getImageData(0, 0, width, height)
  const { data } = image
  const light = new Float32Array(width * height)
  for (let i = 0; i < light.length; i += 1) {
    const colour = (0.3 * data[i * 4] + 0.59 * data[i * 4 + 1] + 0.11 * data[i * 4 + 2]) / 255
    // What is clear counts as white paper.
    const cover = data[i * 4 + 3] / 255
    light[i] = colour * cover + 1 - cover
  }
  const step = Math.max(1, Math.round(height / 1400))
  for (let y = step; y < height - step; y += 1) {
    for (let x = step; x < width - step; x += 1) {
      const i = y * width + x
      const up = i - step * width
      const down = i + step * width
      const across =
        light[up + step] +
        2 * light[i + step] +
        light[down + step] -
        light[up - step] -
        2 * light[i - step] -
        light[down - step]
      const along =
        light[down - step] +
        2 * light[down] +
        light[down + step] -
        light[up - step] -
        2 * light[up] -
        light[up + step]
      const edge = Math.min(1, Math.max(0, Math.hypot(across, along) - 0.25) * strength)
      if (edge <= 0) continue
      const keep = 1 - 0.75 * edge
      data[i * 4] *= keep
      data[i * 4 + 1] *= keep
      data[i * 4 + 2] *= keep
    }
  }
  context.putImageData(image, 0, 0)
}
