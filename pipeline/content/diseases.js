// Imports sourced pages about diseases, cancer and microbes into diseases/ in the data
// repository: diseases/index.json (the list) and diseases/<Wikidata id>.json (one page each).
//
// The list below only chooses which articles to import and the group they are listed in.
// Everything a reader sees comes from the sources:
// - text from the English (MBBS mode) and Simple English (Basic mode) Wikipedia articles;
// - the body parts to show in 3D from Wikidata: anatomical location (P927) and afflicts
//   (P689), matched to structures by Wikidata id, or by exactly the same name;
// - where Wikidata names no place in the model, the body parts named in the introduction of
//   the article (`basis: "introduction"`), so the reader can be told where they come from.
// A page with neither gets an empty list and is reported.
//
// Usage: node pipeline/content/diseases.js --data <AnatomyOverview-data> --cache <folder>
//          [--review <file>] [--refresh] [--contact <address>]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readExtract, toSections } from './extract.js'
import { WIKIS, generalName, sameName, wikiSource, wikidataSource } from './import.js'
import { createClient, flag, option, qid } from './wikimedia.js'

export const DISEASES_VERSION = 1

export const GROUPS = [
  {
    id: 'infections',
    label: 'Infections',
    articles: [
      'Tuberculosis',
      'Cholera',
      'Typhoid fever',
      'Tetanus',
      'Leprosy',
      'Plague (disease)',
      'Diphtheria',
      'Whooping cough',
      'Syphilis',
      'Anthrax',
      'Botulism',
      'Meningitis',
      'Pneumonia',
      'Sepsis',
      'HIV/AIDS',
      'COVID-19',
      'Influenza',
      'Dengue fever',
      'Rabies',
      'Measles',
      'Polio',
      'Hepatitis B',
      'Ebola',
      'Smallpox',
      'Malaria',
    ],
  },
  {
    id: 'cancers',
    label: 'Cancers',
    articles: [
      'Lung cancer',
      'Breast cancer',
      'Colorectal cancer',
      'Prostate cancer',
      'Stomach cancer',
      'Liver cancer',
      'Pancreatic cancer',
      'Cervical cancer',
      'Oral cancer',
      'Brain tumor',
      'Leukemia',
      'Melanoma',
    ],
  },
  {
    id: 'heart',
    label: 'Heart and vessels',
    articles: [
      'Myocardial infarction',
      'Stroke',
      'Heart failure',
      'Atherosclerosis',
      'Pulmonary embolism',
    ],
  },
  {
    id: 'other',
    label: 'Other diseases',
    articles: [
      'Type 2 diabetes',
      'Asthma',
      'Chronic obstructive pulmonary disease',
      'Cirrhosis',
      'Chronic kidney disease',
      "Alzheimer's disease",
      "Parkinson's disease",
      'Amyotrophic lateral sclerosis',
    ],
  },
  {
    id: 'cancer-basics',
    label: 'How cancer works',
    articles: ['Cancer', 'Metastasis', 'Carcinoma', 'Sarcoma', 'Lymphoma'],
  },
  {
    id: 'microbes',
    label: 'Microbes in the body',
    articles: [
      'Human microbiome',
      'Gut microbiota',
      'Skin flora',
      'Lactobacillus',
      'Bifidobacterium',
      'Escherichia coli',
      'Staphylococcus epidermidis',
      'Staphylococcus aureus',
      'Streptococcus pneumoniae',
      'Mycobacterium tuberculosis',
      'Helicobacter pylori',
    ],
  },
]

/** Sections of a page, in the order they are shown. */
export const DISEASE_SECTIONS = [
  'overview',
  'signs',
  'cause',
  'transmission',
  'mechanism',
  'types',
  'biology',
  'role',
  'diagnosis',
  'prevention',
  'treatment',
  'outlook',
  'epidemiology',
]

const HEADING_RULES = [
  ['signs', /^(signs|symptoms|presentation|clinical (features|presentation))|^complications$/],
  ['transmission', /^(transmission|spread|routes of|mode of transmission)/],
  ['cause', /^(causes?|etiology|aetiology|risk factors|virology|microbiology)\b/],
  ['mechanism', /^(mechanisms?|pathophysiology|pathogenesis|pathology|life ?cycle)\b/],
  ['types', /^(classification|types|stages|staging|subtypes)\b/],
  ['diagnosis', /^(diagnosis|screening|detection|laboratory diagnosis)\b/],
  ['prevention', /^(prevention|vaccin|prophylaxis)/],
  ['treatment', /^(treatment|management|therap|medication|antibiotic)/],
  ['outlook', /^(prognosis|outlook|outcomes?|survival)\b/],
  ['epidemiology', /^epidemiology/],
  [
    'role',
    /^(role|functions?|human health|health|clinical (significance|relevance)|diseases?|uses|relationship|interactions?|probiotic)\b/,
  ],
  [
    'biology',
    /^(biology|characteristics|description|metabolism|genetics|structure|composition|species|taxonomy|habitat|acquisition)\b/,
  ],
]

export function diseaseSection(heading) {
  const text = heading.toLowerCase().replace(/\s+/g, ' ').trim()
  for (const [key, pattern] of HEADING_RULES) if (pattern.test(text)) return key
  return null
}

/**
 * The structures for the places Wikidata names: by Wikidata id, or by the same name ("lung"
 * for the item "human lung" and the structure "Lungs"). A group stands for its parts.
 */
export function matchPlaces(places, structures) {
  const ids = new Set()
  const matched = new Set()
  for (const place of places) {
    let found = structures.filter((s) => s.wikidata === place.wikidata)
    if (!found.length && place.label) {
      const name = generalName(place.label) ?? place.label
      found = structures.filter((s) => sameName(s.name, name))
    }
    for (const structure of found) ids.add(structure.id)
    if (found.length) matched.add(place.wikidata)
  }
  return { ids: [...ids], unmatched: places.filter((place) => !matched.has(place.wikidata)) }
}

// Words of the introduction that are too general, or usually mean something else.
const NOT_PLACES = new Set(['body', 'back', 'head', 'cell', 'tail', 'root', 'base', 'neck'])

/**
 * The whole organs an introduction names. Only organs, bones and glands with a one- or
 * two-word name count, and "skin" stands for the skin layer's top group.
 */
export function placesInText(text, structures) {
  const words = ` ${text.toLowerCase().replace(/[^\p{L}]+/gu, ' ')} `
  const says = (name) => words.includes(` ${name} `)
  const ids = []
  for (const structure of structures) {
    if (structure.system === 'regions' || structure.system === 'insertions') continue
    const name = structure.name.toLowerCase()
    const single = name.replace(/s$/, '')
    if (single.length < 4 || NOT_PLACES.has(single) || !/^\p{L}+( \p{L}+)?$/u.test(name)) continue
    if (says(name) || says(single) || says(`${single}s`)) ids.push(structure.id)
  }
  // "Skin" often means a skin test or a rash, so it only counts when no organ is named.
  if (!ids.length && says('skin')) {
    const skin = structures.find((s) => s.system === 'regions' && !s.parent)
    if (skin) ids.push(skin.id)
  }
  return ids
}

async function fetchPage(client, wiki, title) {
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
  if (!page || page.missing || !page.extract || !page.revisions?.length) return null
  const { sections, skipped } = toSections(readExtract(page.extract), {
    keys: DISEASE_SECTIONS,
    sectionOf: diseaseSection,
  })
  return { page, sections, skipped }
}

const placesQuery = (ids) => `SELECT ?item ?value ?valueLabel WHERE {
  VALUES ?item { ${ids.map((id) => `wd:${id}`).join(' ')} }
  { ?item wdt:P927 ?value } UNION { ?item wdt:P689 ?value }
  OPTIONAL { ?value rdfs:label ?valueLabel FILTER(LANG(?valueLabel) = "en") }
}`

async function main() {
  const data = option('data')
  const cache = option('cache')
  if (!data || !cache) {
    console.error(
      'Usage: node pipeline/content/diseases.js --data <folder> --cache <folder> [--review <file>] [--refresh] [--contact <address>]',
    )
    process.exit(2)
  }
  const client = createClient({ cache, contact: option('contact'), refresh: flag('refresh') })
  const importedAt = new Date().toISOString().slice(0, 10)
  const { structures } = JSON.parse(readFileSync(join(data, 'structures.json'), 'utf8'))

  const pages = []
  const problems = []
  for (const group of GROUPS) {
    for (const title of group.articles) {
      const enwiki = await fetchPage(client, 'enwiki', title)
      const id = enwiki?.page.pageprops?.wikibase_item
      if (!id) {
        problems.push({ title, problem: 'no English article or Wikidata item' })
        continue
      }
      if (!sameName(enwiki.page.title, title)) {
        problems.push({ title, problem: `redirects to "${enwiki.page.title}"` })
      }
      const simpleTitle = enwiki.page.langlinks?.find((link) => link.lang === 'simple')?.title
      let simplewiki = simpleTitle ? await fetchPage(client, 'simplewiki', simpleTitle) : null
      // A Simple English article about something else is refused.
      if (simplewiki && simplewiki.page.pageprops?.wikibase_item !== id) simplewiki = null
      pages.push({ id, group: group.id, articles: { enwiki, simplewiki } })
    }
  }

  const places = new Map(pages.map(({ id }) => [id, []]))
  for (const row of await client.sparql(placesQuery([...places.keys()]))) {
    const list = places.get(qid(row.item))
    const wikidata = qid(row.value)
    if (!list.some((place) => place.wikidata === wikidata)) {
      list.push({ wikidata, label: row.valueLabel ?? null })
    }
  }
  const revisions = await client.api('www.wikidata.org', {
    action: 'query',
    titles: pages
      .slice(0, 50)
      .map(({ id }) => id)
      .join('|'),
    prop: 'revisions',
    rvprop: 'ids',
  })
  const more = await client.api('www.wikidata.org', {
    action: 'query',
    titles: pages
      .slice(50)
      .map(({ id }) => id)
      .join('|'),
    prop: 'revisions',
    rvprop: 'ids',
  })
  const revisionOf = new Map(
    [...(revisions?.query?.pages ?? []), ...(more?.query?.pages ?? [])].map((page) => [
      page.title,
      page.revisions?.[0]?.revid,
    ]),
  )

  const folder = join(data, 'diseases')
  mkdirSync(folder, { recursive: true })
  const list = []
  for (const { id, group, articles } of pages) {
    const sources = {}
    const sections = {}
    for (const [wiki, article] of Object.entries(articles)) {
      if (!article) continue
      sources[wiki] = wikiSource(wiki, article.page, importedAt)
      for (const [key, section] of Object.entries(article.sections)) {
        sections[key] ??= {}
        sections[key][WIKIS[wiki].mode] = {
          source: wiki,
          heading: section.heading,
          blocks: section.blocks,
        }
      }
    }
    const found = matchPlaces(places.get(id), structures)
    const intro = ['enwiki', 'simplewiki']
      .flatMap((wiki) => articles[wiki]?.sections.overview?.blocks ?? [])
      .map((block) => block.text ?? (block.items ?? []).join(' '))
      .join(' ')
    const basis = found.ids.length ? 'wikidata' : 'introduction'
    if (basis === 'introduction') found.ids = placesInText(intro, structures)
    if (basis === 'wikidata') sources.wikidata = wikidataSource(id, revisionOf.get(id), importedAt)
    const name = articles.enwiki.page.title.replace(/ \(disease\)$/, '')
    const ordered = Object.fromEntries(
      DISEASE_SECTIONS.filter((key) => sections[key]).map((key) => [key, sections[key]]),
    )
    const page = {
      version: DISEASES_VERSION,
      id,
      name,
      group,
      structures: found.ids,
      ...(found.ids.length && { basis }),
      sources,
      sections: ordered,
    }
    writeFileSync(join(folder, `${id}.json`), `${JSON.stringify(page, null, 2)}\n`)
    list.push({ id, name, group, structures: found.ids })
    if (!found.ids.length || found.unmatched.length) {
      problems.push({ title: name, matched: found.ids, unmatched: found.unmatched })
    }
  }
  const index = {
    version: DISEASES_VERSION,
    groups: GROUPS.map(({ id, label }) => ({ id, label })),
    pages: list,
  }
  writeFileSync(join(folder, 'index.json'), `${JSON.stringify(index, null, 2)}\n`)
  const review = option('review')
  if (review) writeFileSync(review, `${JSON.stringify(problems, null, 2)}\n`)
  const shown = list.filter((page) => page.structures.length).length
  console.log(`${list.length} pages written, ${shown} with body parts to show in 3D.`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
