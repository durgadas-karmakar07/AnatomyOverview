import { describe, expect, it } from 'vitest'
import { kindInArticle } from '../pipeline/content/disease-facts.js'
import { createPlaces } from '../pipeline/content/disease-places.js'
import { roleOf } from '../pipeline/content/disease-roles.js'
import { articleSentences, withoutSounds } from '../pipeline/content/disease-sentences.js'
import { chooseStory, judge } from '../pipeline/content/disease-story.js'
import { doubtsIn } from '../pipeline/models/validate.js'

const named = (id, name, system = 'visceral') => ({ id, name, system, mesh: {} })
const places = createPlaces([
  named('prostate', 'Prostate'),
  named('male-genital-system', 'Male reproductive system'),
  named('urinary-bladder', 'Bladder'),
  named('pancreas', 'Pancreas'),
  named('stomach', 'Stomach'),
  named('oesophagus', 'Esophagus'),
  named('pharynx', 'Pharynx'),
  named('nasopharynx', 'Nasopharynx'),
  named('lungs', 'Lungs'),
  named('liver', 'Liver'),
  named('heart', 'Heart'),
  named('kidney-left', 'Kidney'),
  named('kidney-right', 'Kidney'),
  named('uterus', 'Uterus'),
  named('cervix-of-uterus', 'Cervix'),
  named('ribs', 'Ribs', 'skeletal'),
  named('cranium', 'Skull', 'skeletal'),
  named('brain', 'Brain', 'nervous'),
  named('eye', 'Eye'),
  named('cranial-nerves', 'Cranial nerves', 'nervous'),
  named('vertebral-column', 'Spine', 'skeletal'),
  named('lymph-nodes', 'Lymph nodes', 'lymphoid'),
  named('tracheobronchial-tree', 'Tracheobronchial tree'),
  named('muscular-system', 'Muscular system', 'muscular'),
  named('arterial-system', 'Arterial system', 'cardiovascular'),
  named('venous-system', 'Venous system', 'cardiovascular'),
  named('central-nervous-system', 'Central nervous system', 'nervous'),
  named('peripheral-nervous-system', 'Peripheral nervous system', 'nervous'),
  named('regions-of-human-body', 'Regions of human body', 'regions'),
  named('palm-left', 'Palm', 'regions'),
  named('palm-right', 'Palm', 'regions'),
])

/** The parts of a sentence that something happens at in a step, by their words. */
const shown = (step, text, about) =>
  places
    .find(text)
    .filter((part) => roleOf(step, text, part, about) !== 'place')
    .map(({ words }) => words.toLowerCase())

describe('parts that only say where something is', () => {
  it('leaves only the organ of a cancer as the place where it starts', () => {
    const start = (text) => [...new Set(shown('start', text))]
    expect(
      start(
        'Prostate cancer is the uncontrolled growth of cells in the prostate, a gland in the male reproductive system below the bladder.',
      ),
    ).toEqual(['prostate'])
    expect(
      start(
        'Pancreatic cancer is any cancer with a primary location in the pancreas, a glandular organ lying behind the stomach.',
      ),
    ).toEqual(['pancreas'])
    expect(
      start(
        'It arises from the esophagus—the food pipe that runs between the throat and the stomach.',
      ),
    ).toEqual(['esophagus'])
    expect(start('It develops in the cervix, the lower narrow part of the uterus (womb).')).toEqual(
      ['cervix'],
    )
  })

  it('does not harm an organ that the sentence rules out or only passes', () => {
    expect(
      shown('harm', 'It infects the lymph nodes first, rather than the lungs themselves.'),
    ).toEqual(['lymph nodes'])
    expect(
      shown('harm', 'While usually asymptomatic within the nasopharynx, it inflames the throat.'),
    ).toEqual(['throat'])
    expect(
      shown('harm', 'The clot blocks blood from the right side of the heart to the lungs.'),
    ).toEqual(['lungs'])
    expect(shown('harm', 'The kidneys swell, with pain just under the ribs.')).toEqual(['kidneys'])
    expect(
      shown('harm', 'They include fleeting twitches of muscles that can be seen under the skin.'),
    ).toEqual(['muscles'])
    expect(shown('harm', 'Painful bumps appear under the skin.')).toEqual(['skin'])
    expect(
      shown(
        'harm',
        'The brain may swell, pressure inside the skull may increase, and it may herniate through the skull base.',
      ),
    ).toEqual(['brain'])
    expect(shown('harm', 'It weakens the cranial nerves, which control eye movement.')).toEqual([
      'cranial nerves',
    ])
    expect(shown('harm', 'It is the same as gastroenteritis (stomach flu).')).toEqual([])
    expect(shown('harm', 'Swollen lymph nodes at the base of the skull.')).toEqual(['lymph nodes'])
  })

  it('keeps "outside the lungs" as the start of a spread, and denies it elsewhere', () => {
    expect(shown('spread', 'It can spread outside the lungs.')).toEqual(['lungs'])
    expect(
      shown('start', 'It begins outside the central nervous system in the enteric nervous system.'),
    ).toEqual([])
  })

  it('does not take the muscles of the airways for all muscles, or a spine of nerve cells', () => {
    expect(
      shown('harm', 'They include spasms in the bronchial muscles, inflammation in the airways.'),
    ).toEqual(['airways'])
    expect(shown('harm', 'Severe muscle weakness follows.')).toEqual(['muscle'])
    expect(
      shown(
        'spread',
        'It goes down the axon to the dendritic terminal at the spine and central nervous system.',
      ),
    ).toEqual(['central nervous system'])
  })

  it('counts all vessels only when they are harmed themselves', () => {
    expect(shown('harm', 'It is fluid that leaks out of blood vessels.')).toEqual([])
    expect(shown('harm', 'It damages blood vessels throughout the body.')).toEqual([
      'blood vessels',
    ])
    expect(shown('harm', 'Damage to nerves may cause loss of function.')).toEqual(['nerves'])
  })

  it('finds the palms, but not a palm', () => {
    expect(shown('harm', 'A rash on the palms of the hands.')).toEqual(['palms of the hands'])
    expect(places.find('They use palm oil.')).toEqual([])
  })
})

/** The sentences of an article, one paragraph for each text. */
const article = (heading, ...texts) =>
  articleSentences([
    { type: 'heading', level: 2, text: heading },
    ...texts.map((text) => ({ type: 'p', text })),
  ])
const fits = (step, text, more = {}) => {
  const [sentence] = article(more.heading ?? 'Signs and symptoms', text)
  return judge(step, sentence, { places, ...more }) !== null
}

describe('sentences that tell another story', () => {
  const liver = { kind: 'cancer', name: 'Liver cancer', home: new Set(['liver']) }

  it('refuses cancers that come from elsewhere', () => {
    expect(fits('spread', 'Liver cancer often spreads from the liver to the lungs.', liver)).toBe(
      true,
    )
    for (const text of [
      'Many cancers found in the liver are not true liver cancers but have spread to the liver.',
      'This is in contrast to secondary tumors, which occur when a cancer spreads to the lungs.',
      'They are about four times as common, with about half of metastases spread from the lungs.',
    ]) {
      expect(fits('spread', text, liver)).toBe(false)
    }
    const inHeading = { ...liver, heading: 'Metastasis to liver' }
    expect(fits('spread', 'Cancer often spreads through the blood to the lungs.', inHeading)).toBe(
      false,
    )
  })

  it('refuses causes and look-alikes as an effect, and signs as a treatment', () => {
    const heart = { kind: 'illness', name: 'Heart failure' }
    for (const text of [
      'Other conditions that have symptoms similar to heart failure include kidney failure and liver disease.',
      'Most often, heart failure is caused by heart attacks, high blood pressure, or problems with the heart.',
    ]) {
      expect(fits('harm', text, heart)).toBe(false)
    }
    expect(
      fits(
        'treatment',
        'If peritonitis happens while kidney dialysis treatment is being used, the fluid might look cloudier than usual.',
        { heading: 'Treatment' },
      ),
    ).toBe(false)
  })

  it('refuses a special case of how a germ gets in', () => {
    const text =
      'Ebola may be spread through large droplets; however, this is believed to occur only when a person is very sick.'
    expect(fits('entry', text, { heading: 'Transmission' })).toBe(false)
  })

  it('tells nothing from a paragraph that states a hypothesis', () => {
    const disease = 'Asthma is a disease of the lungs that starts in the lungs.'
    const spread =
      'A clot in the heart breaks off and travels through the bloodstream to the lungs.'
    const steps = (...texts) =>
      chooseStory('illness', article('Pathophysiology', disease, ...texts), { places }).map(
        ({ step }) => step,
      )
    expect(steps(spread)).toContain('travel')
    expect(steps(`Two doctors proposed that it moves. ${spread}`)).not.toContain('travel')
  })
})

describe('the words of an article', () => {
  const clean = (text) => withoutSounds([{ type: 'p', text }])[0].text

  it('loses the left-overs of pronunciations and nothing else', () => {
    expect(clean('Encephalitis (US:, UK:) is inflammation of the brain.')).toBe(
      'Encephalitis is inflammation of the brain.',
    )
    expect(clean('It is known as Ebolavirus (- or; ee-BOH-lə- or ə-BOH-lə-VY-rəs).')).toBe(
      'It is known as Ebolavirus.',
    )
    expect(clean('Leukemia (also spelled leukaemia; pronounced loo-KEE-mee-ə) is a cancer.')).toBe(
      'Leukemia (also spelled leukaemia) is a cancer.',
    )
    const kept = 'It (SARS-CoV-2) spreads (or can spread) by air (or food).'
    expect(clean(kept)).toBe(kept)
  })

  it('reads every kind of germ from a list of causes', () => {
    const { kinds } = kindInArticle(
      articleSentences([
        {
          type: 'p',
          text: 'Causes of encephalitis include viruses such as herpes simplex virus as well as bacteria, fungi, or parasites.',
        },
        { type: 'p', text: 'It can be caused by a bacterial infection such as meningitis.' },
      ]),
    )
    expect(kinds).toEqual(['virus', 'bacterium', 'fungus', 'parasite'])
  })
})

describe('the list of doubts of validate.js', () => {
  const page = (id, text, words, role) => ({
    story: [
      { id, mbbs: { sentences: [{ text, parts: [{ at: text.indexOf(words), words, role }] }] } },
    ],
  })
  const doubts = (...args) => doubtsIn(new Map([['diseases/Q1.json', page(...args)]]))

  it('names stained parts after a word of place, and full cures', () => {
    const text = 'A lump behind the stomach.'
    expect(doubts('harm', text, 'stomach', 'target')).toHaveLength(1)
    expect(doubts('harm', text, 'stomach', 'place')).toEqual([])
    expect(doubts('treatment', 'The liver can be cured.', 'liver', 'target')).toEqual([
      'diseases/Q1.json: treatment.mbbs: shown as a cure',
    ])
  })
})
