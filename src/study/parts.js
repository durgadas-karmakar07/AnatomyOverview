// The study files name body parts as in structures.json: a part, a group ("lungs"), or with a
// star every part whose id fits ("*-metacarpal-bone-left").

const patterns = new Map()
/** The areas on a bone where a muscle holds on are parts of their own. */
const ATTACHMENT = /-(?:origin|insertion)(?:-|$)/

function matching(index, entry) {
  if (!patterns.has(entry)) {
    const text = entry.split('*').map((each) => each.replace(/[^\w-]/g, ''))
    patterns.set(entry, new RegExp(`^${text.join('.*')}$`))
  }
  const fits = patterns.get(entry)
  return [...index.colours.keys()].filter((id) => fits.test(id) && !ATTACHMENT.test(id))
}

/** The parts of a body these entries stand for, each once. `side` keeps one side only. */
export function partsFor(index, entries, side = null) {
  const parts = entries.flatMap((entry) => {
    if (entry.includes('*')) return matching(index, entry)
    if (!index.byId.has(entry)) return []
    return index.byId.get(entry).mesh ? [entry] : index.ownParts(entry)
  })
  const wanted = side ? parts.filter((id) => index.byId.get(id).side === side) : parts
  return [...new Set(wanted)]
}
