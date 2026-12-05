// Compresses one exported .glb into a desktop and a lighter phone version with gltf-transform,
// then checks that every named part survived.
// Usage: node pipeline/models/compress.js <input.glb> <output folder>
// Writes <name>-desktop.glb and <name>-phone.glb. Exits with code 1 when a named part is lost.

import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Every part must stay a separate, named node so it can be picked in the viewer:
// no joining, no instancing, no palette. Flattening keeps each mesh on its own named node
// (without it, quantization moves the mesh of a parent node to an unnamed child).
const KEEP_PARTS = [
  ['--join', 'false'],
  ['--instance', 'false'],
  ['--palette', 'false'],
  ['--flatten', 'true'],
  ['--texture-compress', 'false'],
  ['--compress', 'meshopt'],
].flat()

export const VERSIONS = {
  desktop: [...KEEP_PARTS, '--simplify', 'true'],
  phone: [
    ...KEEP_PARTS,
    '--simplify',
    'true',
    '--simplify-ratio',
    '0.5',
    '--simplify-error',
    '0.002',
  ],
}

const GLB_MAGIC = 0x46546c67 // "glTF"
const JSON_CHUNK = 0x4e4f534a // "JSON"

/** Reads the JSON chunk of a .glb buffer. */
export function readGlbJson(buffer) {
  if (buffer.length < 20 || buffer.readUInt32LE(0) !== GLB_MAGIC) throw new Error('not a .glb file')
  if (buffer.readUInt32LE(16) !== JSON_CHUNK) throw new Error('first chunk of the .glb is not JSON')
  const length = buffer.readUInt32LE(12)
  return JSON.parse(buffer.subarray(20, 20 + length).toString('utf8'))
}

/** Names of the nodes that carry a mesh: the parts a user can pick. */
export function meshNodeNames(gltf) {
  return (gltf.nodes ?? []).filter((n) => n.mesh !== undefined && n.name).map((n) => n.name)
}

/** Names in `before` that are missing from `after`. */
export function missingNames(before, after) {
  const kept = new Set(after)
  return before.filter((name) => !kept.has(name))
}

const CLI = fileURLToPath(
  new URL('../../node_modules/@gltf-transform/cli/bin/cli.js', import.meta.url),
)

function main() {
  const [input, outDir] = process.argv.slice(2)
  if (!input || !outDir) {
    console.error('Usage: node pipeline/models/compress.js <input.glb> <output folder>')
    process.exit(2)
  }
  mkdirSync(outDir, { recursive: true })
  const before = meshNodeNames(readGlbJson(readFileSync(input)))
  const name = basename(input, '.glb')
  let failed = false

  for (const [version, flags] of Object.entries(VERSIONS)) {
    const out = join(outDir, `${name}-${version}.glb`)
    execFileSync(process.execPath, [CLI, 'optimize', input, out, ...flags], {
      stdio: ['ignore', 'ignore', 'inherit'],
    })
    const buffer = readFileSync(out)
    const lost = missingNames(before, meshNodeNames(readGlbJson(buffer)))
    const mb = (buffer.length / 1_000_000).toFixed(2)
    console.log(`${out}: ${mb} MB, ${before.length - lost.length} of ${before.length} named parts`)
    if (lost.length) {
      failed = true
      console.error(`  lost: ${lost.join(', ')}`)
    }
  }
  if (failed) process.exit(1)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main()
