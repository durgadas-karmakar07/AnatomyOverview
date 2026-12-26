// The sections of a sourced text: their names, and which of them a study mode shows.

const SECTION_LABELS = {
  overview: 'Overview',
  structure: 'Structure and location',
  bloodSupply: 'Blood supply',
  nerveSupply: 'Nerve supply',
  lymphaticDrainage: 'Lymphatic drainage',
  development: 'Development',
  variation: 'Variation',
  function: 'Function',
  clinical: 'Clinical relevance',
  signs: 'Signs and symptoms',
  cause: 'Causes',
  transmission: 'How it spreads',
  mechanism: 'What happens in the body',
  types: 'Types and stages',
  biology: 'Biology',
  role: 'Role in health and disease',
  diagnosis: 'Diagnosis',
  prevention: 'Prevention',
  treatment: 'Treatment',
  outlook: 'Outlook',
  epidemiology: 'How common it is',
}

/**
 * The sections of a content or disease file in a study mode. Many topics have no Simple English
 * article: the text of the other mode is given then, and `mode` says so.
 * @returns {{ mode: 'basic' | 'mbbs', sections: { key, label, blocks, source }[] }}
 */
export function sectionsIn({ sections }, mode) {
  const inMode = (which) =>
    Object.entries(sections)
      .filter(([, modes]) => modes[which])
      .map(([key, modes]) => ({ key, label: SECTION_LABELS[key] ?? key, ...modes[which] }))
  const chosen = inMode(mode)
  if (chosen.length) return { mode, sections: chosen }
  const other = mode === 'basic' ? 'mbbs' : 'basic'
  return { mode: other, sections: inMode(other) }
}

export const MODE_NAMES = { basic: 'Basic', mbbs: 'MBBS' }
