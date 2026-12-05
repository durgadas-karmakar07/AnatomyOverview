// Exports every body system from the Z-Anatomy .blend file with Blender, then compresses each
// export into a desktop and a phone version.
// Usage:
//   node pipeline/models/export-all.js --blender <blender.exe> --blend <Startup.blend> \
//     --raw <folder for exports and logs> --models <folder for compressed models> [--only id,id]
// Exits with code 1 when an export fails or a named part is lost in compression.

import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SYSTEMS } from './systems.js'

const here = (path) => fileURLToPath(new URL(path, import.meta.url))
const EXPORT_SCRIPT = here('../blender/export_system.py')
const COMPRESS_SCRIPT = here('./compress.js')

function option(name) {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}

function run(command, args) {
  return spawnSync(command, args, { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 })
}

function main() {
  const [blender, blend, raw, models] = ['blender', 'blend', 'raw', 'models'].map(option)
  if (!blender || !blend || !raw || !models) {
    console.error(
      'Usage: node pipeline/models/export-all.js --blender <exe> --blend <file> --raw <folder> --models <folder> [--only id,id]',
    )
    process.exit(2)
  }
  const only = option('only')?.split(',')
  const systems = only ? SYSTEMS.filter((s) => only.includes(s.id)) : SYSTEMS
  if (only && systems.length !== only.length) {
    console.error(`Unknown system id. Known: ${SYSTEMS.map((s) => s.id).join(', ')}`)
    process.exit(2)
  }
  mkdirSync(raw, { recursive: true })
  mkdirSync(models, { recursive: true })

  for (const system of systems) {
    const glb = join(raw, `${system.id}.glb`)
    const started = Date.now()
    // --python-exit-code makes a Python error end Blender with a failure code.
    const result = run(blender, [
      '-b',
      '--factory-startup',
      '--disable-autoexec',
      '--python-exit-code',
      '1',
      blend,
      '--python',
      EXPORT_SCRIPT,
      '--',
      '--collection',
      system.collection,
      '--out',
      glb,
    ])
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`
    writeFileSync(join(raw, `${system.id}.log`), output)
    const summary = output.split(/\r?\n/).find((line) => line.startsWith('EXPORT '))
    if (result.status !== 0 || !summary) {
      console.error(`${system.id}: export failed, see ${join(raw, `${system.id}.log`)}`)
      process.exit(1)
    }
    const seconds = Math.round((Date.now() - started) / 1000)
    console.log(`${system.id}: ${summary.slice('EXPORT '.length)} (${seconds} s)`)

    const compressed = run(process.execPath, [COMPRESS_SCRIPT, glb, models])
    process.stdout.write(compressed.stdout ?? '')
    process.stderr.write(compressed.stderr ?? '')
    if (compressed.status !== 0) process.exit(1)
  }
}

main()
