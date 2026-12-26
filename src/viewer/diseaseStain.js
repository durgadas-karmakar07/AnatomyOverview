// The stain of a disease page: colour that grows over the surface of the named body parts. It
// is added to copies of their own materials, so the rest of the body costs nothing extra. Each
// named group has its own spots, so a stain never runs over onto a neighbour.
import { Color, Vector4 } from 'three'
import { GHOST_OPACITY } from './visibility.js'

/** Spots per group. */
const SPOTS = 4

/** Shared by all stained materials: the colour of the page and the time of the moving edge. */
const colour = { value: new Color() }
const time = { value: 0 }

const PARS = /* glsl */ `
uniform vec4 stainAt[${SPOTS}]; // place and reach in metres
uniform vec4 stainLook;         // strength, patches, how solid it makes glass, soft clouds
uniform vec3 stainColour;
uniform float stainTime;

// x: how much stain, y: the bright rim where it is still moving
vec2 stainHere(vec3 place) {
  if (stainLook.x <= 0.001) return vec2(0.0);
  vec3 drift = vec3(0.3, 1.0, 0.6) * stainTime;
  float wide = noiseAt(place + drift * 0.0022, 0.03).x - 0.5;
  float fine = noiseAt(place - drift * 0.0012, 0.009).y - 0.5;
  float best = 0.0;
  float rim = 0.0;
  for (int i = 0; i < ${SPOTS}; i++) {
    float reach = stainAt[i].w;
    if (reach <= 0.0) continue;
    float rough = min(reach * 0.55, 0.05);
    float inside = reach + (wide * 1.5 + fine * 0.7) * rough - distance(place, stainAt[i].xyz);
    best = max(best, smoothstep(0.0, rough * 0.5, inside));
    rim = max(rim, smoothstep(0.0, rough * 0.2, inside) * (1.0 - smoothstep(rough * 0.2, rough * 0.8, inside)));
  }
  float patches = noiseAt(place + drift * 0.0014, 0.045).y * 0.65 + noiseAt(place, 0.017).x * 0.35;
  best *= mix(1.0, smoothstep(0.42, 0.62, patches), stainLook.y);
  // Wide sheets (skin) get soft clouds instead of patches with an edge.
  float clouds = noiseAt(place + drift * 0.002, 0.16).x * 0.7 + noiseAt(place, 0.05).x * 0.3;
  best *= mix(1.0, 0.18 + 0.82 * smoothstep(0.3, 0.72, clouds), stainLook.w);
  return vec2(best, rim * best) * stainLook.x;
}
`

const PAINT = /* glsl */ `
vec2 stain = stainHere(vPlace);
diffuseColor.rgb = mix(diffuseColor.rgb, stainColour, stain.x * 0.72);
diffuseColor.a = mix(diffuseColor.a, max(diffuseColor.a, stainLook.z), stain.x);
`

const GLOW = /* glsl */ `
totalEmissiveRadiance += stainColour * (stain.x * 0.1 + stain.y * 0.4);
`

/** The spots and look of one group, as uniforms its materials share. */
function newGroup() {
  return {
    stainAt: { value: Array.from({ length: SPOTS }, () => new Vector4()) },
    stainLook: { value: new Vector4() },
  }
}

const groups = []
const groupOf = (i) => (groups[i] ??= newGroup())
const copies = new Map()

/**
 * The stained copy of a part's plain material.
 * @param {object} base the material of the part with the look "focus"
 * @param {number} group the number of the named group
 * @param {boolean} glass whether the part covers others and stays see-through
 */
export function stainedMaterial(base, group, glass) {
  const key = `${base.uuid}:${group}:${glass}`
  let copy = copies.get(key)
  if (!copy) {
    copy = base.clone()
    copy.defines = { ...base.defines }
    copy.onBeforeCompile = (shader, renderer) => {
      base.onBeforeCompile(shader, renderer)
      Object.assign(shader.uniforms, groupOf(group), { stainColour: colour, stainTime: time })
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `${PARS}\nvoid main() {`)
        .replace('#include <roughnessmap_fragment>', `${PAINT}\n#include <roughnessmap_fragment>`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${GLOW}`)
    }
    copy.customProgramCacheKey = () => `${base.customProgramCacheKey()}:stain`
    copy.userData = { base, glass }
    copies.set(key, copy)
  }
  follow(copy)
  return copy
}

/** Layer opacity and peel are set on the plain material; its copies follow. */
function follow(copy) {
  const { base, glass } = copy.userData
  const opacity = glass ? base.opacity * GHOST_OPACITY * 1.3 : base.opacity
  const transparent = glass || base.transparent
  const depthWrite = !glass && base.depthWrite
  if (copy.transparent !== transparent || copy.depthWrite !== depthWrite) {
    copy.transparent = transparent
    copy.depthWrite = depthWrite
    copy.needsUpdate = true
  }
  copy.opacity = opacity
}

export function followOpacity() {
  copies.forEach(follow)
}

export function setStainColour(value) {
  colour.value.set(value)
}

export function setStainTime(seconds) {
  time.value = seconds
}

/**
 * Sets the stain of one group: spots of { at, radius }, how patchy, how strong (0 to 1), and
 * how solid it makes glass (0 leaves it as it is). */
export function setStain(
  group,
  spots = [],
  { patches = 0, clouds = 0, strength = 1, grown = 1, glass = 0 } = {},
) {
  const { stainAt, stainLook } = groupOf(group)
  stainAt.value.forEach((spot, i) => {
    const wanted = spots[i]
    if (wanted) spot.set(...wanted.at, wanted.radius * grown)
    else spot.set(0, 0, 0, 0)
  })
  stainLook.value.set(spots.length ? strength : 0, patches, glass, clouds)
}

export function clearStains() {
  groups.forEach((_, i) => setStain(i))
}

/** Frees the copies once no page is open. */
export function disposeStains() {
  clearStains()
  copies.forEach((copy) => copy.dispose())
  copies.clear()
}
