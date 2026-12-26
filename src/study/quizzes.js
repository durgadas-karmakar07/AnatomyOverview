// The topics of the quiz. The questions are made by code from the parts and names in the data:
// only parts with a sourced text of their own are asked, since those are the ones to know.

/**
 * `frame` is the group that fills the view where a part has to be found; without it that is the
 * whole body. `turn` looks at it from another side, in degrees. `leaveOut` names kinds of parts
 * that are not asked.
 */
const topic = (id, title, layers, text, more) => ({ id, title, layers, text, ...more })

export const QUIZZES = [
  topic('bones', 'Bones', ['skeleton'], 'From the skull to the toes'),
  topic('muscles', 'Muscles', ['muscles'], 'Head, trunk, arms and legs'),
  topic(
    'organs',
    'Organs',
    ['respiratory', 'heart', 'digestive', 'urinary', 'reproductive', 'endocrine', 'lymphatic'],
    'Chest, belly and pelvis',
    // Vessels have a topic of their own, and lymph nodes are too small to point at.
    { frame: 'visceral-systems', leaveOut: ['artery', 'vein', 'lymph'] },
  ),
  topic('brain', 'Brain', ['brain'], 'Folds, lobes and what lies inside', {
    frame: 'brain',
    turn: 60,
  }),
  topic('vessels', 'Arteries and veins', ['arteries', 'veins', 'heart'], 'The large vessels'),
  topic('nerves', 'Nerves', ['nerves'], 'From the head to the foot'),
  topic('joints', 'Joints and ligaments', ['joints', 'tendons'], 'What holds the bones together'),
]

export const quizFor = (id) => QUIZZES.find((each) => each.id === id) ?? null
