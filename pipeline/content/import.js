// Imports sourced content for the most looked-up structures into content/<Wikidata id>.json
// in the data repository. Run pipeline/content/wikidata.js first: it gives each structure
// its Wikidata id.
//
// For each chosen Wikidata item:
// - the English Wikipedia article (MBBS mode) and the Simple English Wikipedia article
//   (Basic mode) linked from the item, split into the detail panel's sections, each with
//   the article, its revision, licence and import date;
// - facts from Wikidata (arterial supply, venous and lymphatic drainage, nerve supply,
//   muscle origin, insertion and action, branch of, connects with, location) as lists of
//   items with the structure ids they match, so the panel can select them.
// "Most looked up" means the most page views of the English article over the last 60 days
// (the longest period the Wikipedia API gives for many articles in one request).
//
// Afterwards kinds.js gives parts without an article the one about what they are.
//
// Usage: node pipeline/content/import.js --data <AnatomyOverview-data> --cache <folder>
//          [--body woman] [--limit 300] [--review <file>] [--prune] [--refresh]
//          [--contact <address>]
// --prune removes content files that this run did not write (for example after a smaller
// --limit); without it they are only listed.
//
// The texts serve both bodies. Without --body the structures of the man are chosen; with
// "--body woman" those only the woman has (woman/structures.json). Neither run takes files or
// structure ids away from the other body.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { formatIndex } from '../models/structures.js'
import { extractSections, SECTION_KEYS } from './extract.js'
import { fetchItemDetails } from './wikidata.js'
import { articleTitle, chunks, createClient, flag, option, qid } from './wikimedia.js'

export const CONTENT_VERSION = 1

export const WIKIS = {
  enwiki: { host: 'en.wikipedia.org', name: 'English Wikipedia', mode: 'mbbs' },
  simplewiki: { host: 'simple.wikipedia.org', name: 'Simple English Wikipedia', mode: 'basic' },
}

const CC_BY_SA = {
  licence: 'CC BY-SA 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
}

/** Wikidata properties stored as facts, in the order the panel lists them. */
export const FACTS = [
  ['location', 'P927'],
  ['origin', 'P3490'],
  ['insertion', 'P3491'],
  ['action', 'P3310'],
  ['arterialSupply', 'P2286'],
  ['venousDrainage', 'P2289'],
  ['lymphaticDrainage', 'P2288'],
  ['nerveSupply', 'P3189'],
  ['branchOf', 'P3261'],
  ['connectsWith', 'P2789'],
]

export function factsQuery(qids) {
  const props = FACTS.map(([key, p]) => `("${key}" wdt:${p})`).join(' ')
  return `SELECT ?item ?key ?value ?valueLabel WHERE {
  VALUES ?item { ${qids.map((id) => `wd:${id}`).join(' ')} }
  VALUES (?key ?p) { ${props} }
  ?item ?p ?value.
  FILTER(STRSTARTS(STR(?value), "http://www.wikidata.org/entity/Q"))
  OPTIONAL { ?value rdfs:label ?valueLabel FILTER(LANG(?valueLabel) = "en") }
}`
}

/** Adds up daily views ({ date: views or null }) and gives the first and last date. */
export function totalViews(daily) {
  const dates = Object.keys(daily ?? {}).sort()
  const views = dates.reduce((sum, date) => sum + (daily[date] ?? 0), 0)
  return { views, from: dates[0] ?? null, to: dates.at(-1) ?? null }
}

/** Items ordered by page views, most first; ties by id so the order is stable. */
export function rankByViews(views) {
  return [...views]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b, 'en', { numeric: true }))
    .map(([id]) => id)
}

export function wikiSource(wiki, page, importedAt) {
  const { host, name } = WIKIS[wiki]
  const title = encodeURIComponent(page.title.replaceAll(' ', '_'))
  const revision = page.revisions[0]
  return {
    name,
    title: page.title,
    url: `https://${host}/w/index.php?title=${title}&oldid=${revision.revid}`,
    authors: `https://${host}/w/index.php?title=${title}&action=history`,
    ...CC_BY_SA,
    revision: revision.revid,
    revisionDate: revision.timestamp,
    importedAt,
  }
}

export function wikidataSource(id, revision, importedAt) {
  return {
    name: 'Wikidata',
    title: id,
    url: `https://www.wikidata.org/w/index.php?title=${id}&oldid=${revision}`,
    licence: 'CC0 1.0',
    licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    revision,
    importedAt,
  }
}

/**
 * Builds one content file. `articles`: { enwiki?: { page, sections }, simplewiki?: … };
 * `facts`: key -> [{ wikidata, label }]; `idsOf`: item id -> structures with that item;
 * `name`: only for an article that no structure has as its own (see kinds.js).
 */
export function buildContent({
  id,
  structures,
  articles,
  facts,
  revision,
  idsOf,
  importedAt,
  name = structures[0]?.name,
}) {
  const sources = {}
  const sections = {}
  for (const [wiki, article] of Object.entries(articles)) {
    if (!article) continue
    sources[wiki] = wikiSource(wiki, article.page, importedAt)
    // The article of the general item ("Heart" for the human heart) says which item it is.
    const about = article.page.pageprops?.wikibase_item
    if (about && about !== id) sources[wiki].about = about
    for (const [key, section] of Object.entries(article.sections)) {
      sections[key] ??= {}
      sections[key][WIKIS[wiki].mode] = {
        source: wiki,
        heading: section.heading,
        blocks: section.blocks,
      }
    }
  }
  const orderedSections = {}
  for (const key of SECTION_KEYS) if (sections[key]) orderedSections[key] = sections[key]

  const factOut = {}
  for (const [key] of FACTS) {
    const values = facts[key]
    if (!values?.length) continue
    factOut[key] = {
      source: 'wikidata',
      items: values
        .map((value) => {
          const matched = idsOf.get(value.wikidata) ?? []
          const entry = {
            wikidata: value.wikidata,
            name: matched[0]?.name ?? value.label ?? value.wikidata,
          }
          if (matched.length) entry.ids = matched.map((s) => s.id)
          return entry
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
    }
  }
  if (Object.keys(factOut).length) sources.wikidata = wikidataSource(id, revision, importedAt)

  return {
    version: CONTENT_VERSION,
    id,
    name,
    structures: structures.map((s) => s.id),
    sources,
    sections: orderedSections,
    facts: factOut,
  }
}

/** "heart" for a human item such as "human heart"; null for any other label. */
export function generalName(label) {
  const match = /^human (.+)$/i.exec(label ?? '')
  return match ? match[1] : null
}

/** Same name, ignoring case, punctuation and a plural "s" ("Lungs", "lung"). */
export function sameName(a, b) {
  const words = (text) =>
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
  const [x, y] = [words(a), words(b)]
  return x === y || x.replace(/s$/, '') === y.replace(/s$/, '')
}

/**
 * The English article that serves an item, from the titles tried for it (after redirects):
 * its own article (about the same item), or, for a human item such as "human heart" whose
 * own article is missing or only redirects, the article named like the general item
 * ("Heart"). A redirect to a wider subject ("Nasopharynx" to "Pharynx") is not taken.
 * `resolved`: title asked -> { title, item, daily } for pages that exist.
 */
export function chooseArticle(id, label, titles, resolved) {
  const general = generalName(label)
  for (const asked of titles) {
    const page = resolved.get(asked)
    if (!page) continue
    if (page.item === id) return { ...page, basis: 'own' }
    if (general && sameName(page.title, general)) return { ...page, basis: 'general' }
  }
  return null
}

/**
 * Follows redirects for many titles of one wiki, 50 per request, and returns
 * title asked -> { title, item (Wikidata id), daily (page views of the last 60 days) }.
 */
export async function resolveTitles(client, host, titles) {
  const out = new Map()
  for (const batch of chunks([...new Set(titles)], 50)) {
    const renamed = new Map()
    const pages = new Map()
    let next = {}
    do {
      const answer = await client.api(host, {
        action: 'query',
        titles: batch.join('|'),
        redirects: '1',
        prop: 'pageprops|pageviews',
        ppprop: 'wikibase_item',
        pvipdays: '60',
        ...next,
      })
      for (const step of [
        ...(answer?.query?.normalized ?? []),
        ...(answer?.query?.redirects ?? []),
      ]) {
        renamed.set(step.from, step.to)
      }
      for (const page of answer?.query?.pages ?? []) {
        const known = pages.get(page.title) ?? { ...page, pageviews: {} }
        known.pageviews = { ...known.pageviews, ...(page.pageviews ?? {}) }
        pages.set(page.title, known)
      }
      next = answer?.continue ?? null
    } while (next)
    for (const asked of batch) {
      let title = asked
      for (let hops = 0; renamed.has(title) && hops < 5; hops += 1) title = renamed.get(title)
      const page = pages.get(title)
      if (!page || page.missing || page.invalid) continue
      out.set(asked, {
        title: page.title,
        item: page.pageprops?.wikibase_item ?? null,
        daily: page.pageviews,
      })
    }
  }
  return out
}

/** Reads an article; a page about another Wikidata item than `item` is refused. */
export async function fetchArticle(client, wiki, title, item) {
  const answer = await client.api(WIKIS[wiki].host, {
    action: 'query',
    prop: 'extracts|revisions|pageprops|langlinks',
    titles: title,
    redirects: '1',
    rvprop: 'ids|timestamp',
    ppprop: 'wikibase_item',
    lllang: 'simple',
  })
  const page = answer?.query?.pages?.[0]
  if (!page || page.missing || !page.extract || !page.revisions?.length)
    return { problem: 'missing' }
  const linked = page.pageprops?.wikibase_item
  if (linked && item && linked !== item) return { problem: `about ${linked} ("${page.title}")` }
  return { page, ...extractSections(page.extract) }
}

/** The structures only the woman has; none while her index is not built. */
export function onlyHers(his, hers) {
  const known = new Set(his.structures.map((s) => s.id))
  return (hers?.structures ?? []).filter((s) => !known.has(s.id))
}

/** Structures by Wikidata id. */
export function byItem(structures) {
  const items = new Map()
  for (const structure of structures) {
    if (!structure.wikidata) continue
    if (!items.has(structure.wikidata)) items.set(structure.wikidata, [])
    items.get(structure.wikidata).push(structure)
  }
  return items
}

/** Adds the woman's structures to a text that the man's structures already have. */
export function shareContent(content, structures) {
  const ids = new Set([...content.structures, ...structures.map((s) => s.id)])
  return { ...content, structures: [...ids] }
}

function readIndexFile(path) {
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null
}

async function main() {
  const data = option('data')
  const cache = option('cache')
  const limit = Number(option('limit') ?? 300)
  if (!data || !cache || !Number.isInteger(limit) || limit < 1) {
    console.error(
      'Usage: node pipeline/content/import.js --data <folder> --cache <folder> [--body woman] [--limit 300] [--review <file>] [--prune] [--refresh] [--contact <address>]',
    )
    process.exit(2)
  }
  const client = createClient({ cache, contact: option('contact'), refresh: flag('refresh') })
  const today = new Date()
  const importedAt = today.toISOString().slice(0, 10)
  const woman = option('body') === 'woman'
  const his = JSON.parse(readFileSync(join(data, 'structures.json'), 'utf8'))
  const hers = readIndexFile(join(data, 'woman/structures.json'))
  if (woman && !hers) throw new Error('woman/structures.json does not exist')
  const indexPath = join(data, woman ? 'woman/structures.json' : 'structures.json')
  const index = woman ? hers : his
  const extra = byItem(onlyHers(his, hers))
  const folder = join(data, 'content')
  mkdirSync(folder, { recursive: true })

  const idsOf = byItem(woman ? onlyHers(his, hers) : his.structures)
  const written = new Set()
  if (woman) {
    // Texts that came with the man's structures only get her structures added.
    const hisItems = byItem(his.structures)
    for (const [id, structures] of [...idsOf]) {
      const file = join(folder, `${id}.json`)
      if (!hisItems.has(id) || !existsSync(file)) continue
      const content = shareContent(JSON.parse(readFileSync(file, 'utf8')), structures)
      writeFileSync(file, `${JSON.stringify(content, null, 2)}\n`)
      written.add(id)
      idsOf.delete(id)
    }
    console.log(`Added to texts that exist: ${written.size}`)
  }
  if (!idsOf.size) {
    console.error('No structure has a Wikidata id. Run pipeline/content/wikidata.js first.')
    process.exit(1)
  }
  const details = await fetchItemDetails(client, [...idsOf.keys()].sort())
  const nameOf = (id) => idsOf.get(id)[0].name

  // Titles to try per item: its own English article, then for a human item the article
  // named like the general item ("human mandible" -> "Mandible").
  const tried = new Map()
  for (const [id, item] of details) {
    const titles = item.en ? [articleTitle(item.en)] : []
    const general = generalName(item.label)
    if (general) titles.push(general.charAt(0).toUpperCase() + general.slice(1))
    if (titles.length) tried.set(id, titles)
  }
  console.log(`Finding the English article and its page views for ${tried.size} items…`)
  const resolved = await resolveTitles(client, 'en.wikipedia.org', [...tried.values()].flat())
  const leftOut = []
  const articleOf = new Map()
  for (const [id, titles] of tried) {
    const choice = chooseArticle(id, details.get(id).label, titles, resolved)
    if (choice) articleOf.set(id, choice)
    else
      leftOut.push({
        wikidata: id,
        name: nameOf(id),
        tried: titles,
        problem: 'no English article about this item',
      })
  }
  // One article serves one item: the item it is about wins over a human item borrowing it.
  const servedBy = new Map()
  for (const [id, choice] of [...articleOf]) {
    const other = servedBy.get(choice.title)
    if (!other) {
      servedBy.set(choice.title, id)
      continue
    }
    const keep = choice.basis === 'own' && articleOf.get(other).basis !== 'own' ? id : other
    const drop = keep === id ? other : id
    servedBy.set(choice.title, keep)
    leftOut.push({
      wikidata: drop,
      name: nameOf(drop),
      problem: `article "${choice.title}" is used for ${keep}`,
    })
    articleOf.delete(drop)
  }

  const views = new Map()
  const period = { start: null, end: null }
  for (const [id, choice] of articleOf) {
    const total = totalViews(choice.daily)
    views.set(id, total.views)
    if (total.from && (!period.start || total.from < period.start)) period.start = total.from
    if (total.to && (!period.end || total.to > period.end)) period.end = total.to
  }
  const ranked = rankByViews(views)

  console.log(`Importing the ${limit} most-viewed structures…`)
  const skippedHeadings = new Map()
  const read = []
  for (const id of ranked) {
    if (read.length >= limit) break
    const choice = articleOf.get(id)
    const entry = {
      wikidata: id,
      name: nameOf(id),
      article: choice.title,
      basis: choice.basis,
      views: views.get(id),
    }
    const enwiki = await fetchArticle(client, 'enwiki', choice.title, choice.item)
    if (enwiki.problem) {
      leftOut.push({ ...entry, problem: `English article ${enwiki.problem}` })
      continue
    }
    // The Simple English article of the same subject, from the English article's links.
    const simpleTitle = enwiki.page.langlinks?.find((link) => link.lang === 'simple')?.title
    let simplewiki = null
    if (simpleTitle) {
      simplewiki = await fetchArticle(client, 'simplewiki', simpleTitle, choice.item)
      if (simplewiki.problem) {
        entry.simpleLeftOut = `Simple English article ${simplewiki.problem}`
        simplewiki = null
      }
    }
    read.push({ id, entry, articles: { enwiki, simplewiki } })
    if (read.length % 50 === 0) console.log(`  ${read.length} of ${limit}`)
  }
  const chosen = read.map((r) => r.id)

  const facts = new Map()
  for (const batch of chunks(chosen, 100)) {
    for (const row of await client.sparql(factsQuery(batch))) {
      const id = qid(row.item)
      if (!facts.has(id)) facts.set(id, {})
      const list = (facts.get(id)[row.key] ??= [])
      const value = qid(row.value)
      if (!list.some((v) => v.wikidata === value))
        list.push({ wikidata: value, label: row.valueLabel ?? null })
    }
  }

  const review = []
  // Facts name structures by id: those of the body the texts are made for.
  const factIds = woman ? byItem([...his.structures, ...onlyHers(his, hers)]) : idsOf
  read.forEach(({ id, entry, articles }, i) => {
    const item = details.get(id)
    for (const article of Object.values(articles)) {
      for (const heading of article?.skipped ?? []) {
        skippedHeadings.set(heading, (skippedHeadings.get(heading) ?? 0) + 1)
      }
    }
    const content = buildContent({
      id,
      structures: woman ? idsOf.get(id) : [...idsOf.get(id), ...(extra.get(id) ?? [])],
      articles,
      facts: facts.get(id) ?? {},
      revision: item.revision,
      idsOf: factIds,
      importedAt,
    })
    writeFileSync(join(folder, `${id}.json`), `${JSON.stringify(content, null, 2)}\n`)
    written.add(id)
    const modes = (mode) => SECTION_KEYS.filter((key) => content.sections[key]?.[mode])
    review.push({
      rank: i + 1,
      ...entry,
      mbbs: modes('mbbs'),
      basic: modes('basic'),
      facts: Object.keys(content.facts),
      missing: ['structure', 'function', 'clinical'].filter((key) => !content.sections[key]?.mbbs),
      simpleArticle: Boolean(articles.simplewiki),
    })
  })

  const isContentFile = (name) => /^Q\d+\.json$/.test(name)
  // Files that the other body uses are not stale: this run does not look at them. Nor are
  // articles about a kind of structure (see kinds.js).
  const others = woman ? byItem(his.structures) : extra
  const kinds = new Set([his, hers].flatMap((body) => body?.structures.map((s) => s.about) ?? []))
  const ours = (name) => !others.has(name.slice(0, -5)) && !kinds.has(name.slice(0, -5))
  const stale = readdirSync(folder)
    .filter((name) => isContentFile(name) && !written.has(name.slice(0, -5)) && ours(name))
    .sort()
  if (flag('prune')) for (const name of stale) rmSync(join(folder, name))
  const files = new Set(
    readdirSync(folder)
      .filter(isContentFile)
      .map((name) => name.slice(0, -5)),
  )
  const shown = new Set(index.structures.map((s) => s.wikidata).filter((id) => files.has(id)))
  const selection = `The ${limit} structures whose English Wikipedia article had the most page views from ${period.start} to ${period.end}`
  const updated = {
    ...index,
    sources: {
      ...index.sources,
      content: {
        name: 'English Wikipedia and Simple English Wikipedia (CC BY-SA 4.0); facts from Wikidata (CC0 1.0)',
        selection: woman
          ? 'The texts of the man, and the articles of what only she has'
          : selection,
        files: shown.size,
        importedAt,
      },
    },
    structures: index.structures.map((s) => ({
      ...s,
      hasContent: Boolean(s.wikidata && files.has(s.wikidata)),
    })),
  }
  writeFileSync(indexPath, formatIndex(updated))

  review.sort((a, b) => a.rank - b.rank)
  const count = (fn) => review.filter(fn).length
  const sectionCounts = Object.fromEntries(
    SECTION_KEYS.map((key) => [
      key,
      { mbbs: count((r) => r.mbbs?.includes(key)), basic: count((r) => r.basic?.includes(key)) },
    ]),
  )
  const summary = {
    period: `${period.start} to ${period.end}`,
    itemsWithArticle: articleOf.size,
    chosen: chosen.length,
    leftOut: leftOut.length,
    written: written.size,
    withSimpleArticle: count((r) => r.simpleArticle),
    withFacts: count((r) => r.facts?.length),
    structuresWithContent: updated.structures.filter((s) => s.hasContent).length,
    sections: sectionCounts,
    [flag('prune') ? 'removedFiles' : 'staleFiles']: stale,
  }
  console.log(JSON.stringify(summary, null, 2))
  console.log(`Requests sent: ${client.requests}`)
  if (stale.length && !flag('prune')) {
    console.log(`Files not written by this run (remove with --prune): ${stale.join(', ')}`)
  }

  const reviewPath = option('review')
  if (reviewPath) {
    const lastRank = ranked.indexOf(chosen.at(-1))
    const next = ranked.slice(lastRank + 1, lastRank + 51).map((id) => ({
      wikidata: id,
      name: idsOf.get(id)[0].name,
      views: views.get(id),
    }))
    const report = {
      summary,
      chosen: review,
      leftOut,
      skippedHeadings: Object.fromEntries([...skippedHeadings].sort((a, b) => b[1] - a[1])),
      nextCandidates: next,
    }
    writeFileSync(reviewPath, `${JSON.stringify(report, null, 2)}\n`)
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
