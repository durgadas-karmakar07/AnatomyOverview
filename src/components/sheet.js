// How the sheet on phones (PhoneSheet.jsx) rests after it was dragged.

/** Height of each state as a share of the 3D view. */
export const HEIGHTS = { half: 0.58, full: 0.97 }
/** Below this share of the view a dragged sheet closes. */
const CLOSES_AT = 0.3
/** A flick this fast (share of the view per second) decides by its direction. */
const FLICK = 0.9

/** Where a dragged sheet comes to rest: 'half', 'full' or null (closed). */
export function restOf(height, speed) {
  if (speed < -FLICK) return height > HEIGHTS.half ? 'half' : null
  if (speed > FLICK) return 'full'
  if (height < CLOSES_AT) return null
  return height > (HEIGHTS.half + HEIGHTS.full) / 2 ? 'full' : 'half'
}
