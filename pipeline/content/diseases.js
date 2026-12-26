// Imports sourced pages about diseases, cancer and microbes into diseases/ in the data
// repository: diseases/index.json (the list) and diseases/<Wikidata id>.json (one page each).
//
// The list below only chooses which articles to import and the group they are listed in.
// Everything a reader sees comes from the sources:
// - text from the English (MBBS mode) and Simple English (Basic mode) Wikipedia articles;
// - the body parts to show in 3D from Wikidata: anatomical location (P927) and afflicts
//   (P689), matched to structures by Wikidata id, or by exactly the same name;
// - where Wikidata names no place in the model, the body parts named by the sentences of the
//   story (`basis: "story"`) or else in the introduction of the article (`"introduction"`),
//   so the reader can be told where they come from;
// - the story shown step by step in the 3D body: whole sentences of the articles, chosen by
//   the rules in disease-story.js and disease-rules.js;
// - short facts from Wikidata, and the germs behind an infection with their kind and form,
//   read from the articles of the germs (disease-facts.js).
// Places are looked up in both bodies, the man's and the woman's. A page without a place gets
// an empty list and is reported, and so is a page that tells fewer than two steps.
//
// Usage: node pipeline/content/diseases.js --data <AnatomyOverview-data> --cache <folder>
//          [--review <file>] [--refresh] [--contact <address>]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  articlesQuery,
  causesOf,
  factsOf,
  factsQuery,
  germOf,
  kindInArticle,
  standingOf,
} from './disease-facts.js'
import { bodyOf, placesOfStory, storyOf } from './disease-page.js'
import { createPlaces } from './disease-places.js'
import { STORY_OF_GROUP } from './disease-rules.js'
import { articleSentences, withoutSounds } from './disease-sentences.js'
import { readExtract, toSections } from './extract.js'
import { WIKIS, generalName, sameName, wikiSource, wikidataSource } from './import.js'
import { chunks, createClient, flag, option, qid } from './wikimedia.js'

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
      'Yellow fever',
      'Lassa fever',
      'Chagas disease',
      'African trypanosomiasis',
      'Encephalitis',
      'Peritonitis',
      'Infective endocarditis',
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
      'Ovarian cancer',
      'Kidney cancer',
      'Bladder cancer',
      'Esophageal cancer',
      'Thyroid cancer',
      'Multiple myeloma',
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
      'Aortic aneurysm',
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
      'Pneumothorax',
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

/** The places in both bodies: what neither has is unmatched. */
function matchInBoth(places, man, woman) {
  const [his, hers] = [man, woman].map((structures) => matchPlaces(places, structures))
  const missing = new Set(hers.unmatched.map((place) => place.wikidata))
  return {
    ids: [...new Set([...his.ids, ...hers.ids])],
    unmatched: his.unmatched.filter((place) => missing.has(place.wikidata)),
  }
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

export async function fetchPage(client, wiki, title) {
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
  const tokens = withoutSounds(readExtract(page.extract))
  const { sections, skipped } = toSections(tokens, {
    keys: DISEASE_SECTIONS,
    sectionOf: diseaseSection,
  })
  return { page, sections, skipped, sentences: articleSentences(tokens) }
}

/**
 * The germs that Wikidata gives as causes, by id, read from the introductions of their own
 * English articles (or from the page here, for a germ that has one).
 */
async function fetchGerms(client, causes, pages, importedAt) {
  const germs = new Map()
  const rows = await client.sparql(articlesQuery(causes))
  const nameOf = new Map(rows.map((row) => [qid(row.item), row.itemLabel]))
  const titles = [...new Set(rows.map((row) => row.title))].sort()
  const add = (page, sentences) => {
    const id = page.pageprops?.wikibase_item
    // "Virus" is no germ, and an article about something else is refused.
    if (!nameOf.has(id) || germs.has(id) || id === 'Q808') return
    const germ = germOf({ id, name: nameOf.get(id), sentences })
    if (!germ) return
    const standing = standingOf(sentences, germ.name)
    germs.set(id, {
      ...germ,
      ...(standing.length && { standing }),
      source: wikiSource('enwiki', page, importedAt),
    })
  }
  for (const { articles } of pages) add(articles.enwiki.page, articles.enwiki.sentences)
  for (const some of chunks(titles, 20)) {
    const answer = await client.api(WIKIS.enwiki.host, {
      action: 'query',
      prop: 'extracts|revisions|pageprops',
      exintro: '1',
      exlimit: '20',
      titles: some.join('|'),
      redirects: '1',
      rvprop: 'ids|timestamp',
      ppprop: 'wikibase_item',
    })
    for (const page of answer?.query?.pages ?? []) {
      if (page.extract) add(page, articleSentences(withoutSounds(readExtract(page.extract))))
    }
  }
  return germs
}

/** The germs of one page: those Wikidata names, or the kinds its own article names. */
function germsOfPage({ id, group, articles }, rows, germs) {
  if (group !== 'infections') return []
  const named = causesOf(rows, new Set([id]))
    .map((cause) => germs.get(cause))
    .filter(Boolean)
  if (named.length) return named
  const found = kindInArticle(articles.enwiki.sentences)
  return (found?.kinds ?? []).map((kind) => ({ kind, evidence: [found.text] }))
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
  const womanIndex = join(data, 'woman', 'structures.json')
  const woman = existsSync(womanIndex)
    ? JSON.parse(readFileSync(womanIndex, 'utf8')).structures
    : []
  const finder = createPlaces(structures, woman)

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
  const facts = await client.sparql(factsQuery([...places.keys()]))
  const infections = pages.filter(({ group }) => group === 'infections')
  const causes = causesOf(facts, new Set(infections.map(({ id }) => id)))
  const germs = await fetchGerms(client, causes, pages, importedAt)
  const revisionOf = new Map()
  for (const some of chunks(pages, 50)) {
    const revisions = await client.api('www.wikidata.org', {
      action: 'query',
      titles: some.map(({ id }) => id).join('|'),
      prop: 'revisions',
      rvprop: 'ids',
    })
    for (const page of revisions?.query?.pages ?? []) {
      revisionOf.set(page.title, page.revisions?.[0]?.revid)
    }
  }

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
    const name = articles.enwiki.page.title.replace(/ \(disease\)$/, '')
    const sentences = Object.fromEntries(
      Object.entries(articles).map(([wiki, article]) => [wiki, article?.sentences]),
    )
    const found = matchInBoth(places.get(id), structures, woman)
    const inName = finder.find(name).flatMap(({ ids }) => ids)
    const about = new Set([...inName, ...found.ids])
    const story = storyOf(STORY_OF_GROUP[group], sentences, { places: finder, name, about })
    const intro = ['enwiki', 'simplewiki']
      .flatMap((wiki) => articles[wiki]?.sections.overview?.blocks ?? [])
      .map((block) => block.text ?? (block.items ?? []).join(' '))
      .join(' ')
    let basis = 'wikidata'
    if (!found.ids.length) {
      const named = [structures, woman].flatMap((list) => placesInText(intro, list))
      const own = placesOfStory(story, new Set(named))
      basis = own.length ? 'story' : 'introduction'
      found.ids = own.length ? own : [...new Set(named)]
    }
    // "Breast cancer" is about the breast, whatever else its item names.
    if (inName.length) found.ids = [...new Set([...inName, ...found.ids])]
    const known = factsOf(facts, id, articles.enwiki.sentences.map(({ text }) => text).join(' '))
    const own = germsOfPage({ id, group, articles }, facts, germs)
    const standing = group === 'microbes' ? standingOf(articles.enwiki.sentences, name) : []
    const organism =
      group === 'microbes' && germOf({ id, name, sentences: articles.enwiki.sentences })
    if (basis === 'wikidata' || known.length) {
      sources.wikidata = wikidataSource(id, revisionOf.get(id), importedAt)
    }
    const body = bodyOf(found.ids, structures, woman)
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
      ...(body && { body }),
      sources,
      ...(own.length && { germs: own }),
      ...(organism && { germs: [organism] }),
      ...(standing.length && { standing }),
      ...(known.length && { facts: known }),
      ...(story && { story }),
      sections: ordered,
    }
    writeFileSync(join(folder, `${id}.json`), `${JSON.stringify(page, null, 2)}\n`)
    list.push({
      id,
      name,
      group,
      structures: found.ids,
      ...(body && { body }),
      ...(story && { steps: story.length }),
      ...(standing.length && { standing: standing.map(({ key }) => key) }),
    })
    if (!story) problems.push({ title: name, problem: 'its article tells fewer than two steps' })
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
  const told = list.filter((page) => page.steps).length
  console.log(
    `${list.length} pages written, ${shown} with body parts to show in 3D, ${told} with a story.`,
  )
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
