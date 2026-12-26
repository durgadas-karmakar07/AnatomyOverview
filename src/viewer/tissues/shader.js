// How a tissue is painted. Every tissue brings a short recipe in GLSL that fills in a Tissue:
// its colour, relief, roughness and wetness at one point. This file does the rest for all of
// them: reads the values baked into the models, turns relief into bent light, darkens creases
// and adds the recipe to three.js' own material.
//
// Two values per vertex can come with a model (see pipeline/models/mesh.js):
//   detail: x crease light of the part itself, y of its neighbours, z and w tissue masks; on
//     ribbons of hair y, z and w are the way the hair runs.
//   pattern: a coordinate that runs along fibres, hair or skin ridges.
// Models without them still work: detail reads as fully open and pattern as zero.
import { DoubleSide } from 'three'
import { NOISE_CELLS, noiseBlock } from './noise.js'

const VERTEX_HEAD = /* glsl */ `
#ifdef HAS_DETAIL
  attribute vec4 _detail;
#endif
#ifdef HAS_PATTERN
  attribute vec4 _pattern;
#endif
varying vec4 vDetail;
varying vec4 vPattern;
flat varying float vKind; // the last number of the pattern, which must not be blended
varying vec3 vPlace;
`

const VERTEX_BODY = /* glsl */ `
#ifdef HAS_DETAIL
  vDetail = _detail;
#else
  vDetail = vec4(1.0, 1.0, 0.0, 0.0);
#endif
#ifdef HAS_PATTERN
  vPattern = _pattern;
#else
  vPattern = vec4(0.0);
#endif
vKind = vPattern.w;
#ifdef USE_MORPHTARGETS
  // What moves keeps its grain: it is read where the part lies at rest.
  vec4 bodyPlace = vec4(position, 1.0);
#else
  vec4 bodyPlace = vec4(transformed, 1.0);
#endif
#ifdef USE_BATCHING
  bodyPlace = batchingMatrix * bodyPlace;
#endif
vPlace = (modelMatrix * bodyPlace).xyz;
`

const FRAGMENT_HEAD = /* glsl */ `
precision highp sampler3D;
uniform sampler3D noiseMap;
uniform float crowdShade; // 1 while the neighbours of every part are drawn, 0 when some are not
uniform vec4 tone;        // free values of the tissue, set per colour
uniform float layerCut;   // 1 while the body's left half of this layer is cut away
varying vec4 vDetail;
varying vec4 vPattern;
flat varying float vKind;
varying vec3 vPlace;

struct Tissue {
  vec3 colour;  // linear colour, starts as the base colour of the part
  float height; // relief in metres, outwards
  float rough;  // 0 mirror, 1 chalk
  float wet;    // share of the material's wet layer
  float open;   // 1 in the open, 0 deep in a crease
  float cover;  // share of the pixel that is covered (ribbons of hair only)
  vec4 detail;
  vec4 pattern;
  vec3 place;   // where on the body, in metres
};

// Noise with cells of the given size in metres: x, y soft; z round cells; w cell borders.
vec4 noiseAt(vec3 metres, float size) {
  return texture(noiseMap, metres / (size * ${NOISE_CELLS.toFixed(1)}));
}

float saturateLine(float value, float low, float high) {
  return clamp((value - low) / (high - low), 0.0, 1.0);
}

// Light that reaches a crease of a coloured surface: it bounces around and picks up colour,
// so creases turn deep and warm instead of grey.
vec3 creaseLight(float open, vec3 colour) {
  vec3 a = 2.0404 * colour - 0.3324;
  vec3 b = -4.7951 * colour + 0.6417;
  vec3 c = 2.7552 * colour + 0.6903;
  return max(vec3(open), ((open * a + b) * open + c) * open);
}

// Where light only grazes a wet surface, its gloss would burn out to a white patch. Gloss up to
// 0.4 stays as it is; brighter gloss is held back more and more and never reaches 1.4.
vec3 softGloss(vec3 light) {
  float over = max(max(light.r, light.g), light.b) - 0.4;
  return over > 0.0 ? light * (0.4 + over / (1.0 + over)) / (0.4 + over) : light;
}

// Bends the normal by a relief given in metres.
vec3 reliefNormal(vec3 normal, float height, float facing) {
  vec3 dx = dFdx(-vViewPosition);
  vec3 dy = dFdy(-vViewPosition);
  vec3 r1 = cross(dy, normal);
  vec3 r2 = cross(normal, dx);
  float det = dot(dx, r1) * facing;
  vec3 slope = sign(det) * (dFdx(height) * r1 + dFdy(height) * r2);
  return normalize(max(abs(det), 1e-12) * normal - slope);
}
`

const START = /* glsl */ `
#ifdef HALF
  if (layerCut > 0.5 && vPlace.x > 0.0) discard;
#endif
#if defined(XRAY) && defined(RIBBONS)
  discard; // the edges of every hair would hide the head
#endif
Tissue tissue = Tissue(
  diffuseColor.rgb,
  0.0,
  roughness,
  1.0,
#ifdef RIBBONS
  vDetail.x, // the other three say which way the hair runs
#else
  vDetail.x * mix(1.0, vDetail.y, crowdShade),
#endif
  1.0,
  vDetail,
  vPattern,
  vPlace
);
#ifndef XRAY
  paint(tissue);
#endif
#if defined(HALF) && !defined(RIBBONS)
  // Behind the cut the inside of a part is seen: plain flesh, lit like a flat cut.
  if (!gl_FrontFacing) {
    tissue.colour *= vec3(0.74, 0.5, 0.46);
    tissue.height = 0.0;
    tissue.rough = 0.7;
    tissue.wet = 0.0;
    tissue.open = 1.0;
  }
#endif
diffuseColor.rgb = max(tissue.colour, vec3(0.0));
#ifdef RIBBONS
  diffuseColor.a *= tissue.cover;
#endif
`

const NORMAL = /* glsl */ `
#ifdef RIBBONS
  // Ribbons of hair are lit like the body below them, whichever side is seen.
  normal *= faceDirection;
#elif defined(RELIEF)
  normal = reliefNormal(normal, tissue.height, faceDirection);
#endif
#if defined(HALF) && !defined(RIBBONS)
  if (!gl_FrontFacing) normal = normalize((viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
#endif
#ifdef XRAY
  // Clear where it is seen straight on, bright where it turns away.
  float rim = 1.0 - abs(dot(nonPerturbedNormal, normalize(vViewPosition)));
  diffuseColor.a *= 0.035 + 0.95 * pow(rim, 2.1);
#elif defined(SHEET)
  // A thin membrane is clear where it is seen straight on and shows where it turns away.
  float turned = 1.0 - abs(dot(nonPerturbedNormal, normalize(vViewPosition)));
  diffuseColor.a *= 0.3 + 1.9 * turned * turned;
#endif
`

// The wet film fills the finest relief, so it is smoother than what lies under it.
const CLEARCOAT = /* glsl */ `
#ifdef USE_CLEARCOAT
  clearcoatNormal = normalize(mix(nonPerturbedNormal, normal, 0.45));
#endif
`

const WET = /* glsl */ `
#ifdef USE_CLEARCOAT
  material.clearcoat *= clamp(tissue.wet, 0.0, 1.0);
#endif
`

const CREASES = /* glsl */ `
{
  vec3 crease = creaseLight(tissue.open, material.diffuseColor);
  float shine = smoothstep(0.0, 0.75, tissue.open);
  reflectedLight.indirectDiffuse *= crease;
  reflectedLight.directDiffuse *= mix(vec3(1.0), crease, 0.6);
  reflectedLight.indirectSpecular *= shine;
  reflectedLight.directSpecular *= mix(0.25, 1.0, shine);
  reflectedLight.directSpecular = softGloss(reflectedLight.directSpecular);
  #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect *= shine;
    clearcoatSpecularDirect = softGloss(clearcoatSpecularDirect * mix(0.15, 1.0, shine));
  #endif
}
`

const EDGES = /* glsl */ `
#ifdef XRAY
  outgoingLight = mix(diffuseColor.rgb, vec3(0.24, 0.68, 0.92), 0.68) * (0.75 + 0.75 * rim);
#endif
`

/** Shared by every material, so the viewer can fade it for all of them at once. */
export const crowdShade = { value: 1 }

/**
 * Adds a tissue recipe to a standard or physical material.
 * @param {object} material a MeshStandardMaterial or MeshPhysicalMaterial
 * @param {{ name: string, paint: string, light?: string, ribbons?: boolean }} recipe
 *   `paint` holds the GLSL function `void paint(inout Tissue t)`; `light` is GLSL that runs
 *   after the lights; `ribbons` is for thin strips that are seen from the front and the back
 *   and cover only a part of some pixels
 * @param {{ tone?: number[], cut?: { value: number }, phone?: boolean, detail?: boolean, pattern?: boolean,
 *   sheet?: boolean }} options `phone` leaves out the relief, `detail` and `pattern` say what
 *   the model carries, `sheet` is for thin see-through membranes; `cut` is the uniform that
 *   tells whether the left half is cut away. The defines HALF and XRAY switch on the peel
 *   styles (see materials.js)
 */
export function paintTissue(material, recipe, { tone, cut, phone, detail, pattern, sheet } = {}) {
  material.defines = {
    ...material.defines,
    ...(detail && { HAS_DETAIL: '' }),
    ...(pattern && { HAS_PATTERN: '' }),
    ...(phone ? { PHONE: '' } : { RELIEF: '' }),
    ...(recipe.ribbons && { RIBBONS: '' }),
    ...(sheet && { SHEET: '' }),
  }
  if (recipe.ribbons) {
    material.side = DoubleSide
    material.alphaToCoverage = true
  }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.noiseMap = { value: noiseBlock(phone) }
    shader.uniforms.crowdShade = crowdShade
    shader.uniforms.tone = { value: tone ?? [0, 0, 0, 0] }
    shader.uniforms.layerCut = cut ?? { value: 0 }
    const after = (source, chunk, code) =>
      source.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`)
    let vertex = after(shader.vertexShader, 'common', VERTEX_HEAD)
    vertex = after(vertex, 'project_vertex', VERTEX_BODY)
    shader.vertexShader = vertex
    let fragment = after(
      shader.fragmentShader,
      'clipping_planes_pars_fragment',
      `${FRAGMENT_HEAD}\n${recipe.paint}`,
    )
    fragment = after(fragment, 'color_fragment', START)
    fragment = after(fragment, 'roughnessmap_fragment', 'roughnessFactor = tissue.rough;')
    fragment = after(fragment, 'normal_fragment_maps', NORMAL)
    fragment = after(fragment, 'clearcoat_normal_fragment_maps', CLEARCOAT)
    fragment = after(fragment, 'lights_physical_fragment', WET)
    fragment = after(fragment, 'lights_fragment_end', recipe.light ?? '')
    fragment = after(fragment, 'aomap_fragment', CREASES)
    fragment = fragment.replace(
      '#include <opaque_fragment>',
      `${EDGES}\n#include <opaque_fragment>`,
    )
    shader.fragmentShader = fragment
  }
  // Materials of one recipe share a shader program; only their uniforms differ.
  material.customProgramCacheKey = () => `tissue:${recipe.name}`
}
