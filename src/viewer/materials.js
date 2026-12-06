// One set of materials per layer, so each layer can fade on its own.
// Highlighted parts swap to a copy of their material with a soft glow.
import { MeshStandardMaterial } from 'three'
import { baseColour, partAlpha } from './colours.js'

const ACCENT = '#5ee6d6'

const GLOW = {
  base: null,
  hover: { color: '#ffffff', intensity: 0.14 },
  selected: { color: ACCENT, intensity: 0.32 },
}

/** A highlighted covering sheet is drawn more solid, so it can be seen while it is picked. */
const HIGHLIGHTED_SHEET_ALPHA = 0.6

function applyOpacity(material, layerOpacity) {
  const opacity = layerOpacity * material.userData.alpha
  const transparent = opacity < 0.999
  if (material.transparent !== transparent) {
    material.transparent = transparent
    material.depthWrite = !transparent
    material.needsUpdate = true
  }
  material.opacity = opacity
}

class LayerMaterials {
  cache = new Map()
  opacity = 1

  get(colour, state = 'base') {
    const key = `${colour}:${state}`
    let material = this.cache.get(key)
    if (!material) {
      material = new MeshStandardMaterial({
        color: baseColour(colour),
        roughness: 0.55,
        metalness: 0,
      })
      const glow = GLOW[state]
      const alpha = partAlpha(colour)
      material.userData.alpha = glow && alpha < 1 ? HIGHLIGHTED_SHEET_ALPHA : alpha
      if (glow) {
        material.emissive.set(glow.color)
        material.emissiveIntensity = glow.intensity
        // Highlighted parts are drawn again on top of their batch, and some parts share a
        // surface with a neighbour (skin regions, the brainstem's olive): the offset makes
        // the highlight win where the surfaces touch.
        material.polygonOffset = true
        material.polygonOffsetFactor = -1
        material.polygonOffsetUnits = -4
      }
      applyOpacity(material, this.opacity)
      this.cache.set(key, material)
    }
    return material
  }

  setOpacity(opacity) {
    this.opacity = opacity
    for (const material of this.cache.values()) applyOpacity(material, opacity)
  }
}

const layers = new Map()

export function materialsFor(layerId) {
  if (!layers.has(layerId)) layers.set(layerId, new LayerMaterials())
  return layers.get(layerId)
}
