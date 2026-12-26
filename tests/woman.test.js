import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BoxGeometry, IcosahedronGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { byItem, onlyHers, shareContent } from '../pipeline/content/import.js'
import { IDENTITY, joinShapes, readModel, writeModel } from '../pipeline/models/mesh.js'
import { joinCorners } from '../pipeline/models/tissues.js'
import { KINDS } from '../pipeline/models/validate.js'
import {
  build,
  isReplaced,
  describe as structuresOf,
  systemOf,
  writeIndex,
} from '../pipeline/models/woman/build.js'
import {
  FILES,
  GROUPS,
  LEFT_OUT,
  PARTS,
  TOOTH_ORDER,
  brainNode,
} from '../pipeline/models/woman/parts.js'
import {
  buildPart,
  crownShare,
  dropCrumbs,
  meanBend,
  onlyOutside,
  smoothOut,
  teethInOrder,
} from '../pipeline/models/woman/scan.js'
import { WOMAN_SHIFT, intoSpace } from '../pipeline/models/woman/space.js'

/** A shape from a three.js geometry, moved by x, y, z. */
function shapeOf(geometry, [x, y, z] = [0, 0, 0]) {
  geometry.translate(x, y, z)
  const { position, normal } = geometry.attributes
  return {
    positions: Float32Array.from(position.array),
    normals: Float32Array.from(normal.array),
    indices: Uint32Array.from(geometry.index?.array ?? position.array.keys().take(position.count)),
    detail: null,
    pattern: null,
  }
}
const box = (size, at, n = 1) => shapeOf(new BoxGeometry(size, size, size, n, n, n), at)
const ball = (radius, at, finer = 0) => shapeOf(new IcosahedronGeometry(radius, finer), at)
const together = (...shapes) => joinCorners({ ...joinShapes(shapes), triangleOwner: undefined })
const triangles = (shape) => shape.indices.length / 3
const centreX = ({ positions }) => {
  const xs = positions.filter((_, i) => i % 3 === 0)
  return (Math.min(...xs) + Math.max(...xs)) / 2
}

describe('mapping table', () => {
  it('names every structure once, in kebab-case, from files that exist in the table', () => {
    const ids = PARTS.map(({ id }) => id)
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([])
    expect(ids.filter((id) => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id))).toEqual([])
    expect(PARTS.filter(({ file }) => !FILES[file])).toEqual([])
    expect(PARTS.filter(({ nodes }) => !nodes.length || nodes.some((n) => !n))).toEqual([])
  })

  it('describes new structures completely', () => {
    const fresh = PARTS.filter(({ name }) => name)
    expect(fresh.filter(({ kind }) => !KINDS.includes(kind))).toEqual([])
    expect(fresh.filter(({ parent, regions }) => !parent || !regions.length)).toEqual([])
    const sided = PARTS.filter(({ side }) => side)
    expect(sided.filter(({ id, side }) => !id.endsWith(`-${side}`))).toEqual([])
  })

  it('leaves no mesh both used and left out', () => {
    for (const [file, nodes] of Object.entries(LEFT_OUT)) {
      const used = PARTS.filter((part) => part.file === file).flatMap((part) => part.nodes)
      expect(Object.keys(nodes).filter((node) => used.includes(node))).toEqual([])
    }
  })

  it('takes the brain by place: swapped sides and moved names', () => {
    expect(PARTS.find(({ id }) => id === 'cuneus-left').nodes).toEqual(['cuneus_R'])
    expect(brainNode('frontal_pole')).toBe('rostral_gyrus')
    expect(brainNode('optic_radiation')).toBe('frontal_pole')
    expect(brainNode('cuneus')).toBe('cuneus')
  })

  it('has 28 teeth and 24 discs with a nucleus each', () => {
    expect(PARTS.filter(({ split }) => split?.by === 'arch')).toHaveLength(28)
    expect(TOOTH_ORDER).toHaveLength(7)
    const discs = PARTS.filter(({ id }) => id.startsWith('intervertebral-disc-'))
    expect(discs).toHaveLength(24)
    expect(discs.map(({ id }) => id)).toContain('intervertebral-disc-l6-s1')
    const nuclei = PARTS.filter(({ id }) => id.startsWith('nucleus-pulposus-'))
    expect(nuclei.map(({ parent }) => parent)).toEqual(discs.map(({ id }) => id))
  })
})

describe('cleaning scanned parts', () => {
  it('moves parts from the atlas into the space of the app', () => {
    const { positions } = intoSpace(
      { ...box(1), positions: Float32Array.of(0, 0, 0), normals: Float32Array.of(0, 1, 0) },
      [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    )
    WOMAN_SHIFT.forEach((shift, axis) => expect(positions[axis]).toBeCloseTo(shift))
  })

  it('drops tiny loose pieces and keeps parts made of equal small pieces', () => {
    const crumb = box(0.0005, [0.2, 0, 0])
    expect(triangles(dropCrumbs(together(box(0.1), crumb)))).toBe(12)
    const dots = [0, 1, 2].map((i) => box(0.0005, [i * 0.01, 0, 0]))
    expect(triangles(dropCrumbs(together(...dots)))).toBe(36)
  })

  it('drops the walls between joined pieces and shells inside', () => {
    const halves = together(box(0.02, [-0.01, 0, 0], 10), box(0.02, [0.01, 0, 0], 10))
    // Ten of twelve sides are seen; a few triangles at the rim of the wall may stay.
    const outside = triangles(onlyOutside(halves))
    expect(outside).toBeGreaterThanOrEqual(2000)
    expect(outside).toBeLessThan(2030)
    const shell = together(ball(0.02, [0, 0, 0], 2), ball(0.01, [0, 0, 0], 2))
    expect(triangles(onlyOutside(shell))).toBe(triangles(shell) / 2)
  })

  it('makes faceted shapes rounder and leaves fine ones alone', () => {
    const coarse = together(ball(0.02))
    const round = smoothOut(coarse)
    expect(triangles(round)).toBe(triangles(coarse) * 16)
    expect(meanBend(round)).toBeLessThan(meanBend(coarse) / 3)
    const fine = together(ball(0.02, [0, 0, 0], 20))
    expect(smoothOut(fine)).toBe(fine)
  })

  it('puts teeth in order round the arch, from her right to her left', () => {
    const angles = [0.4, -1.2, 1.1, -0.3]
    const teeth = angles.map((a) => ball(0.003, [Math.sin(a) * 0.03, 0, Math.cos(a) * 0.03]))
    const xs = teethInOrder(together(...teeth)).map(centreX)
    expect(xs).toEqual([...xs].sort((a, b) => a - b))
    expect(xs).toHaveLength(4)
  })

  it('finds the crown of a tooth from what the gum leaves free', () => {
    const heights = Float32Array.from({ length: 101 }, (_, i) => i / 100)
    // Free above 0.6, and the tip of the root sticks out as well.
    const open = Uint8Array.from(heights, (y) => (y > 0.6 || y < 0.05 ? 1 : 0))
    const lower = crownShare(heights, open, true)
    expect([lower[0], lower[45], lower[70], lower[100]]).toEqual([0, 0, 1, 1])
    const free = crownShare(heights, new Uint8Array(101).fill(1), false)
    expect([free[0], free[100]]).toEqual([1, 0])
  })

  it('splits menisci by their distance to the middle and marks joint cartilage', () => {
    const meshes = new Map([
      ['meniscus_R', together(ball(0.01, [-0.05, 0, 0], 2), ball(0.01, [-0.09, 0, 0], 2))],
      ['bone', ball(0.02, [0, 0, 0], 3)],
      ['patch', ball(0.02, [0.1, 0, 0], 3)],
    ])
    const meniscus = (keep) =>
      buildPart({ id: keep, nodes: ['meniscus_R'], split: { by: 'midline', keep } }, meshes, 0.0001)
    expect(centreX(meniscus('medial'))).toBeCloseTo(-0.05, 3)
    expect(centreX(meniscus('lateral'))).toBeCloseTo(-0.09, 3)

    const bone = buildPart(
      { id: 'bone', nodes: ['bone', 'patch'], cartilage: ['patch'] },
      meshes,
      0.0001,
    )
    for (let v = 0; v < bone.positions.length / 3; v += 1) {
      expect(bone.detail[v * 4 + 2]).toBe(bone.positions[v * 3] > 0.05 ? 255 : 0)
    }
    expect(() => buildPart({ id: 'x', nodes: ['nothing'] }, meshes, 0.0001)).toThrow(/no mesh/)
  })
})

describe("the woman's index", () => {
  const group = (id, parent, system = 'visceral') => ({
    id,
    name: id,
    system,
    parent,
    children: [],
  })
  const part = (id, parent, more = {}) => ({
    ...group(id, parent, more.system),
    kind: 'organ',
    regions: ['trunk'],
    side: null,
    mesh: { file: 'models/x.glb', node: id },
    hasContent: true,
    ...more,
  })
  const man = new Map(
    [
      group('visceral-systems', null),
      group('digestive-system', 'visceral-systems'),
      group('genital-systems', 'visceral-systems'),
      part('liver', 'digestive-system', { wikidata: 'Q9368', latin: 'Hepar', synonyms: ['jecur'] }),
      part('posterior-segment-of-liver-i', 'liver'),
      part('stomach', 'digestive-system'),
      part('mucosa-of-stomach', 'stomach'),
      group('large-intestine', 'digestive-system'),
      group('male-genital-system', 'genital-systems'),
      part('testis-left', 'male-genital-system'),
      part('omental-taenia', 'large-intestine'),
    ].map((s) => [s.id, s]),
  )
  const made = (ids, more) =>
    new Map(
      structuresOf(
        man,
        ids.map((id) => ({ id, system: systemOf(id, man), origin: 'scan' })),
        more,
      ).map((s) => [s.id, s]),
    )

  it('copies what the man has too and points to her own file', () => {
    const liver = made(['liver', 'posterior-segment-of-liver-i']).get('liver')
    expect(liver).toMatchObject({
      name: 'liver',
      wikidata: 'Q9368',
      latin: 'Hepar',
      synonyms: ['jecur'],
      hasContent: true,
      origin: 'scan',
      mesh: { file: 'woman/models/visceral-desktop.glb', node: 'liver' },
      children: ['posterior-segment-of-liver-i'],
    })
    expect(made(['posterior-segment-of-liver-i']).get('posterior-segment-of-liver-i').inner).toBe(
      true,
    )
  })

  it('adds the groups above a part, new ones too, and no empty groups', () => {
    const all = made(['uterus', 'body-of-uterus'])
    expect([...all.keys()].sort()).toEqual([
      'body-of-uterus',
      'female-genital-system',
      'female-internal-genitalia',
      'genital-systems',
      'uterus',
      'visceral-systems',
    ])
    expect(all.get('female-genital-system').system).toBe('visceral')
    expect(all.get('visceral-systems')).toMatchObject({ parent: null, hasContent: false })
    expect(GROUPS.every(({ name, parent }) => name && parent)).toBe(true)
  })

  it('moves a part up when the part above it is missing', () => {
    expect(made(['mucosa-of-stomach']).get('mucosa-of-stomach').parent).toBe('digestive-system')
  })

  it('takes Latin names from TA2 and keeps earlier Wikidata ids of what only she has', () => {
    const terms = new Map([['uterus', [{ id: '3500', latin: 'Uterus' }]]])
    const before = new Map([
      ['uterus', { wikidata: 'Q9612', synonyms: ['womb'], hasContent: true, latin: 'Old' }],
      ['liver', { wikidata: 'Q1' }],
    ])
    const all = made(['uterus', 'liver'], { terms, before })
    expect(all.get('uterus')).toMatchObject({
      latin: 'Uterus',
      ta2: '3500',
      wikidata: 'Q9612',
      synonyms: ['womb'],
      hasContent: true,
    })
    expect(all.get('liver').wikidata).toBe('Q9368')
  })

  it('leaves out fitted parts that she has scanned or does not have', () => {
    expect(isReplaced('liver', man)).toBe(true)
    expect(isReplaced('omental-taenia', man)).toBe(true)
    expect(isReplaced('testis-left', man)).toBe(true)
    expect(isReplaced('stomach', man)).toBe(false)
  })
})

describe('fitted parts', () => {
  it('are merged with their detail and pattern, without those that are only his', async () => {
    const root = mkdtempSync(join(tmpdir(), 'woman-'))
    try {
      const [raw, data] = [join(root, 'raw'), join(root, 'data')]
      const fitted = join(raw, 'build/fitted')
      mkdirSync(join(raw, 'z-anatomy/ta2'), { recursive: true })
      mkdirSync(join(data, 'woman'), { recursive: true })
      writeFileSync(join(raw, 'z-anatomy/ta2/TA2.csv'), 'ID;English;Latin\n1;Muscles;Musculi\n')
      const muscle = (id) => ({
        id,
        name: id,
        kind: 'muscle',
        system: 'muscular',
        regions: ['trunk'],
        side: null,
        parent: 'muscular-system',
        children: [],
        mesh: { file: 'models/muscular-desktop.glb', node: `${id}.l` },
        hasContent: false,
      })
      const structures = [
        { id: 'muscular-system', name: 'Muscles', system: 'muscular', parent: null, children: [] },
        muscle('deltoid'),
        muscle('external-sphincter-of-prostatic-urethra'),
      ]
      // The rest of the man, as far as the mapping table names it.
      const named = new Set([...PARTS, ...GROUPS].filter(({ name }) => name).map(({ id }) => id))
      const mentioned = [...PARTS, ...GROUPS].flatMap(({ id, parent }) => [id, parent])
      const others = [...new Set(mentioned)]
        .filter((id) => id && !named.has(id))
        .map((id) => ({ id, name: id, system: 'visceral', parent: null, children: [] }))
      writeFileSync(
        join(data, 'structures.json'),
        JSON.stringify({ sources: {}, structures: [...structures, ...others] }),
      )
      const parts = structures.slice(1).map(({ mesh }) => {
        const shape = together(ball(0.05, [0, 0, 0], 3))
        const count = shape.positions.length / 3
        shape.detail = new Uint8Array(count * 4).fill(200)
        shape.pattern = new Uint16Array(count * 4).fill(4321)
        return { name: mesh.node, shape, matrix: IDENTITY }
      })
      await writeModel(join(fitted, 'muscular.glb'), parts)
      const list = structures.slice(1).map(({ id, mesh }) => ({ id, node: mesh.node }))
      writeFileSync(join(fitted, 'fitted.json'), JSON.stringify({ parts: list }))

      await build({ raw, data, system: 'muscular' })
      writeIndex({ raw, data })
      const made = await readModel(join(data, 'woman/models/muscular-desktop.glb'))
      expect(made.parts.map(({ name }) => name)).toEqual(['deltoid'])
      expect(new Set(made.parts[0].shape.detail)).toEqual(new Set([200]))
      expect(new Set(made.parts[0].shape.pattern)).toEqual(new Set([4321]))
      const index = JSON.parse(readFileSync(join(data, 'woman/structures.json'), 'utf8'))
      expect(index).toMatchObject({ body: 'woman', systems: [{ id: 'muscular' }] })
      expect(index.structures.map(({ id, origin }) => [id, origin])).toEqual([
        ['muscular-system', undefined],
        ['deltoid', 'fitted'],
      ])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('texts for both bodies', () => {
  const his = { structures: [{ id: 'femur-left', wikidata: 'Q1' }] }
  const hers = {
    structures: [
      { id: 'femur-left', wikidata: 'Q1' },
      { id: 'ovary-left', wikidata: 'Q2' },
      { id: 'ovary-right', wikidata: 'Q2' },
      { id: 'fat-of-breast-left' },
    ],
  }

  it('finds what only the woman has', () => {
    const only = onlyHers(his, hers)
    expect(only.map(({ id }) => id)).toEqual(['ovary-left', 'ovary-right', 'fat-of-breast-left'])
    expect(onlyHers(his, null)).toEqual([])
    expect(byItem(only).get('Q2')).toHaveLength(2)
    expect(byItem(only).size).toBe(1)
  })

  it('adds structures to a text once, the first ones first', () => {
    const text = { id: 'Q1', structures: ['femur-left'], sections: {} }
    const shared = shareContent(shareContent(text, [{ id: 'thigh' }]), [{ id: 'thigh' }])
    expect(shared).toEqual({ id: 'Q1', structures: ['femur-left', 'thigh'], sections: {} })
  })
})
