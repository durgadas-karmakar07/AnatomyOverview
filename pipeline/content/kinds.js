// Gives parts without an article of their own the article about what they are: "Distal phalanx
// of second finger of hand" shows "Phalanx bone", "Dorsum of foot" shows "Foot", the place where
// a muscle is attached shows the muscle. The app names the article, so nobody takes the text for
// one about the part alone.
//
// Adds `about`, the Wikidata id of the article's file in content/, to the structures of both
// bodies, and imports the articles that are not there yet. Run it last, after import.js for both
// bodies.
//
// Usage: node pipeline/content/kinds.js --data <AnatomyOverview-data> --cache <folder>
//          [--contact <address>]

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { formatIndex } from '../models/structures.js'
import { buildContent, byItem, fetchArticle, onlyHers, resolveTitles } from './import.js'
import { createClient, option } from './wikimedia.js'

/**
 * English Wikipedia article -> names of the parts it stands for, checked by hand. The first row
 * that fits counts, so special rows come before general ones. Only parts without a text of their
 * own are looked up here.
 */
export const KINDS = [
  // Skin: head and neck.
  ['Forehead', /^Frontal region$/],
  ['Occipital bone', /^Occipital region$/],
  ['Scalp', /^Parietal region$/],
  ['Temple (anatomy)', /^Temporal region$/],
  ['Mastoid part of the temporal bone', /^Mastoid region$/],
  ['Cheek', /^(Buccal|Zygomatic|Infra-orbital|Parotideomasseteric) region$/],
  ['Chin', /^(Mental region|Mentolabial sulcus)$/],
  ['Human nose', /^Nasal region$/],
  ['Lip', /^(Oral region|Angle of mouth|Tubercle of upper lip)$/],
  ['Eyelid', /^Orbital region$/],
  [
    'Auricle (anatomy)',
    /auricle$|^Auricular region$|conch(a|ae)$|^Eminentia |^Fossa antihelica$|^Scapha$|^Triangular fossa$|^Posterior auricular groove$/,
  ],
  ['Neck', /^Posterior region of neck$/],
  ['Sternocleidomastoid muscle', /^Sternocleidomastoid region$/],
  ['Supraclavicular fossa', /supraclavicular fossa$/],
  // Skin: trunk.
  ['Human back', /^(Infrascapular|Interscapular|Vertebral|Sacral|Scapular) region$/],
  ['Breast', /^(Inframammary|Mammary) region$/],
  ['Thorax', /^(Pectoral|Presternal) region$|^Lateral region of thorax$/],
  ['Anus', /^Anal region$/],
  ['Buttocks', /^Gluteal region$/],
  // Skin: arm and hand.
  ['Shoulder', /^Deltoid region$/],
  ['Arm', /^(Anterior|Posterior) region of arm$|^Lateral bicipital groove$/],
  ['Elbow', /^(Anterior|Posterior) region of elbow$/],
  ['Forearm', /region of forearm$|border of forearm$/],
  ['Wrist', /region of wrist$/],
  ['Finger', /surfaces of digits of hand$/],
  ['Hand', /^(Palm|Dorsum of hand)$/],
  // Skin: leg and foot.
  ['Thigh', /region of thigh$/],
  ['Popliteal fossa', /^Posterior region of knee$/],
  ['Knee', /^Anterior region of knee$/],
  ['Calf (leg)', /^Posterior region of leg$/],
  ['Human leg', /^Anterior region of leg$/],
  ['Malleolus', /^(Lateral|Medial) malleolus$|retromalleolar region$/],
  ['Ankle', /^Anterior region of ankle$/],
  ['Heel', /^Heel region$/],
  ['Toe', /surfaces of digits of foot$/],
  ['Arches of the foot', /arch of foot$/],
  ['Foot', /^Dorsum of foot$|border of foot$|^Metatarsal region$/],
  ['Nail (anatomy)', /^(Nail plate|Perionyx)/],
  // Hairs.
  ['Eyebrow', /^Hairs of eyebrow$/],
  ['Nasal hair', /^Hairs of vestibule of nose$/],
  ['Ear hair', /^Hairs of tragus$/],
  ['Underarm hair', /^Axillary hairs$/],
  ['Hair', /^Hairs of head$/],
  // Bones and joints.
  ['Cervical vertebrae', /^Vertebra C\d$/],
  ['Thoracic vertebrae', /^Vertebra T\d+$/],
  ['Lumbar vertebrae', /^Vertebra L\d$/],
  ['Phalanx bone', / phalanx of /],
  ['Sesamoid bone', /^Sesamoid bones? of /],
  ['Cuneiform bones', /cuneiform bone$/],
  ['Paranasal sinuses', /^(Anterior|Middle|Posterior) cells of ethmoid bone$/],
  ['Frontal sinus', /^Sinus of frontal bone$/],
  ['Sphenoid sinus', /^Sinus of sphenoid bone$/],
  ['Intervertebral disc', /^(Intervertebral disc|Nucleus pulposus) /],
  ['Capsule of hip joint', /^(Articular capsule of hip joint|Frenula capsulae)$/],
  ['Articular capsule of the knee joint', /^Articular capsule of knee joint$/],
  ['Elbow', /^Articular capsule of elbow joint$/],
  ['Wrist', /^Articular capsule of radiocarpal joint$/],
  ['Iliofemoral ligament', /part of iliofemoral ligament$/],
  ['Medial collateral ligament', /part of tibial collateral ligament$/],
  ['Coronary ligament of the knee', /meniscotibial ligament/],
  ['Meniscus (anatomy)', /^Meniscopatellar ligament$/],
  ['Glenohumeral ligaments', /glenohumeral ligament$/],
  // Teeth.
  ['Maxillary central incisor', /^Upper medial incisor$/],
  ['Maxillary lateral incisor', /^Upper lateral incisor$/],
  ['Maxillary canine', /^Upper canine$/],
  ['Maxillary first premolar', /^Upper first premolar$/],
  ['Maxillary second premolar', /^Upper second premolar$/],
  ['Maxillary first molar', /^Upper first molar tooth$/],
  ['Maxillary second molar', /^Upper second molar tooth$/],
  ['Mandibular central incisor', /^Lower medial incisor$/],
  ['Mandibular lateral incisor', /^Lower lateral incisor$/],
  ['Mandibular canine', /^Lower canine$/],
  ['Mandibular first premolar', /^Lower first premolar$/],
  ['Mandibular second premolar', /^Lower second premolar$/],
  ['Mandibular first molar', /^Lower first molar tooth$/],
  ['Mandibular second molar', /^Lower second molar tooth$/],
  // Muscles, tendons and bursae.
  ['Scalene muscles', /^Scalenus /],
  ['Gemelli muscles', /gemellus muscle$/],
  ['Thyroarytenoid muscle', /thyro-arytenoid muscle$/],
  ['Cricothyroid muscle', /part of cricothyroid muscle$/],
  ['Flexor pollicis brevis muscle', /head of flexor pollicis brevis$/],
  ['Adductor pollicis muscle', /head of adductor pollicis$/],
  ['Pronator teres muscle', /head of pronator teres$/],
  ['Flexor carpi ulnaris muscle', /head of flexor carpi ulnaris$/],
  ['Extensor carpi ulnaris muscle', /head of extensor carpi ulnaris$/],
  ['Flexor digitorum superficialis muscle', /head of flexor digitorum superficialis$/],
  ['Gastrocnemius muscle', /head of gastrocnemius$/],
  ['Biceps femoris muscle', /head of biceps femoris$/],
  ['Orbicularis oculi muscle', /part of orbicularis oculi$/],
  ['Masseter muscle', /part of masseter$/],
  ['Lateral pterygoid muscle', /head of lateral pterygoid muscle$/],
  ['Intertransversarii', /intertransversarii/],
  ['Prepatellar bursa', /prepatellar bursa$/],
  [
    'Knee bursae',
    /^(Suprapatellar|Semimembranosus) bursa$|infrapatellar bursa$|bursa of (gastrocnemius muscle|tuberosity of tibia)$/,
  ],
  ['Subacromial bursa', /^Subdeltoid bursa$/],
  ['Synovial bursa', /\bbursae?\b/i],
  ['Tendon sheath', /sheath/i],
  // Vessels.
  ['Common carotid artery', /^(Left|Right) common carotid artery$/],
  ['Subclavian artery', /^(Left|Right) subclavian artery$/],
  ['Subclavian vein', /^(Left|Right) subclavian vein$/],
  ['Brachiocephalic vein', /^(Left|Right) brachiocephalic vein$/],
  ['Renal artery', /^(Left|Right) renal artery$/],
  ['Renal vein', /^(Left|Right) renal vein$/],
  ['Testicular artery', /^(Left|Right) testicular artery$/],
  ['Testicular vein', /^(Left|Right) testicular vein$/],
  ['Inferior vena cava', /^Inferior vena cava \(/],
  ['Pulmonary artery', /^(Pulmonary trunk|(Left|Right) pulmonary artery)$/],
  ['Pulmonary vein', /^(Left|Right) (inferior|superior) pulmonary vein$/],
  ['Middle cerebral artery', /^Middle cerebral artery \(/],
  ['Ascending lumbar vein', /ascending lumbar vein$/],
  ['Subcostal vein', /subcostal vein$/],
  ['Superior phrenic vein', /superior phrenic vein$/],
  ['Superior intercostal vein', /superior intercostal vein$/],
  ['Intercostal arteries', /posterior intercostal arter(y|ies)$|^Supreme intercostal artery$/],
  ['Ophthalmic veins', /^Ophthalmic vein$/],
  // Lymph nodes.
  ['Inguinal lymph nodes', /superficial inguinal nodes$|deep inguinal node\)?$/],
  ['External iliac lymph nodes', /external iliac nodes$|lacunar node\)?$/],
  ['Common iliac lymph nodes', /common iliac nodes$|^Subaortic nodes$/],
  ['Internal iliac lymph nodes', /gluteal nodes$|^Obturator nodes$/],
  ['Sacral lymph nodes', /sacral nodes$/],
  ['Popliteal lymph nodes', /popliteal nodes$/],
  ['Periaortic lymph nodes', /aortic nodes$|caval nodes$|^Intermediate lumbar nodes$/],
  ['Celiac lymph nodes', /^Coeliac nodes$/],
  ['Inferior mesenteric lymph nodes', /^Inferior mesenteric nodes$/],
  ['Superior mesenteric lymph nodes', /mesenteric nodes$/],
  ['Submental lymph nodes', /^Submental nodes$/],
  ['Submandibular lymph nodes', /^Submandibular nodes$/],
  ['Occipital lymph nodes', /^Occipital nodes$/],
  ['Mastoid lymph nodes', /^Mastoid nodes$/],
  ['Parotid lymph nodes', /parotid nodes$|^(Pre|Infra)-auricular nodes$/],
  ['Retropharyngeal lymph nodes', /^Retropharyngeal nodes$/],
  ['Supraclavicular lymph nodes', /^Supraclavicular nodes$/],
  ['Jugulodigastric lymph node', /^Jugulodigastric node$/],
  ['Deep cervical lymph nodes', /jugular nodes?$|deep lateral cervical nodes$/],
  ['Tracheobronchial lymph nodes', /tracheobronchial nodes$/],
  ['Supratrochlear lymph nodes', /^(Supratrochlear|Cubital) nodes$/],
  ['Axillary lymph nodes', /^(Brachial|Interpectoral) nodes$/],
  // Organs.
  ['Atrium (heart)', /^(Left|Right) atrium$/],
  ['Ventricle (heart)', /^(Left|Right) ventricle$/],
  ['Papillary muscle', /papillary muscle of (left|right) ventricle$/],
  ['Bronchopulmonary segment', /bronchopulmonary segment$/],
  ['Bronchus', /main bronchus$|segmental bronchus/],
  ['Hepatic artery proper', /hepatic artery/],
  ['Portal vein', /branch of hepatic portal vein$/],
  ['Renal calyx', /calices$/],
  ['Renal medulla', /^Renal (papillae|pyramids)$/],
  ['Ileocecal valve', /^Ileocaecal valve$/],
  ['Colic flexures', /flexure of colon$/],
  ['Cervical canal', /os of uterus$/],
  ['Cervix', /^Cervicovaginal junction$/],
  ['Areolar gland', /^Areolar tubercles$/],
  ['Lactiferous duct', /^Lactiferous sinuses$/],
  ['Mammary gland', /^(Fat of breast|Lobes of mammary gland)$/],
  // Eye.
  ['Corneal limbus', /^Corneoscleral junction$/],
  ['Conjunctiva', /conjunctiva$/],
  ['Aqueous humour', /^Aqueous humou?r$/],
  ['Zonule of Zinn', /^Zonular fibres$/],
  // Brain and spinal cord.
  [
    'Grey columns',
    /horn of spinal cord$|^(Intermediomedial nucleus|Lateral intermediate substance)$/,
  ],
  ['Orbital gyri', /orbital gyrus$/],
  ['Inferior frontal gyrus', /part of inferior frontal gyrus$/],
  ['Occipital gyri', /occipital gyrus$/],
  ['Operculum (brain)', /operculum$/],
  ['Fusiform gyrus', /part of fusiform gyrus$/],
  ['Cingulate cortex', /part of cingulate gyrus$/],
  ['Paracentral lobule', /part of paracentral lobule$/],
  ['Parahippocampal gyrus', /parahippocampal gyrus$/],
  ['Lateral ventricles', /of lateral ventricle$/],
  ['Central canal', /^Central canal /],
  ['White matter', /^White matter of /],
]

/** The place where a muscle is attached: "Adductor longus (insertion)", "Bucinator (origin 1)". */
const ATTACHMENT = /^(.*?)\s*\((?:origin|insertion)[^)]*\)$/i

const plain = (name) =>
  name
    .toLowerCase()
    .replace(/[()]/g, '')
    .replace(/ muscles?$/, '')
    .trim()

/** Article title for a part without a text of its own; null when no row fits. */
export function kindOf(name) {
  return KINDS.find(([, fits]) => fits.test(name))?.[0] ?? null
}

/** Item id of the text of the muscle that an attachment area belongs to; null for other parts. */
export function muscleText(structure, byName, byId) {
  const muscle = ATTACHMENT.exec(structure.name)?.[1]
  if (!muscle) return null
  const seen = new Set()
  for (let next = byName.get(plain(muscle)); next && !seen.has(next.id);) {
    seen.add(next.id)
    if (next.hasContent) return next.kind === 'muscle' ? next.wikidata : null
    next = byId.get(next.parent)
  }
  return null
}

/**
 * Adds `about` to the structures of one body that need it, and takes away older ones.
 * @param {object[]} structures
 * @param {Map<string, string>} itemOf article title -> item id
 * @param {Set<string>} files item ids with a content file
 */
export function withKinds(structures, itemOf, files) {
  const byId = new Map(structures.map((structure) => [structure.id, structure]))
  const byName = new Map()
  for (const structure of structures) {
    const key = plain(structure.name)
    if (structure.system === 'muscular' && !byName.has(key)) byName.set(key, structure)
  }
  return structures.map((old) => {
    const structure = { ...old }
    delete structure.about
    if (structure.hasContent) return structure
    const about = muscleText(structure, byName, byId) ?? itemOf.get(kindOf(structure.name))
    return about && files.has(about) ? { ...structure, about } : structure
  })
}

async function main() {
  const [data, cache] = [option('data'), option('cache')]
  if (!data || !cache) {
    console.error('Usage: node pipeline/content/kinds.js --data <folder> --cache <folder>')
    process.exit(2)
  }
  const client = createClient({ cache, contact: option('contact') })
  const importedAt = new Date().toISOString().slice(0, 10)
  const paths = ['structures.json', 'woman/structures.json']
    .map((file) => join(data, file))
    .filter((path) => existsSync(path))
  const indexes = paths.map((path) => JSON.parse(readFileSync(path, 'utf8')))
  const everyone = byItem([
    ...indexes[0].structures,
    ...(indexes[1] ? onlyHers(indexes[0], indexes[1]) : []),
  ])

  const needed = new Set()
  for (const { structures } of indexes) {
    for (const { name, hasContent } of structures) if (!hasContent) needed.add(kindOf(name))
  }
  needed.delete(null)
  const resolved = await resolveTitles(client, 'en.wikipedia.org', [...needed])
  const itemOf = new Map()
  const files = new Set()
  for (const title of needed) {
    const { item, title: article } = resolved.get(title) ?? {}
    if (!item || article !== title) {
      console.log(`not used: "${title}" leads to ${article ? `"${article}"` : 'nothing'}`)
      continue
    }
    itemOf.set(title, item)
    const file = join(data, 'content', `${item}.json`)
    if (existsSync(file)) continue
    const enwiki = await fetchArticle(client, 'enwiki', article, item)
    if (enwiki.problem) {
      console.log(`left out: "${article}" is ${enwiki.problem}`)
      continue
    }
    const simple = enwiki.page.langlinks?.find((link) => link.lang === 'simple')?.title
    const simplewiki = simple ? await fetchArticle(client, 'simplewiki', simple, item) : null
    const structures = everyone.get(item) ?? []
    const content = buildContent({
      id: item,
      structures,
      articles: { enwiki, simplewiki: simplewiki?.problem ? null : simplewiki },
      facts: {},
      revision: null,
      idsOf: everyone,
      importedAt,
      name: article,
    })
    writeFileSync(file, `${JSON.stringify(content, null, 2)}\n`)
    console.log(`new text: ${article} (${item})`)
  }

  const hasFile = (item) => files.has(item) || existsSync(join(data, 'content', `${item}.json`))
  for (const { structures } of indexes) {
    for (const { wikidata } of structures) if (wikidata && hasFile(wikidata)) files.add(wikidata)
  }
  for (const item of itemOf.values()) if (hasFile(item)) files.add(item)
  indexes.forEach((index, i) => {
    const structures = withKinds(
      index.structures.map((structure) => ({
        ...structure,
        hasContent: files.has(structure.wikidata),
      })),
      itemOf,
      files,
    )
    writeFileSync(paths[i], formatIndex({ ...index, structures }))
    const drawn = structures.filter(({ mesh }) => mesh)
    console.log(
      `${paths[i]}: of ${drawn.length} parts ${drawn.filter((s) => s.hasContent).length} have a text of their own, ${drawn.filter((s) => s.about).length} one about what they are`,
    )
  })
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
