// The space of the woman's models. The Human Reference Atlas places all her parts in one
// space of its own, with the soles at y = -0.79 and the spine a little off the middle. In our
// files she stands on y = 0 with her midline and her spine where the man's are, so the camera
// can stay where it is when the body changes.

import { moveShape } from '../mesh.js'

/** Metres that every part from the atlas is moved: to the left, up and forward. */
export const WOMAN_SHIFT = [0.008, 0.7926, 0.065]

/** A copy of an atlas shape, placed by its own matrix and moved into our space. */
export function intoSpace(shape, matrix) {
  const m = [...matrix]
  WOMAN_SHIFT.forEach((shift, axis) => {
    m[12 + axis] += shift
  })
  return moveShape(shape, m)
}
