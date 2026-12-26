// Prepares the next step of a disease story while the one on screen is read: the graphics card
// compiles the materials that the next picture needs, so that it does not stop the page when
// the step starts.
import { Group, Mesh } from 'three'
import { stainedMaterial } from './diseaseStain.js'
import { LAYER_BY_ID } from './layers.js'
import { carriedBy, materialsFor } from './materials.js'
import { partMeshes } from './models.js'

/**
 * One mesh for every material that a plan stains, with the materials Body.jsx will ask for.
 * The meshes share the models' shapes and are never drawn.
 */
export function samplesOf(plan, parts, colours) {
  const samples = new Map()
  plan.groups.forEach(({ parts: ids, glass }, group) => {
    for (const id of ids) {
      const part = parts.get(id)
      if (!part) continue
      for (const { geometry } of partMeshes(part)) {
        const plain = materialsFor(part.layer).get(colours.get(id), 'focus', carriedBy(geometry))
        const material = stainedMaterial(plain, group, glass)
        if (!samples.has(material)) samples.set(material, new Mesh(geometry, material))
      }
    }
  })
  return [...samples.values()]
}

/** Compiles the materials of a plan, and of the layers that turn up with it, in the background. */
export function prepare(plan, { parts, index, models, layers }, { gl, scene, camera }) {
  const group = new Group()
  const samples = samplesOf(plan, parts, index.colours)
  if (samples.length) group.add(...samples)
  const roots = plan.layers
    .filter((id) => !layers[id].visible)
    .map((id) => models[LAYER_BY_ID.get(id)?.system]?.layers.get(id))
    .filter(Boolean)
  for (const each of [group, ...roots]) gl.compileAsync(each, camera, scene).catch(() => {})
}
