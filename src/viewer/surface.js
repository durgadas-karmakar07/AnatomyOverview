// How the surface of each tissue looks: how rough or wet it is, and a fine relief. The
// models have no textures, so the relief is worked out in the shader from the position on
// the body: soft noise that bends the light and varies the colour a little. It fades out
// where it would be smaller than a pixel, so it never flickers from far away.

/** roughness, wet layer (clearcoat), relief size (per metre), relief depth, colour change */
const surface = (roughness, clearcoat, scale, depth, tint) => ({
  roughness,
  clearcoat,
  scale,
  depth,
  tint,
})

const DEFAULT = surface(0.55, 0, 260, 0.35, 0.1)

const SURFACES = {
  skin: surface(0.66, 0, 2600, 0.13, 0.05),
  hair: surface(0.78, 0, 1500, 0.35, 0.4),
  nail: surface(0.3, 0.4, 200, 0, 0.04),
  bone: surface(0.7, 0, 420, 0.45, 0.16),
  cartilage: surface(0.4, 0.25, 260, 0.15, 0.06),
  muscle: surface(0.52, 0.2, 520, 0.6, 0.2),
  insertion: surface(0.6, 0, 420, 0.3, 0.12),
  tendon: surface(0.45, 0.2, 520, 0.4, 0.12),
  heart: surface(0.42, 0.4, 420, 0.2, 0.18),
  liver: surface(0.38, 0.45, 420, 0.1, 0.14),
  kidney: surface(0.38, 0.5, 300, 0.22, 0.14),
  respiratory: surface(0.5, 0.25, 420, 0.22, 0.18),
  brain: surface(0.45, 0.4, 260, 0.3, 0.12),
  sclera: surface(0.18, 0.9, 200, 0, 0.03),
  iris: surface(0.4, 0.3, 2600, 0.5, 0.45),
  retina: surface(0.7, 0, 200, 0, 0),
  cornea: surface(0.04, 1, 200, 0, 0),
  'eye-clear': surface(0.1, 0, 200, 0, 0),
}

/** Organs without an entry of their own are moist. */
const ORGAN = surface(0.44, 0.35, 420, 0.16, 0.14)
const ORGANS = new Set([
  'digestive',
  'urinary',
  'reproductive',
  'endocrine',
  'gallbladder',
  'small-intestine',
  'large-intestine',
  'pancreas',
  'mouth',
  'airway',
  'cerebellum',
  'deep-brain',
  'lymphatic',
])

/** The surface of a colour key (its sheet marker does not matter). */
export function surfaceFor(colourKey) {
  const key = colourKey.split('~')[0]
  return SURFACES[key] ?? (ORGANS.has(key) ? ORGAN : DEFAULT)
}

const VERTEX_HEAD = `
varying vec3 vBodyPosition;
`

const VERTEX_BODY = `
vec4 bodyPosition = vec4(transformed, 1.0);
#ifdef USE_BATCHING
  bodyPosition = batchingMatrix * bodyPosition;
#endif
vBodyPosition = (modelMatrix * bodyPosition).xyz;
`

const FRAGMENT_HEAD = `
varying vec3 vBodyPosition;
uniform vec3 surfaceDetail; // scale, depth, tint

float bodyHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float bodyNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(bodyHash(i), bodyHash(i + vec3(1, 0, 0)), f.x),
        mix(bodyHash(i + vec3(0, 1, 0)), bodyHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(bodyHash(i + vec3(0, 0, 1)), bodyHash(i + vec3(1, 0, 1)), f.x),
        mix(bodyHash(i + vec3(0, 1, 1)), bodyHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}

// 1 when a noise cell covers several pixels, 0 when it is smaller than a pixel.
float detailFade(float scale) {
  return 1.0 - smoothstep(0.25, 0.9, length(fwidth(vBodyPosition)) * scale);
}
`

// Broad blotches stay visible from far; the fine grain only close up.
const FRAGMENT_COLOUR = `
float broadNoise = bodyNoise(vBodyPosition * surfaceDetail.x * 0.12);
float fineNoise = bodyNoise(vBodyPosition * surfaceDetail.x);
diffuseColor.rgb *= 1.0 + surfaceDetail.z * (
  (broadNoise - 0.5) + (fineNoise - 0.5) * detailFade(surfaceDetail.x)
);
`

const FRAGMENT_NORMAL = `
{
  float strength = surfaceDetail.y * detailFade(surfaceDetail.x);
  if (strength > 0.01) {
    vec3 at = vBodyPosition * surfaceDetail.x;
    vec3 slope = vec3(
      bodyNoise(at + vec3(0.2, 0, 0)),
      bodyNoise(at + vec3(0, 0.2, 0)),
      bodyNoise(at + vec3(0, 0, 0.2))
    ) - fineNoise;
    slope = (viewMatrix * vec4(slope * 5.0, 0.0)).xyz;
    slope -= normal * dot(slope, normal);
    normal = normalize(normal - slope * strength);
  }
}
`

/**
 * Adds the relief of a surface to a standard or physical material. Phones keep the colour
 * change and go without the relief, which costs more per pixel.
 */
export function addSurfaceDetail(material, { scale, depth: fullDepth, tint }, light = false) {
  const depth = light ? 0 : fullDepth
  if (!depth && !tint) return
  material.onBeforeCompile = (shader) => {
    shader.uniforms.surfaceDetail = { value: [scale, depth, tint] }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_HEAD}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${VERTEX_BODY}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_HEAD}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAGMENT_COLOUR}`)
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>\n${FRAGMENT_NORMAL}`,
      )
  }
  // One shader program serves every material with relief; only the uniform differs.
  material.customProgramCacheKey = () => 'surface-detail'
}
