// Moist organs, vessels, nerves and glands. `tone` sets how each one looks:
//   x size of the mottling in metres, y its strength, z strength of the fine vessel net,
//   w relief in metres.
import { glowThrough } from './light.js'

// Fat lies in small soft lobules, a little deeper in colour where two of them meet.
const FAT_LOBES = /* glsl */ `
vec3 fatLobes(vec3 place, float size, out float dome) {
  vec4 broad = noiseAt(place, size * 2.2);
  vec3 bend = (broad.xyz - 0.5) * size * 0.8;
  float large = noiseAt(place + bend, size * 0.5).z;
  float small = noiseAt(place - bend, size * 0.24).z;
  dome = 1.0 - large * large - 0.25 * small * small;
  return vec3(0.76, 0.56, 0.29) * (0.84 + 0.14 * dome + 0.12 * broad.x);
}
`

// Small vessels that show through the wall: a few wandering trunks, and twigs that leave them
// and fade out. A line lies where a soft noise crosses its middle. Its width is measured along
// the surface, so a vessel stays thin even where the noise runs flat along the wall.
const VESSEL_NET = /* glsl */ `
float lineShare(float value, float width, float pixel) {
  float slope = length(vec2(dFdx(value), dFdy(value)));
  float away = abs(value) * pixel / max(slope, 1e-5);
  float wide = max(width, pixel);
  return (1.0 - smoothstep(0.35 * wide, wide, away)) * min(1.0, width / pixel);
}

float vesselNet(vec3 place, float size) {
  float pixel = 0.5 * (length(dFdx(place)) + length(dFdy(place)));
  vec3 bend = (noiseAt(place, size * 0.7).xyz - 0.5) * size * 0.8;
  float trunk = noiseAt(place + bend, size).x - 0.5;
  float twig = noiseAt(place + 0.37 + bend * 1.6, size * 0.42).y - 0.5;
  float near = 1.0 - smoothstep(0.04, 0.24, abs(trunk));
  float lines = max(
    lineShare(trunk, size * 0.04, pixel),
    0.75 * near * lineShare(twig, size * 0.018, pixel)
  );
  return lines * smoothstep(0.32, 0.6, noiseAt(place + 0.61, size * 2.1).x);
}
`

/** The usual warm, darker colour of a crease. */
const CREASE = /* glsl */ `
  t.colour *= mix(vec3(0.72, 0.5, 0.48), vec3(1.0), smoothstep(0.0, 0.7, t.open));
`

const VESSELS = /* glsl */ `
  #ifndef PHONE
    if (tone.z > 0.0) {
      float net = vesselNet(t.place, 0.011);
      t.colour = mix(t.colour, t.colour * vec3(0.6, 0.16, 0.18), net * tone.z);
      t.height += net * tone.z * 0.00004;
    }
  #endif
`

/**
 * A moist organ. `cover` paints what only this organ has, `crease` its folds and `vessels` the
 * vessels on its surface; the names `broad` and `fine` hold the noise of its mottling.
 */
const painted = (name, { cover = '', crease = CREASE, vessels = VESSELS, glow = 0.35 } = {}) => ({
  name,
  paint: /* glsl */ `${FAT_LOBES}${VESSEL_NET}
void paint(inout Tissue t) {
  vec4 broad = noiseAt(t.place, max(tone.x, 0.0005) * 3.0);
  vec4 fine = noiseAt(t.place, max(tone.x, 0.0005));
  t.colour *= 1.0 + tone.y * ((broad.x - 0.5) * 1.2 + (fine.y - 0.5) * 0.8);
  ${cover}
  ${crease}
  ${vessels}
  t.height += tone.w * (fine.x + 0.5 * broad.y);
  t.rough += 0.12 * (fine.x - 0.5);
}
`,
  light: glowThrough(glow, [1, 0.28, 0.2]),
})

export const organ = painted('organ')

/** The heart. detail.z marks the yellow fat in its grooves, along the coronary vessels. */
export const heart = painted('heart', {
  cover: /* glsl */ `
  if (t.detail.z > 0.02) {
    float dome;
    // A thin layer: the muscle still shines through, most at its soft edges.
    vec3 fat = mix(fatLobes(t.place, 0.0028, dome), vec3(0.78, 0.57, 0.42), 0.45);
    float share = smoothstep(0.1, 1.05, t.detail.z + (broad.x + fine.x - 1.0) * 0.2);
    t.colour = mix(t.colour, fat, share * 0.72);
    t.height += share * (0.0003 + 0.0001 * dome);
  }`,
})

/** detail.z marks the pale bands of the ligaments that hold the liver. */
export const liver = painted('liver', {
  cover:
    't.colour = mix(t.colour, vec3(0.74, 0.6, 0.5) * (0.85 + 0.3 * fine.z), t.detail.z * 0.85);',
  glow: 0.15,
})

/**
 * The brain. Its folds are pale pink on top. In the grooves between them lies the thin skin of
 * the brain with its many vessels, so they are deep red; finer vessels run over the folds.
 */
export const brain = painted('brain', {
  crease: /* glsl */ `
  float groove = 1.0 - smoothstep(0.42, 0.98, t.open + 0.14 * (fine.y - 0.5));
  t.colour = mix(t.colour, vec3(0.31, 0.03, 0.042), groove * 0.86);
  t.colour *= mix(vec3(0.7, 0.5, 0.52), vec3(1.0), smoothstep(0.0, 0.3, t.open));`,
  vessels: /* glsl */ `
  #ifndef PHONE
    float net = max(vesselNet(t.place, 0.012), vesselNet(t.place + 0.23, 0.0075));
    vec3 blood = mix(vec3(0.42, 0.04, 0.035), vec3(0.2, 0.045, 0.1), smoothstep(0.4, 0.6, broad.z));
    t.colour = mix(t.colour, blood, net * tone.z * (1.0 - 0.6 * groove));
    t.height += net * tone.z * 0.00005;
  #endif`,
})

/** The lungs. Fine darker seams part their surface into lobules. */
export const lung = painted('lung', {
  cover: /* glsl */ `
  vec3 bend = (noiseAt(t.place, 0.016).xyz - 0.5) * 0.006;
  vec4 lobules = noiseAt(t.place + bend, 0.0062);
  vec4 lobes = noiseAt(t.place - bend, 0.021);
  float seam = 1.0 - smoothstep(0.0, 0.2, lobules.w);
  float dusk = smoothstep(0.35, 0.75, broad.y);
  t.colour *= 0.9 + 0.16 * lobules.x + 0.1 * (lobes.x - 0.5);
  t.colour = mix(t.colour, t.colour * vec3(0.6, 0.38, 0.42), seam * (0.2 + 0.4 * dusk));
  t.height -= seam * 0.00006;`,
  glow: 0.5,
})

/** The bowel and the stomach. Loops part in deep red creases and carry many fine vessels. */
export const bowel = painted('bowel', {
  crease: /* glsl */ `
  float fold = 1.0 - smoothstep(0.1, 0.8, t.open);
  t.colour = mix(t.colour, t.colour * vec3(0.5, 0.17, 0.18), fold * 0.88);`,
  vessels: /* glsl */ `
  #ifndef PHONE
    float net = max(vesselNet(t.place, 0.01), vesselNet(t.place + 0.23, 0.006));
    t.colour = mix(t.colour, t.colour * vec3(0.5, 0.08, 0.12), net * tone.z);
    t.height += net * tone.z * 0.00006;
  #endif`,
  glow: 0.5,
})

/** Fat tissue: x size of its lobules in metres, w their relief. */
export const fat = {
  name: 'fat',
  paint: /* glsl */ `${FAT_LOBES}
void paint(inout Tissue t) {
  float dome;
  t.colour = fatLobes(t.place, tone.x, dome);
  t.colour *= mix(vec3(0.72, 0.5, 0.48), vec3(1.0), smoothstep(0.0, 0.7, t.open));
  t.height += tone.w * dome;
  t.rough += 0.08 * (1.0 - dome);
}
`,
}
