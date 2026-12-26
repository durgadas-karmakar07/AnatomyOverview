/**
 * How much of the 3D view an activity covers, for flights of the camera: the bar or card at the
 * foot (`lift`; `phone` is its share on phones), and the text on the right on tablets (`aside`).
 */
export function coveredView(phone = 0.3) {
  const { width } = document.documentElement.getBoundingClientRect()
  if (width < 768) return { lift: phone }
  if (width >= 1024) return { lift: 0.12 }
  return { lift: 0.12, aside: 312 / (width - 64) }
}
