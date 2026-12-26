// Turns the plan of a step (diseaseStory.js) into places in the body on screen: the ways that
// germs and cells take, the spots where stain spreads and lumps grow, and the space the camera
// has to show. Works on plain numbers in metres; `geo` gives the points of the loaded parts.
import { distance, evenly, joinWays, makeNet, smoothWay, softArc, waysFrom } from './diseaseWays.js'
import { SKIN } from './diseaseStory.js'

/**
 * Places the models have no part for, measured on each body: where air and food enter, one
 * example place on the skin of the left forearm, the pelvis, and the ends of the body.
 */
export const LANDMARKS = {
  man: {
    face: [0, 1.545, 0.3],
    nose: [0, 1.56, 0.108],
    nasal: [0, 1.566, 0.05],
    mouth: [0, 1.52, 0.098],
    throat: [0, 1.505, 0.012],
    arm: [0.236, 0.985, 0.028],
    pelvis: [0, 0.83, 0.095],
    ends: [
      [0, 1.63, 0],
      [0.265, 0.79, 0.03],
      [-0.265, 0.79, 0.03],
      [0.07, 0.08, 0],
      [-0.07, 0.08, 0],
      [0, 1.04, 0.05],
    ],
  },
  woman: {
    face: [0, 1.5, 0.31],
    nose: [0.003, 1.522, 0.118],
    nasal: [0.003, 1.53, 0.06],
    mouth: [0.004, 1.493, 0.105],
    throat: [0, 1.462, 0.03],
    arm: [0.31, 0.995, 0.03],
    pelvis: [0, 0.8, 0.09],
    ends: [
      [0.003, 1.59, 0.02],
      [0.405, 0.81, 0.04],
      [-0.4, 0.81, 0.04],
      [0.115, 0.07, 0.01],
      [-0.12, 0.07, 0.01],
      [0, 1, 0.04],
    ],
  },
}

/** Large vessels and nerves: things travel along them as far as they lead the right way. */
const MAIN =
  /^(?!.*(?:branch|perforating|circumflex|bifurcation)).*(?:aort|carotid|subclavian|brachiocephalic|axillary|(?:brachial|iliac|femoral|popliteal)-(?:artery|vein)|vena-cava|jugular|basilar-artery|vertebral-artery|spinal-cord|sciatic-nerve|median-nerve|ulnar-nerve)/

/** The structures whose parts make up each net, and those left out of it. */
const NETS = {
  arteries: { in: ['arterial-system'], out: ['heart', 'pulmonary-arteries', 'arteries-of-heart'] },
  veins: { in: ['systemic-veins', 'pulmonary-veins'], out: [] },
  lungArteries: { in: ['pulmonary-trunk', 'pulmonary-arteries'], out: [] },
  lungVeins: { in: ['pulmonary-veins'], out: [] },
  nerves: { in: ['peripheral-nervous-system', 'spinal-cord', 'brainstem'], out: [] },
  air: { in: ['tracheobronchial-tree', 'larynx'], out: [] },
  gut: { in: ['pharynx', 'digestive-canal'], out: [] },
}

/** Beyond this gap between the end of a tube and the goal, the rest is a soft arc. */
const NEAR = 0.05
const AT_HEART = 0.08
/** Neighbours: blood does not take the way over the heart to them. */
const NEXT_TO = 0.1
/** The share of a system's size within which its examples lie. */
const TRUNK = 0.45
const ARMS = 0.2

const add = (a, b) => a.map((value, i) => value + b[i])
const mean = (places) =>
  places.reduce(add, [0, 0, 0]).map((value) => value / Math.max(1, places.length))

/** Repeatable numbers from 0 to 1, so that a page looks the same every time. */
export function numbersFrom(seed) {
  let state = seed | 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The box of points: { min, max, centre, size }, size being half its diagonal. */
export function boxOf(points) {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i + 2 < points.length; i += 3) {
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis], points[i + axis])
      max[axis] = Math.max(max[axis], points[i + axis])
    }
  }
  return { min, max, centre: mean([min, max]), size: distance(min, max) / 2 }
}

/** The point of a part's surface that lies in front of its middle, where it is seen best. */
export function frontOf(points, { min, max, centre } = boxOf(points)) {
  let best = null
  for (let i = 0; i + 2 < points.length; i += 3) {
    const point = [points[i], points[i + 1], points[i + 2]]
    const aside = [0, 1].map(
      (axis) => Math.abs(point[axis] - centre[axis]) / (max[axis] - min[axis] || 1),
    )
    const score = point[2] - Math.max(0, aside[0] - 0.15) - Math.max(0, aside[1] - 0.15)
    if (!best || score > best.score) best = { point, score }
  }
  return best?.point ?? centre
}

function nearestPoint(points, goal) {
  let best = null
  for (let i = 0; i + 2 < points.length; i += 3) {
    const point = [points[i], points[i + 1], points[i + 2]]
    const far = distance(point, goal)
    if (!best || far < best.far) best = { point, far }
  }
  return best
}

/** The ways of one body, worked out when first asked for. */
export class Roads {
  nets = new Map()
  trips = new Map()

  /** @param {{ body: string, partsIn: Function, points: Function }} geo */
  constructor(geo) {
    this.geo = geo
    this.marks = LANDMARKS[geo.body] ?? LANDMARKS.man
  }

  net(kind) {
    if (!this.nets.has(kind)) {
      const { in: inside, out } = NETS[kind]
      const without = new Set(out.flatMap((id) => this.geo.partsIn(id)))
      const ids = [...new Set(inside.flatMap((id) => this.geo.partsIn(id)))]
      const tubes = ids
        .filter((id) => !without.has(id))
        .map((id) => ({ id, points: this.geo.points(id), main: MAIN.test(id) }))
        .filter(({ points }) => points.length)
      this.nets.set(kind, makeNet(tubes))
    }
    return this.nets.get(kind)
  }

  /** The ways from one place through a net, kept for the next goal. */
  trip(kind, from) {
    const key = `${kind}:${from.map((value) => value.toFixed(3))}`
    if (!this.trips.has(key)) this.trips.set(key, waysFrom(this.net(kind), from))
    return this.trips.get(key)
  }

  middle(id, fallback) {
    const points = this.geo.partsIn(id).flatMap((part) => [...this.geo.points(part)])
    return points.length ? boxOf(points).centre : fallback
  }

  /** From one place to another through a net, with soft arcs where the net does not lead. */
  through(kind, from, to) {
    const found = this.trip(kind, from)?.(to)
    if (!found || found.way.length < 2) return softArc(from, to)
    const { way } = found
    const start = distance(from, way[0]) > NEAR ? softArc(from, way[0]) : [from]
    const end = found.off > NEAR ? softArc(way.at(-1), to) : [to]
    return joinWays([start, way, end])
  }

  /** With the blood: along the veins to the heart, and along the arteries to the goal. */
  blood(from, to) {
    const { ends } = this.marks
    const intoHeart = this.middle('right-atrium', [ends[0][0], 1.29, 0.02])
    const outOfHeart = this.middle('left-ventricle', intoHeart)
    const aorta = this.middle('ascending-aorta', outOfHeart)
    const inward =
      distance(from, outOfHeart) < AT_HEART
        ? [from]
        : this.through('veins', intoHeart, from).reverse()
    if (distance(to, outOfHeart) < AT_HEART) return joinWays([inward, [outOfHeart, to]])
    return joinWays([inward, [outOfHeart], this.through('arteries', aorta, to)])
  }

  /** From nose or mouth down the windpipe or the gullet. */
  inward(kind, to) {
    const { face, nose, nasal, mouth, throat } = this.marks
    const first = kind === 'air' ? [face, nose, nasal, throat] : [face, mouth, throat]
    const net = this.net(kind === 'air' ? 'air' : 'gut')
    if (!net.places.length) return joinWays([first, softArc(throat, to)])
    return joinWays([first, this.through(kind === 'air' ? 'air' : 'gut', throat, to)])
  }

  /** The way between two places by the kinds of way the sentences name. */
  between(ways, from, to) {
    if (ways.includes('nerves')) return this.through('nerves', from, to)
    if (ways.includes('blood') && distance(from, to) > NEXT_TO) return this.blood(from, to)
    if (ways.includes('gut') || ways.includes('air')) {
      return this.through(ways.includes('air') ? 'air' : 'gut', from, to)
    }
    return softArc(from, to)
  }
}

/**
 * The spots of a group: the middle of its largest part, then parts far away from the spots
 * before, so that both lungs or several bones get one.
 */
export function spotsOf(group, geo, { most = group.system ? 4 : 2, goal = null } = {}) {
  const parts = group.parts
    .map((id) => {
      const points = geo.points(id)
      return points.length ? { id, points, box: boxOf(points) } : null
    })
    .filter(Boolean)
  if (!parts.length) return []
  if (goal) {
    const near = parts
      .map(({ points }) => nearestPoint(points, goal))
      .reduce((best, each) => (each.far < best.far ? each : best))
    return [{ at: near.point, size: 0.04, parts: parts.map(({ id }) => id) }]
  }
  const all = boxOf(parts.flatMap(({ box }) => [...box.min, ...box.max]))
  // Examples of a whole system lie in the trunk: a finger bone would be a poor one.
  const central = parts.filter(
    ({ box }) =>
      !group.system ||
      (distance(box.centre, all.centre) < TRUNK * all.size && Math.abs(box.centre[0]) < ARMS),
  )
  const pool = central.length ? central : parts
  const chosen = [pool.reduce((best, each) => (each.box.size > best.box.size ? each : best))]
  while (chosen.length < Math.min(most, pool.length)) {
    const next = pool
      .map((part) => ({
        part,
        far: Math.min(...chosen.map(({ box }) => distance(box.centre, part.box.centre))),
      }))
      .map(({ part, far }) => ({ part, far, score: far * Math.sqrt(part.box.size) }))
      .reduce((best, each) => (each.score > best.score ? each : best))
    if (next.far < all.size * (group.system ? 0.12 : 0.45)) break
    chosen.push(next.part)
  }
  return chosen.map(({ id, points, box }) => ({
    at: frontOf(points, box),
    parts: [id],
    size: group.system ? box.size : all.size / Math.max(1, chosen.length ** 0.5),
  }))
}

/**
 * Places on the surface of the parts of a spot, around the spot, where things come to rest:
 * a cloud around one point of the brain would hang in the open beside the head.
 */
export function restsOf({ at, size, parts = [] }, geo, count = 24) {
  const reach = Math.min(0.05, Math.max(0.018, size * 0.6))
  const near = []
  for (const points of parts.map((id) => geo.points(id))) {
    for (let i = 0; i + 2 < points.length; i += 3) {
      const point = [points[i], points[i + 1], points[i + 2]]
      if (distance(point, at) < reach) near.push(point)
    }
  }
  const step = Math.max(1, near.length / count)
  return Array.from({ length: Math.min(count, near.length) }, (_, i) => near[Math.floor(i * step)])
}

const isSkin = (group) => group.ids.includes(SKIN)

/** How far stain spreads around each spot of a group, and how patchy it is, by step. */
function stainRule(step, group, plan) {
  if (isSkin(group) && (step === 'entry' || (plan.lumps && step !== 'harm'))) {
    return { reach: () => 0.045, patches: 0 }
  }
  if (group.near) return { reach: () => 0.14, patches: 0.4 }
  if (step === 'entry') {
    return { reach: ({ size }) => (group.system ? 0.09 : size * 0.8), patches: 0 }
  }
  if (step === 'start' && plan.lumps) {
    return { reach: ({ size }) => Math.min(0.05, size * 0.5), patches: 0 }
  }
  // Where things set out from: a small spot, unless the page says what happens there.
  if (group.role === 'start' && (step === 'spread' || step === 'travel') && !group.system) {
    return { reach: ({ size }) => Math.min(0.045, size * 0.5), patches: 0 }
  }
  if (group.system) return { reach: null, patches: 1 }
  if (plan.lumps && step !== 'harm') return { reach: ({ size }) => size * 0.6, patches: 0.2 }
  return { reach: ({ size }) => size * 1.9, patches: 0.75 }
}

/** When a stain grows within its step, in shares of the step. */
const GROWS = {
  entry: [0.5, 1],
  start: [0.05, 0.9],
  spread: [0.5, 1],
  travel: [0.55, 1],
  harm: [0.04, 0.9],
  treatment: [0.1, 0.95],
}

/** A place in the open, in front of a place on the body. */
const infrontOf = ([x, y, z], far = 0.16) => [x * 1.05, y + far * 0.25, z + far]

/**
 * Everything the moving picture of a step needs.
 * @param {object} plan from planOf
 * @param {Roads} roads the ways of the body on screen
 * @param {{ most?: number }} options the most things that may move at once
 */
export function pictureOf(plan, roads, { most = 80 } = {}) {
  const { geo, marks } = roads
  const flows = []
  const lumps = []
  const swarms = []
  const stains = []
  const frame = []
  const { step } = plan
  const see = (place, size = 0.02) => {
    frame.push(...place.map((value) => value - size), ...place.map((value) => value + size))
  }
  const exampleSpot = { at: marks.arm, size: 0.045 }
  const spotsFor = (group, options) =>
    isSkin(group) && (plan.lumps || step === 'entry') ? [exampleSpot] : spotsOf(group, geo, options)
  /** The spots of a group that things go to, each with the ways its sentence names. */
  const goalsIn = (group, options) =>
    spotsFor(group, options).map((spot) => ({ ...spot, ways: group.ways ?? plan.ways }))
  const flow = (way, end, passes = false) => {
    const smooth = smoothWay(evenly(way, 0.008), { rounds: 4 })
    if (smooth.length < 2) return
    flows.push({ way: smooth, end, passes, rests: passes ? [] : restsOf(end, geo) })
    smooth.forEach((place) => see(place))
  }

  /** The place of a door: a landmark, or the body part that the sentence names. */
  const placeOf = ({ key, tube, mark }) => {
    if (tube) return marks.mouth
    if (marks[mark]) return marks[mark]
    const parts = geo.partsIn(key)
    return spotsOf({ ids: [key], parts, system: false }, geo, { most: 1 })[0]?.at ?? marks.nose
  }

  const targets = plan.groups.filter(({ role, road }) => role === 'target' && !road)
  if (step === 'entry') {
    for (const door of plan.doors) {
      const isTube = Boolean(door.tube)
      const inside = placeOf(door)
      const outside = isTube ? marks.face : infrontOf(inside)
      const goals = targets
        .filter((group) => !isSkin(group))
        .flatMap((group) => goalsIn(group, group.system ? { goal: inside } : {}))
      if (isTube && !goals.length) {
        const depth = door.tube === 'air' ? 'trachea' : 'stomach'
        goals.push({ at: roads.middle(depth, add(marks.throat, [0, -0.1, 0])), size: 0.03 })
      }
      if (isTube) goals.forEach((goal) => flow(roads.inward(door.tube, goal.at), goal))
      else if (goals.length) {
        goals.forEach((goal) =>
          flow(joinWays([[outside, inside], roads.between(goal.ways, inside, goal.at)]), goal),
        )
      } else flow([outside, inside], { at: inside, size: 0.025 })
      // Enough of the body around the door to see where it is.
      if (!isTube) see(inside, 0.17)
    }
  } else if (step === 'spread' || step === 'travel') {
    const origins = plan.origin.flatMap((group) => spotsFor(group))
    if (!origins.length) {
      const [door] = plan.doors
      if (door) origins.push({ at: door.tube ? marks.throat : placeOf(door), size: 0.03 })
    }
    const goals = targets.flatMap((group) => goalsIn(group))
    if (origins.length) {
      const fromNearest = (goal) =>
        origins.reduce((best, each) =>
          distance(each.at, goal.at) < distance(best.at, goal.at) ? each : best,
        )
      for (const goal of goals) {
        const from = fromNearest(goal)
        const ways = plan.tube ? [...goal.ways, plan.tube] : goal.ways
        if (distance(from.at, goal.at) > 0.04) flow(roads.between(ways, from.at, goal.at), goal)
      }
      // "Found in the bloodstream" without an organ means the vessels themselves.
      const onlyInBlood = !goals.length && plan.ways.includes('blood')
      if (plan.ways.includes('everywhere') || onlyInBlood) {
        // "Other parts of the body" names no place to settle in: they only pass by, in vessels.
        const vessels = [...plan.ways, 'blood']
        for (const end of marks.ends) {
          flow(roads.between(vessels, origins[0].at, end), { at: end, size: 0.03 }, true)
        }
      }
      origins.forEach(({ at, size }) => see(at, Math.min(size, 0.08)))
    }
  }

  // Where each part of the story leaves its mark, and how it grows or fades.
  for (const group of plan.groups) {
    const { role } = group
    const box = boxOf(group.parts.flatMap((id) => [...geo.points(id)]))
    if (!Number.isFinite(box.size)) continue
    if (group.ids.length === 1 && isSkin(group) && (step === 'entry' || plan.lumps)) {
      see(exampleSpot.at, 0.06)
    } else frame.push(...box.min, ...box.max)
    if (role === 'way' || role === 'named' || plan.calm || step === 'home') continue
    const shownStep = role === 'healing' ? group.was : step
    // The place that germs came through is named, but the sentence says no more about it.
    if (shownStep === 'entry' && role === 'start' && !isSkin(group)) continue
    const rule = stainRule(shownStep, group, plan)
    const spots =
      rule.reach === null
        ? spotsFor(group, { most: 1 }).map((spot) => ({ ...spot, radius: box.size * 2.1 }))
        : spotsFor(group, {
            most: group.system ? 1 : 2,
            ...(shownStep === 'entry' && group.system && { goal: flows[0]?.way.at(-1) }),
            ...(group.near && plan.origin[0] && { goal: spotsFor(plan.origin[0])[0]?.at }),
          }).map((spot) => ({ ...spot, radius: rule.reach(spot) }))
    const [begin, finish] = GROWS[step] ?? [0, 1]
    const stays = role === 'start' && step !== 'start'
    stains.push({
      key: group.key,
      places: spots.slice(0, 4),
      patches: isSkin(group) ? 0 : rule.patches,
      clouds: isSkin(group) && rule.reach === null ? 1 : 0,
      from: stays || role === 'healing' ? 1 : 0,
      to: role === 'healing' ? plan.relief : 1,
      begin,
      finish,
    })
  }

  if (plan.lumps) {
    const sizeOf = ({ size }) => Math.min(0.02, Math.max(0.007, size * 0.2))
    const grown = step === 'start' ? [0, 1] : [1, step === 'treatment' ? plan.relief : 1]
    const [begin, finish] = GROWS[step] ?? [0, 1]
    for (const group of plan.first) {
      for (const spot of spotsFor(group, { most: 1 })) {
        lumps.push({
          at: spot.at,
          radius: sizeOf(spot),
          from: grown[0],
          to: grown[1],
          begin,
          finish,
        })
        see(spot.at, 0.05)
      }
    }
    if (step === 'spread') {
      for (const spot of targets.flatMap((group) => spotsFor(group))) {
        lumps.push({
          at: spot.at,
          radius: sizeOf(spot) * 0.55,
          from: 0,
          to: 1,
          begin: 0.62,
          finish,
        })
      }
    }
  }

  if (step === 'home' || step === 'help') {
    const random = numbersFrom(plan.at * 7919 + 17)
    const own = step === 'help' ? plan.settled : plan.groups
    const count = Math.max(6, Math.floor(most / Math.max(1, own.length)))
    for (const group of own) swarms.push(...scatter(group, geo, count, random))
  }

  // Germs that settled in an earlier step are still there, until treatment clears them.
  if (step === 'harm' || step === 'treatment') {
    const random = numbersFrom(plan.at * 7919 + 17)
    const count = Math.floor((most * 0.5) / Math.max(1, plan.settled.length))
    for (const group of plan.settled) swarms.push(...scatter(group, geo, count, random))
  }

  return {
    flows: flows.map((each) => ({
      ...each,
      count: Math.max(4, Math.min(18, Math.floor(most / Math.max(1, flows.length)))),
    })),
    lumps,
    swarms,
    stains,
    box: frame.length ? boxOf(frame) : boxOf([...marks.ends.flat(), 0, 1.7, 0]),
  }
}

/** Places all over the surface of a group, evenly by its points. */
export function scatter(group, geo, count, random) {
  const lists = group.parts.map((id) => geo.points(id)).filter((points) => points.length)
  const total = lists.reduce((sum, points) => sum + points.length / 3, 0)
  if (!total) return []
  return Array.from({ length: count }, (_, i) => {
    let at = Math.floor(((i + random()) / count) * total)
    for (const points of lists) {
      if (at < points.length / 3) return [points[at * 3], points[at * 3 + 1], points[at * 3 + 2]]
      at -= points.length / 3
    }
    return [...lists[0].slice(0, 3)]
  })
}
