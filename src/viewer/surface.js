// How the surface of each tissue looks: its painting recipe (see tissues/), how rough and wet
// it is, and the free values the recipe takes.
import { bone, cartilage, tooth } from './tissues/bone.js'
import { clear, iris, plain, sclera } from './tissues/eye.js'
import { hair } from './tissues/hair.js'
import { muscle, tendon } from './tissues/muscle.js'
import { bowel, brain, fat, heart, liver, lung, organ } from './tissues/organ.js'
import { nail, skin } from './tissues/skin.js'

const surface = (recipe, roughness, clearcoat = 0, tone = undefined) => ({
  recipe,
  roughness,
  clearcoat,
  tone,
})

/** An organ: size of its mottling in metres, strength, fine vessels, relief in metres. */
const moist = (roughness, clearcoat, size, mottle, vessels, relief, recipe = organ) =>
  surface(recipe, roughness, clearcoat, [size, mottle, vessels, relief])

const GUT = moist(0.38, 0.5, 0.004, 0.18, 0.8, 0.00004, bowel)
const BRAIN = moist(0.4, 0.5, 0.004, 0.14, 0.9, 0.00003, brain)

/** The free values of the skin; the first is 0 for a light tone and 1 for the darkest. */
export const SKIN_VALUES = [0, 0, 0, 0]

const SURFACES = {
  skin: surface(skin, 0.58, 0, SKIN_VALUES),
  hair: surface(hair, 1),
  nail: surface(nail, 0.28, 0.35),
  fat: surface(fat, 0.42, 0.3, [0.0065, 0, 0, 0.0006]),
  bone: surface(bone, 0.62),
  tooth: surface(tooth, 0.22, 0.5),
  cartilage: surface(cartilage, 0.38, 0.35),
  muscle: surface(muscle, 0.5, 0.35),
  insertion: surface(tendon, 0.6),
  tendon: surface(tendon, 0.42, 0.25),
  heart: moist(0.4, 0.5, 0.004, 0.18, 0.26, 0.00004, heart),
  liver: surface(liver, 0.36, 0.5, [0.0016, 0.16, 0, 0.00002]),
  kidney: moist(0.36, 0.5, 0.003, 0.14, 0.2, 0.00002),
  respiratory: moist(0.46, 0.35, 0.007, 0.26, 0.14, 0.00003, lung),
  stomach: GUT,
  'small-intestine': GUT,
  'large-intestine': GUT,
  brain: BRAIN,
  cerebellum: BRAIN,
  artery: moist(0.42, 0.35, 0.004, 0.1, 0, 0),
  vein: moist(0.42, 0.35, 0.004, 0.1, 0, 0),
  nerve: moist(0.5, 0.15, 0.002, 0.12, 0, 0.00002),
  sclera: surface(sclera, 0.2, 0.8),
  iris: surface(iris, 0.4, 0.3),
  retina: surface(plain, 0.7),
  cornea: surface(clear, 0.04, 1),
  'eye-clear': surface(clear, 0.1),
}

/** Organs without an entry of their own. */
const ORGAN = moist(0.42, 0.4, 0.004, 0.14, 0.12, 0.00003)

/** The surface of a colour key (its sheet marker does not matter). */
export function surfaceFor(colourKey) {
  return SURFACES[colourKey.split('~')[0]] ?? ORGAN
}
