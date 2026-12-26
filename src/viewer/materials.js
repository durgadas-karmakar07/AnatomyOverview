// One set of materials per layer, so each layer can fade on its own.
// Parts drawn on their own (highlighted, or kept solid while the rest is ghosted) use
// copies of the layer's materials: "hover", "selected" and "marked" (disease pages) with a soft
// glow, "focus" plain. In animations "work0" and "work1" glow while those muscles work, and
// "glass" shows what lies inside.
import { DoubleSide, FrontSide, MeshPhysicalMaterial, MeshStandardMaterial } from 'three'
import { FIRST_TONE, SKIN_TONES, baseColour, isSheet, partAlpha, toneColour } from './colours.js'
import { browserEnv, isPhoneLike } from './quality.js'
import { SKIN_VALUES, surfaceFor } from './surface.js'
import { paintTissue } from './tissues/shader.js'
import { GHOST_OPACITY } from './visibility.js'

/** Walls that are looked through in an animation. */
const GLASS_ALPHA = 0.28

const ACCENT = '#5ee6d6'

/** Phones get plainer materials; read once, when the first material is made. */
let light = null

const GLOW = {
  hover: { color: '#ffffff', intensity: 0.14 },
  selected: { color: ACCENT, intensity: 0.32 },
  marked: { color: '#ff3b30', intensity: 0.38 },
  work0: { color: '#ff5a36', intensity: 0 },
  work1: { color: '#ff5a36', intensity: 0 },
}

/** The materials of the two groups of muscles that work in turns. */
const workers = { work0: new Set(), work1: new Set() }
/** Glow of a muscle that works as hard as it can. */
const WORK_GLOW = 0.42

/** How much the two groups work now, each from 0 to 1. */
export function setWork(amounts) {
  amounts.forEach((amount, i) => {
    for (const material of workers[`work${i}`]) material.emissiveIntensity = amount * WORK_GLOW
  })
}

const OWN_MESH_LOOKS = new Set(['focus', 'glass', ...Object.keys(GLOW)])

/** A highlighted covering sheet is drawn more solid, so it can be seen while it is picked. */
const HIGHLIGHTED_SHEET_ALPHA = 0.6

/** Switches a shader variant on or off (see tissues/shader.js). */
function setVariant(material, name, on) {
  if (Boolean(material.defines[name] !== undefined) === on) return
  if (on) material.defines[name] = ''
  else delete material.defines[name]
  material.needsUpdate = true
}

function applyLook(material, { opacity: layerOpacity, ghosted, half, edges }) {
  const ownMesh = material.userData.ownMesh
  setVariant(material, 'HALF', half)
  setVariant(material, 'XRAY', edges)
  // Through the cut of the half view the inside of a part is seen.
  if (!material.userData.ribbons) material.side = half ? DoubleSide : FrontSide
  const glass = ghosted && !ownMesh && !edges
  const opacity = layerOpacity * material.userData.alpha * (glass ? GHOST_OPACITY : 1)
  // While the rest is ghosted, parts on their own meshes are drawn after the glass (in the
  // transparent pass, still writing depth), so the glass never covers them.
  const transparent = edges || opacity < 0.999 || (ownMesh && ghosted)
  const depthWrite = !edges && !material.userData.glass && (ownMesh || opacity >= 0.999)
  if (material.transparent !== transparent || material.depthWrite !== depthWrite) {
    material.transparent = transparent
    material.depthWrite = depthWrite
    material.needsUpdate = true
  }
  material.opacity = opacity
}

/** What a mesh carries beside its form: the crease light and masks, and the fibre pattern. */
export function carriedBy(geometry) {
  return {
    detail: Boolean(geometry.attributes._detail),
    pattern: Boolean(geometry.attributes._pattern),
  }
}

const NOTHING = { detail: false, pattern: false }

/** The skin tone both bodies wear now, a place in SKIN_TONES. */
let skinTone = FIRST_TONE

class LayerMaterials {
  cache = new Map()
  opacity = 1
  ghosted = false
  /** The half view is on, and this layer's left half is cut away. */
  half = false
  cut = { value: 0 }
  /** Drawn as the glowing edges of an X-ray. */
  edges = false

  get(colour, look = 'base', carried = NOTHING) {
    const key = `${colour}:${look}:${carried.detail}:${carried.pattern}`
    let material = this.cache.get(key)
    if (!material) {
      const surface = surfaceFor(colour)
      light ??= isPhoneLike(browserEnv())
      const Material = surface.clearcoat && !light ? MeshPhysicalMaterial : MeshStandardMaterial
      material = new Material({
        color: toneColour(colour, skinTone) ?? baseColour(colour),
        roughness: surface.roughness,
        metalness: 0,
        ...(Material === MeshPhysicalMaterial && {
          clearcoat: surface.clearcoat,
          clearcoatRoughness: 0.28,
        }),
      })
      const ownMesh = OWN_MESH_LOOKS.has(look)
      const sheet = isSheet(colour) && !GLOW[look]
      paintTissue(material, surface.recipe, {
        tone: surface.tone,
        cut: this.cut,
        phone: light,
        sheet,
        ...carried,
      })
      material.forceSinglePass = true
      material.userData.colour = colour
      material.userData.ribbons = Boolean(surface.recipe.ribbons)
      const alpha = partAlpha(colour)
      material.userData.ownMesh = ownMesh
      material.userData.glass = look === 'glass'
      material.userData.alpha =
        ownMesh && look !== 'focus' && alpha < 1 ? HIGHLIGHTED_SHEET_ALPHA : alpha
      if (look === 'glass') material.userData.alpha = GLASS_ALPHA
      workers[look]?.add(material)
      const glow = GLOW[look]
      if (glow) {
        material.emissive.set(glow.color)
        material.emissiveIntensity = glow.intensity
      }
      if (ownMesh) {
        // These parts are drawn again on top of their batch, and some parts share a surface
        // with a neighbour (skin regions, the brainstem's olive): the offset makes them win
        // where the surfaces touch.
        material.polygonOffset = true
        material.polygonOffsetFactor = -1
        material.polygonOffsetUnits = -4
      }
      applyLook(material, this)
      this.cache.set(key, material)
    }
    return material
  }

  setOpacity(opacity, ghosted = false) {
    this.opacity = opacity
    this.ghosted = ghosted
    this.apply()
  }

  /** How the peel slider shows this layer: see PEEL_STYLES. */
  setPeelStyle({ half = false, cut = false, edges = false }) {
    this.cut.value = cut ? 1 : 0
    if (this.half === half && this.edges === edges) return
    this.half = half
    this.edges = edges
    this.apply()
  }

  apply() {
    for (const material of this.cache.values()) applyLook(material, this)
  }
}

const layers = new Map()

export function materialsFor(layerId) {
  if (!layers.has(layerId)) layers.set(layerId, new LayerMaterials())
  return layers.get(layerId)
}

/** Gives both bodies another skin tone, a place in SKIN_TONES. */
export function applySkinTone(tone) {
  skinTone = tone
  SKIN_VALUES[0] = Math.max(0, tone - FIRST_TONE) / (SKIN_TONES.length - 1 - FIRST_TONE)
  for (const { cache } of layers.values()) {
    for (const material of cache.values()) {
      const colour = toneColour(material.userData.colour, tone)
      if (colour) material.color.set(colour)
    }
  }
}
