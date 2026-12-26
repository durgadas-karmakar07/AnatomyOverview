// The organs of the belly that the man gets in addition to those of his source model: the parts
// of his bowel (organs-bowel.js) and the inside of his kidneys (organs-kidney.js).
//
// Usage: node pipeline/models/organs-visceral.js --raw <raw folder>
// Writes <raw>/build/extras/visceral.glb; man.js adds it to his visceral system.

import { join } from 'node:path'
import { writeModel } from './mesh.js'
import { buildBowel } from './organs-bowel.js'
import { buildKidneys } from './organs-kidney.js'

const at = process.argv.indexOf('--raw')
const raw = at < 0 ? null : process.argv[at + 1]
if (!raw) {
  console.error('Usage: node pipeline/models/organs-visceral.js --raw <folder>')
  process.exit(2)
}
const parts = [
  ...(await buildBowel({ raw, log: console.log })),
  ...(await buildKidneys({ raw, log: console.log })),
]
const file = join(raw, 'build/extras/visceral.glb')
const { bytes, triangles } = await writeModel(file, parts, { positionBits: 16, normalBits: 12 })
console.log(
  `${file}: ${parts.length} parts, ${(bytes / 1e6).toFixed(2)} MB, ${triangles} triangles`,
)
