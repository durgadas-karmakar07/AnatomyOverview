import { LAYER_BY_ID } from '../viewer/layers.js'

export const BODY_LABELS = { man: 'Man', woman: 'Woman' }

export const SIDE_LABELS = { left: 'Left side', right: 'Right side' }

// Colour classes per layer, written out in full so Tailwind finds them. Tiles and chips use
// a 16% tint of the system colour, with the colour itself for the icon or dot.
const LAYER_CLASSES = {
  skin: { dot: 'bg-system-skin', tile: 'bg-system-skin/16 text-system-skin' },
  fasciae: { dot: 'bg-system-tendon', tile: 'bg-system-tendon/16 text-system-tendon' },
  muscles: { dot: 'bg-system-muscle', tile: 'bg-system-muscle/16 text-system-muscle' },
  attachments: { dot: 'bg-system-muscle', tile: 'bg-system-muscle/16 text-system-muscle' },
  tendons: { dot: 'bg-system-tendon', tile: 'bg-system-tendon/16 text-system-tendon' },
  joints: { dot: 'bg-system-cartilage', tile: 'bg-system-cartilage/16 text-system-cartilage' },
  skeleton: { dot: 'bg-system-bone', tile: 'bg-system-bone/16 text-system-bone' },
  arteries: { dot: 'bg-system-artery', tile: 'bg-system-artery/16 text-system-artery' },
  veins: { dot: 'bg-system-vein', tile: 'bg-system-vein/16 text-system-vein' },
  lymphatic: { dot: 'bg-system-lymphatic', tile: 'bg-system-lymphatic/16 text-system-lymphatic' },
  nerves: { dot: 'bg-system-nerve', tile: 'bg-system-nerve/16 text-system-nerve' },
  brain: { dot: 'bg-system-brain', tile: 'bg-system-brain/16 text-system-brain' },
  sense: { dot: 'bg-system-sense', tile: 'bg-system-sense/16 text-system-sense' },
  respiratory: {
    dot: 'bg-system-respiratory',
    tile: 'bg-system-respiratory/16 text-system-respiratory',
  },
  heart: { dot: 'bg-system-heart', tile: 'bg-system-heart/16 text-system-heart' },
  digestive: { dot: 'bg-system-digestive', tile: 'bg-system-digestive/16 text-system-digestive' },
  urinary: { dot: 'bg-system-urinary', tile: 'bg-system-urinary/16 text-system-urinary' },
  reproductive: {
    dot: 'bg-system-reproductive',
    tile: 'bg-system-reproductive/16 text-system-reproductive',
  },
  endocrine: { dot: 'bg-system-endocrine', tile: 'bg-system-endocrine/16 text-system-endocrine' },
}

/** Colour dot class of a layer. */
export function layerDot(layerId) {
  return LAYER_CLASSES[layerId]?.dot ?? 'bg-text-muted'
}

/** Icon tile classes of a layer. */
export function layerTile(layerId) {
  return LAYER_CLASSES[layerId]?.tile ?? 'bg-panel-2 text-text-muted'
}

export function layerLabel(layerId) {
  return LAYER_BY_ID.get(layerId)?.label ?? ''
}
