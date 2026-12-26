// Finds the Wikidata items of the structures only the woman has, and adds the item id, the FMA
// id and the English synonyms to woman/structures.json, by the same rules as the man's
// (pipeline/content/wikidata.js). Structures both have take these from the man's index.
// Only a single item with the TA2 number, or with exactly the name, counts: a match by a mere
// alias is listed but not used.
//
// Usage: node pipeline/models/woman/names.js --data <data repository> --cache <folder>
// Run it after build.js --index, which keeps the names on later runs.

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  TA2_QUERY,
  aliasQuery,
  applyWikidata,
  fetchItemDetails,
  matchStructures,
  nameQuery,
  nameVariants,
  normalise,
} from '../../content/wikidata.js'
import { chunks, createClient, option, qid } from '../../content/wikimedia.js'
import { formatIndex } from '../structures.js'

/** Checked by hand: items matched by an alias only that are the right ones all the same. */
const SURE = new Set(['female-genital-system'])
/** Checked by hand: the item with this TA2 number is about the whole genital system. */
const WRONG = new Set(['female-internal-genitalia'])

/** Item ids by TA2 number. */
async function itemsByTa2(client) {
  const items = new Map()
  for (const row of await client.sparql(TA2_QUERY)) {
    if (!items.has(row.ta2)) items.set(row.ta2, new Set())
    items.get(row.ta2).add(qid(row.item))
  }
  return items
}

/** Item ids by name, for structures that no TA2 number leads to an item. */
async function itemsByName(client, structures) {
  const items = new Map()
  const variants = [...new Set(structures.flatMap(({ name }) => nameVariants(name)))]
  for (const batch of chunks(variants, 300)) {
    for (const row of await client.sparql(nameQuery(batch))) {
      const key = normalise(row.name)
      if (!items.has(key)) items.set(key, { label: new Set(), alias: new Set() })
      items.get(key)[row.how].add(qid(row.item))
    }
  }
  return items
}

async function main() {
  const [data, cache] = [option('data'), option('cache')]
  if (!data || !cache) {
    console.error('Usage: node pipeline/models/woman/names.js --data <folder> --cache <folder>')
    process.exit(2)
  }
  const file = join(data, 'woman/structures.json')
  const index = JSON.parse(readFileSync(file, 'utf8'))
  const his = JSON.parse(readFileSync(join(data, 'structures.json'), 'utf8')).structures
  const shared = new Set(his.map(({ id }) => id))
  const own = index.structures.filter(({ id }) => !shared.has(id))

  const client = createClient({ cache })
  const byTa2 = await itemsByTa2(client)
  const byName = await itemsByName(
    client,
    own.filter(({ ta2 }) => !byTa2.has(ta2)),
  )
  const first = matchStructures(own, byTa2, byName).review
  const several = [
    ...[...first.ambiguousTa2.values()].flatMap(({ items }) => items),
    ...[...first.ambiguousName.values()].flat(),
  ]
  const candidates = await fetchItemDetails(client, [...new Set(several)].sort())
  const labels = new Map([...candidates].map(([id, { label }]) => [id, label]))
  const { matches, review } = matchStructures(own, byTa2, byName, labels)
  for (const structure of own) {
    const match = matches.get(structure.id)
    const unsure = match?.via === 'alias' && !SURE.has(structure.id)
    if (!unsure && !WRONG.has(structure.id)) continue
    if (match) console.log(`not used: ${structure.name} -> ${match.qid}`)
    matches.delete(structure.id)
  }

  const ids = [...new Set([...matches.values()].map((match) => match.qid))].sort()
  const details = await fetchItemDetails(client, ids)
  const aliases = new Map()
  for (const batch of chunks(ids, 250)) {
    for (const row of await client.sparql(aliasQuery(batch))) {
      const id = qid(row.item)
      if (!aliases.has(id)) aliases.set(id, [])
      aliases.get(id).push(row.alias)
    }
  }
  // The man's structures take part so that no synonym is the name of another structure.
  const everyone = [...his, ...own]
  for (const { id, wikidata } of his) if (wikidata) matches.set(id, { qid: wikidata })
  const named = applyWikidata({ structures: everyone }, matches, details, aliases).structures
  const byId = new Map(named.slice(his.length).map((structure) => [structure.id, structure]))
  const structures = index.structures.map((structure) => byId.get(structure.id) ?? structure)
  writeFileSync(file, formatIndex({ ...index, structures }))

  for (const { name, wikidata } of byId.values()) {
    if (wikidata) console.log(`${name} = ${wikidata} ${details.get(wikidata)?.label ?? ''}`)
  }
  console.log(`unmatched: ${[...review.unmatched].sort().join(', ')}`)
  console.log(`several items: ${[...review.ambiguousName.keys()].join(', ')}`)
  console.log(`several items for a TA2 number: ${[...review.ambiguousTa2.keys()].join(', ')}`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
