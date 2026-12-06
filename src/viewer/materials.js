// One set of materials per layer, so each layer can fade on its own.
// Parts drawn on their own (highlighted, or kept solid while the rest is ghosted) use
// copies of the layer's materials: "hover" and "selected" with a soft glow, "focus" plain.
import { MeshStandardMaterial } from 'three'
import { baseColour, partAlpha } from './colours.js'
import { GHOST_OPACITY } from './visibility.js'

const ACCENT = '#5ee6d6'

const GLOW = {
  hover: { color: '#ffffff', intensity: 0.14 },
  selected: { color: ACCENT, intensity: 0.32 },
}

const OWN_MESH_LOOKS = new Set(['hover', 'selected', 'focus'])

/** A highlighted covering sheet is drawn more solid, so it can be seen while it is picked. */
const HIGHLIGHTED_SHEET_ALPHA = 0.6

function applyOpacity(material, layerOpacity, ghosted) {
  const ownMesh = material.userData.ownMesh
  const opacity = layerOpacity * material.userData.alpha * (ghosted && !ownMesh ? GHOST_OPACITY : 1)
  // While the rest is ghosted, parts on their own meshes are drawn after the glass (in the
  // transparent pass, still writing depth), so the glass never covers them.
  const transparent = opacity < 0.999 || (ownMesh && ghosted)
  const depthWrite = ownMesh || opacity >= 0.999
  if (material.transparent !== transparent || material.depthWrite !== depthWrite) {
    material.transparent = transparent
    material.depthWrite = depthWrite
    material.needsUpdate = true
  }
  material.opacity = opacity
}

class LayerMaterials {
  cache = new Map()
  opacity = 1
  ghosted = false

  get(colour, look = 'base') {
    const key = `${colour}:${look}`
    let material = this.cache.get(key)
    if (!material) {
      material = new MeshStandardMaterial({
        color: baseColour(colour),
        roughness: 0.55,
        metalness: 0,
      })
      const ownMesh = OWN_MESH_LOOKS.has(look)
      const alpha = partAlpha(colour)
      material.userData.ownMesh = ownMesh
      material.userData.alpha =
        ownMesh && look !== 'focus' && alpha < 1 ? HIGHLIGHTED_SHEET_ALPHA : alpha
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
      applyOpacity(material, this.opacity, this.ghosted)
      this.cache.set(key, material)
    }
    return material
  }

  setOpacity(opacity, ghosted = false) {
    this.opacity = opacity
    this.ghosted = ghosted
    for (const material of this.cache.values()) applyOpacity(material, opacity, ghosted)
  }
}

const layers = new Map()

export function materialsFor(layerId) {
  if (!layers.has(layerId)) layers.set(layerId, new LayerMaterials())
  return layers.get(layerId)
}
