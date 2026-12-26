// The ways of blood, air and nerve signals in an animation, and where each dot on them is at
// one moment. The same moment always gives the same picture, so it can be paused and scrubbed.
import { numbersFrom } from '../viewer/diseaseRoutes.js'
import { evenly, joinWays, lengthOf, placeAt, smoothWay } from '../viewer/diseaseWays.js'
import { valveMiddles } from './heart.js'
import { boundsOf, clamp01, middleOf, only, plus, soft } from './space.js'

/** Tones of the dots: poor in oxygen, rich in oxygen, air, a nerve signal. */
export const TONES = { blue: 0, red: 1, air: 2, signal: 3 }

const STEP = 0.008
const wayThrough = (lists) => evenly(smoothWay(joinWays(lists)), STEP)

/** A place in a ball of size 1 for every dot, so that they do not run in one line. */
function lanes(count, seed) {
  const random = numbersFrom(seed)
  return Array.from({ length: count }, () => {
    const place = [random() * 2 - 1, random() * 2 - 1, random() * 2 - 1]
    const far = Math.max(1, Math.hypot(...place))
    return { place: place.map((value) => value / far), late: random() }
  })
}

/** The rounds of the blood: lungs, heart, a place in the body, heart, and to the lungs again. */
function bloodFlows(roads, { few }) {
  const { ends } = roads.marks
  const at = (id) => roads.middle(id, ends[5])
  const lungs = ['left-lung', 'right-lung'].map(at)
  const [rightIn, rightOut] = ['right-atrium', 'right-ventricle'].map(at)
  const [leftIn, leftOut] = ['left-atrium', 'left-ventricle'].map(at)
  const goals = [...ends, at('kidney-left'), plus(ends[0], [0, -0.06, 0.03])]
  return goals.map((goal, i) => {
    const lung = lungs[i % 2]
    const out = roads.through('arteries', at('ascending-aorta'), goal)
    const back = roads.through('veins', rightIn, out.at(-1)).reverse()
    const toLung = roads.through('lungArteries', at('pulmonary-trunk'), lung)
    const fromLung = roads.through('lungVeins', leftIn, lung).reverse()
    const red = joinWays([fromLung, [leftIn, leftOut], out])
    const blue = joinWays([back, [rightIn, rightOut], toLung])
    const turn = lengthOf(red) / (lengthOf(red) + lengthOf(blue))
    const count = few ? 16 : 30
    return {
      way: wayThrough([red, blue]),
      dots: lanes(count, 11 + i),
      size: 0.0066,
      bright: true,
      at(dot, k, { turns }) {
        const share = ((k + dot.late * 0.5) / count + turns) % 1
        return { share, off: 0.003, size: 1, tone: share < turn ? TONES.red : TONES.blue }
      },
    }
  })
}

/** Where a beat stands, counted from the moment the chambers draw together. */
const CHAMBERS_START = 0.13
/** The three legs of the blood through one half of the heart, by the time within a beat. */
const LEGS = [
  (time) => soft(0.02, 0.86, time),
  (time) => 0.8 * soft(0.46, 0.84, time) + 0.2 * soft(0.87, 0.99, time),
  (time) => soft(0.03, 0.34, time),
]
const mix = (a, b, share) => a + (b - a) * share

/** The blood inside the heart: from a vein to an atrium, to a chamber and into an artery. */
function heartFlows(roads, { few, geo, ids }) {
  const { ends } = roads.marks
  const at = (id) => roads.middle(id, ends[5])
  const valves = valveMiddles(geo, ids)
  const between = (a, b) => plus(a, plus(b, a, -1), 0.5)
  const half = ({ start, atrium, chamber, exit, end, tone, seed }) => {
    const [first, second, out] = [at(atrium), at(chamber), at(exit)]
    const way = wayThrough([
      [
        plus(first, start),
        first,
        valves.get(chamber) ?? between(first, second),
        plus(second, [0.004, -0.012, 0.006]),
        valves.get(exit) ?? between(second, out),
        out,
        at(end),
      ],
    ])
    const shareOf = (place) => {
      let best = 0
      let far = Infinity
      way.forEach((each, i) => {
        const off = Math.hypot(...plus(each, place, -1))
        if (off < far) {
          far = off
          best = i
        }
      })
      return best / (way.length - 1)
    }
    const stops = [0, shareOf(first), shareOf(plus(second, [0.004, -0.012, 0.006])), 1]
    const room = [0.005, 0.01, 0.011, 0.006]
    const count = few ? 24 : 45
    return {
      way,
      dots: lanes(count, seed),
      size: 0.0019,
      at(dot, k, { turns }) {
        const time = turns - CHAMBERS_START + 3
        const beat = Math.floor(time)
        const leg = (beat + k) % 3
        const gone = LEGS[leg](clamp01(time - beat + (dot.late - 0.5) * 0.1))
        const narrow = 1 - 0.55 * Math.sin(Math.PI * gone)
        const hidden = leg === 0 ? soft(0, 0.2, gone) : leg === 2 ? 1 - soft(0.8, 1, gone) : 1
        return {
          share: mix(stops[leg], stops[leg + 1], gone),
          off: mix(room[leg], room[leg + 1], gone) * narrow,
          size: hidden,
          tone,
        }
      },
    }
  }
  return [
    half({
      start: [-0.006, 0.05, -0.004],
      atrium: 'right-atrium',
      chamber: 'right-ventricle',
      exit: 'pulmonary-trunk',
      end: 'left-pulmonary-artery',
      tone: TONES.blue,
      seed: 5,
    }),
    half({
      start: [0.035, 0.012, -0.012],
      atrium: 'left-atrium',
      chamber: 'left-ventricle',
      exit: 'ascending-aorta',
      end: 'aortic-arch',
      tone: TONES.red,
      seed: 6,
    }),
  ]
}

const LOBES = [
  'superior-lobe-of-left-lung',
  'inferior-lobe-of-left-lung',
  'superior-lobe-of-right-lung',
  'middle-lobe-of-right-lung',
  'inferior-lobe-of-right-lung',
]

/** Air from the nose to every lobe while breathing in, and back while breathing out. */
function breathFlows(roads, { few }) {
  const count = few ? 8 : 14
  return LOBES.map((id, i) => {
    const goal = roads.middle(id, null)
    if (!goal) return null
    const [, ...inside] = roads.inward('air', goal)
    return {
      way: wayThrough([[plus(roads.marks.nose, [0, -0.012, 0.07])], inside]),
      dots: lanes(count, 21 + i),
      size: 0.003,
      at(dot, k, { share }) {
        const late = (k / count) * 0.45 + dot.late * 0.05
        const into = clamp01((share - 0.02) / 0.4) * 1.5 - late
        const back = clamp01((share - 0.46) / 0.46) * 1.5 - (0.5 - late)
        const along = share < 0.44 ? clamp01(into) : 1 - clamp01(back)
        const seen = soft(0, 0.05, along) * (share < 0.44 ? 1 : soft(0, 0.06, along))
        return { share: along, off: 0.0035, size: seen, tone: TONES.air }
      },
    }
  }).filter(Boolean)
}

/** When the signal of the reflex runs to the spinal cord and back, in shares of the picture. */
export const SIGNAL = { in: [0.12, 0.36], out: [0.46, 0.7] }

/** A nerve signal from the thigh muscle to the spinal cord and back. */
function reflexFlows(roads, { geo }) {
  const cord = geo.partsIn('spinal-cord').map((id) => geo.points(id))
  const low = Math.min(...cord.map((points) => boundsOf(points).min[1]))
  const ends = cord.flatMap((points) => [...only(points, ([, y]) => y < low + 0.03)])
  const from = middleOf(Float32Array.from(ends))
  const to = roads.middle('rectus-femoris-muscle-left', roads.marks.pelvis)
  const way = wayThrough([roads.through('nerves', from, to)])
  const count = 14
  const at = (dot, k, { share }) => {
    const back = share > (SIGNAL.in[1] + SIGNAL.out[0]) / 2
    const [begin, finish] = back ? SIGNAL.out : SIGNAL.in
    const gone = (share - begin) / (finish - begin) - (k / count) * 0.12
    const seen = gone > 0 && gone < 1 ? 1 - (k / count) * 0.6 : 0
    const along = clamp01(gone)
    return { share: back ? along : 1 - along, off: 0.001, size: seen, tone: TONES.signal }
  }
  return [{ way, dots: lanes(count, 31), size: 0.0085, bright: true, at }]
}

const KINDS = { blood: bloodFlows, heart: heartFlows, breath: breathFlows, reflex: reflexFlows }

/** The flows of an animation in a loaded body. */
export const flowsOf = (kind, roads, options) => KINDS[kind]?.(roads, options) ?? []

/** One dot at a moment { share, turns }: { place, size, tone }, size 0 while it is not there. */
export function dotAt(flow, k, time) {
  const dot = flow.dots[k]
  const { share, off, size, tone } = flow.at(dot, k, time)
  if (size < 0.01) return { place: flow.way[0], size: 0, tone }
  return { place: plus(placeAt(flow.way, share), dot.place, off), size: size * flow.size, tone }
}
