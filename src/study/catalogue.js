// The cards of the Study page: which body parts belong to each one and which layers show them.
// Only lists of parts: names, Latin names and texts come from the data. `turn` is the side the
// picture is taken from in degrees (0 front, 180 back), `side` keeps the parts of one side, and
// `only` names the body that has it. `steps` are the parts to go through; without them each entry
// of the list is one.
import { WRIST } from './journeys.js'

/** The bones of the left hand: the wrist, the palm and the fingers. */
const HAND = [...WRIST, '*-metacarpal-bone-left', '*-phalanx-of-*-finger-of-hand-left']

const card = (id, title, layers, parts, more = {}) => ({ id, title, layers, parts, ...more })

export const SECTIONS = [
  {
    id: 'systems',
    title: 'Body systems',
    text: 'Each system on its own, inside a body of glass.',
    cards: [
      card('skeleton', 'Skeleton', ['skeleton'], ['skeletal-system'], {
        whole: true,
        steps: [
          ['cranium', 'mandible'],
          ['vertebral-column'],
          ['thoracic-skeleton'],
          ['bones-of-upper-limb'],
          ['bones-of-lower-limb'],
        ],
      }),
      card('muscles', 'Muscles', ['muscles'], ['muscular-system'], {
        whole: true,
        steps: [
          ['cranial-part-of-muscular-system'],
          ['cervical-part-of-muscular-system'],
          ['thoracic-part-of-muscular-system'],
          ['abdominal-part-of-muscular-system'],
          { parts: ['dorsal-part-of-muscular-system'], turn: 180 },
          ['muscular-system-of-upper-limb'],
          ['muscular-system-of-lower-limb'],
        ],
      }),
      card('nerves', 'Brain and nerves', ['nerves', 'brain'], ['nervous-system-sense-organs'], {
        whole: true,
        steps: [['cerebrum'], ['cerebellum'], ['brainstem'], ['spinal-cord'], ['cranial-nerves']],
      }),
      card(
        'vessels',
        'Heart and vessels',
        ['arteries', 'veins', 'heart'],
        ['arterial-system', 'venous-system'],
        { whole: true, steps: [['heart'], ['arterial-system'], ['venous-system']] },
      ),
      card('breathing', 'Respiratory system', ['respiratory'], ['respiratory-system'], {
        steps: [['nose'], ['larynx'], ['trachea'], ['bronchi'], ['lungs']],
      }),
      card('digestion', 'Digestive system', ['digestive'], ['digestive-system'], {
        steps: [
          ['mouth'],
          ['oesophagus'],
          ['stomach'],
          ['small-intestine'],
          ['large-intestine'],
          ['liver'],
          ['gallbladder'],
          ['pancreas'],
        ],
      }),
      card('urine-system', 'Urinary system', ['urinary'], ['urinary-system'], {
        steps: [
          ['kidney-left', 'kidney-right'],
          ['ureter-left', 'ureter-right'],
          ['urinary-bladder'],
          ['urethra'],
        ],
      }),
      card('lymph', 'Lymphatic system', ['lymphatic'], ['lymphoid-organs'], {
        whole: true,
        steps: [['thymus'], ['spleen']],
      }),
      card('glands', 'Endocrine glands', ['endocrine'], ['endocrine-glands'], {
        whole: true,
        steps: [
          ['hypophysis'],
          ['thyroid-gland'],
          ['parathyroid-glands'],
          ['suprarenal-gland-left', 'suprarenal-gland-right'],
        ],
      }),
      card(
        'reproduction',
        'Reproductive system',
        ['reproductive'],
        ['male-genital-system', 'female-internal-genitalia'],
        {
          steps: [
            ['ovary-left', 'ovary-right'],
            ['uterine-tube-left', 'uterine-tube-right'],
            ['uterus'],
            ['testis-left', 'testis-right'],
            ['epididymis-left', 'epididymis-right'],
            ['prostate'],
          ],
        },
      ),
    ],
  },
  {
    id: 'organs',
    title: 'Organs',
    text: 'One organ at a time, in its place.',
    cards: [
      card('eyes', 'Eyes', ['sense'], ['eyeball']),
      card('brain', 'Brain', ['brain'], ['cerebrum', 'cerebellum', 'brainstem'], { turn: 40 }),
      card('thyroid', 'Thyroid gland', ['endocrine'], ['thyroid-gland']),
      card('thymus', 'Thymus', ['lymphatic'], ['thymus']),
      card('heart', 'Heart', ['heart'], ['heart', 'arteries-of-heart', 'cardiac-veins']),
      card('lungs', 'Lungs', ['respiratory'], ['lungs', 'trachea']),
      card('liver', 'Liver and gallbladder', ['digestive'], ['liver', 'gallbladder']),
      card('stomach', 'Stomach', ['digestive'], ['stomach']),
      card('pancreas', 'Pancreas', ['digestive'], ['pancreas']),
      card('spleen', 'Spleen', ['lymphatic'], ['spleen'], { turn: 60 }),
      card(
        'kidneys',
        'Kidneys and bladder',
        ['urinary'],
        ['kidney-left', 'kidney-right', 'ureter-left', 'ureter-right', 'urinary-bladder'],
      ),
      card('small-bowel', 'Small intestine', ['digestive'], ['small-intestine']),
      card('large-bowel', 'Large intestine', ['digestive'], ['large-intestine']),
      card('appendix', 'Appendix', ['digestive'], ['vermiform-appendix', 'caecum']),
      card(
        'uterus',
        'Uterus and ovaries',
        ['reproductive'],
        ['uterus', 'ovary-left', 'ovary-right', 'uterine-tube-left', 'uterine-tube-right'],
        { only: 'woman' },
      ),
      card('prostate', 'Prostate', ['reproductive'], ['prostate'], { only: 'man' }),
    ],
  },
  {
    id: 'bones',
    title: 'Bones',
    text: 'From the skull to the toes.',
    cards: [
      card('skull', 'Skull', ['skeleton'], ['cranium', 'mandible'], { turn: 30 }),
      card('spine', 'Spine', ['skeleton'], ['vertebral-column'], { turn: 140 }),
      card('ribs', 'Ribs and breastbone', ['skeleton'], ['thoracic-skeleton']),
      card('collarbone', 'Clavicle', ['skeleton'], ['clavicle-left', 'clavicle-right']),
      card('shoulder-blade', 'Scapula', ['skeleton'], ['scapula-left', 'scapula-right'], {
        turn: 180,
      }),
      card('upper-arm', 'Humerus', ['skeleton'], ['humerus-left']),
      card('forearm', 'Radius and ulna', ['skeleton'], ['radius-left', 'ulna-left']),
      card('hand', 'Bones of the hand', ['skeleton'], HAND, {
        steps: [
          { name: 'Carpal bones', parts: WRIST },
          { name: 'Metacarpal bones', parts: [HAND.at(-2)] },
          { name: 'Phalanges of hand', parts: [HAND.at(-1)] },
        ],
      }),
      card(
        'pelvis',
        'Pelvis',
        ['skeleton'],
        ['hip-bone-left', 'hip-bone-right', 'sacrum', 'coccyx'],
      ),
      card('thigh', 'Femur and patella', ['skeleton'], ['femur-left', 'patella-left']),
      card('shin', 'Tibia and fibula', ['skeleton'], ['tibia-left', 'fibula-left']),
      card('foot', 'Bones of the foot', ['skeleton'], ['bones-of-foot'], {
        turn: 50,
        side: 'left',
      }),
    ],
  },
  {
    id: 'muscles',
    title: 'Muscles',
    text: 'By region, one muscle or group at a time.',
    cards: [
      card('face', 'Muscles of the face', ['muscles'], ['facial-muscles'], { turn: 25 }),
      card('chewing', 'Muscles of chewing', ['muscles'], ['masticatory-muscles'], { turn: 60 }),
      card('neck', 'Sternocleidomastoid', ['muscles'], ['sternocleidomastoid-muscle-*'], {
        turn: 30,
      }),
      card('trapezius', 'Trapezius', ['muscles'], ['trapezius-muscle'], { turn: 180 }),
      card('deltoid', 'Deltoid', ['muscles'], ['deltoid-muscle'], { turn: 40 }),
      card('chest', 'Pectoralis major', ['muscles'], ['pectoralis-major-muscle']),
      card('biceps', 'Biceps brachii', ['muscles'], ['biceps-brachii-muscle']),
      card('triceps', 'Triceps brachii', ['muscles'], ['triceps-brachii-muscle'], { turn: 180 }),
      card('back', 'Latissimus dorsi', ['muscles'], ['latissimus-dorsi-muscle-*'], { turn: 180 }),
      card('belly', 'Rectus abdominis', ['muscles'], ['rectus-abdominis-muscle-*']),
      card('flank', 'External oblique', ['muscles'], ['external-abdominal-oblique-muscle-*'], {
        turn: 35,
      }),
      card('diaphragm', 'Diaphragm', ['muscles'], ['diaphragm']),
      card('buttock', 'Gluteus maximus', ['muscles'], ['gluteus-maximus-muscle-*'], { turn: 180 }),
      card(
        'front-thigh',
        'Quadriceps femoris',
        ['muscles'],
        [
          'rectus-femoris-muscle-*',
          'vastus-lateralis-muscle-*',
          'vastus-medialis-muscle-*',
          'vastus-intermedius-muscle-*',
        ],
        { turn: 20 },
      ),
      card(
        'back-thigh',
        'Hamstrings',
        ['muscles'],
        [
          'long-head-of-biceps-femoris-*',
          'short-head-of-biceps-femoris-*',
          'semitendinosus-muscle-*',
          'semimembranosus-muscle-*',
        ],
        { turn: 180 },
      ),
      card(
        'calf',
        'Triceps surae',
        ['muscles'],
        ['medial-head-of-gastrocnemius-*', 'lateral-head-of-gastrocnemius-*', 'soleus-muscle-*'],
        { turn: 180 },
      ),
      card('front-shin', 'Tibialis anterior', ['muscles'], ['tibialis-anterior-muscle-*'], {
        turn: 20,
      }),
    ],
  },
]
