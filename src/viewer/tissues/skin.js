// Skin and nails. detail.z marks where blood shows through (lips, cheeks, ears, knuckles) and
// detail.w where the skin is darker (areola, around the navel, folds).

import { glowThrough } from './light.js'
import { RIDGES } from './ridges.js'

export const skin = {
  name: 'skin',
  paint: /* glsl */ `
${RIDGES}
void paint(inout Tissue t) {
  vec4 broad = noiseAt(t.place, 0.035);
  vec4 fine = noiseAt(t.place, 0.004);
  vec4 pores = noiseAt(t.place, 0.00055);
  t.colour *= vec3(1.0) + (broad.x - 0.5) * vec3(0.07, 0.1, 0.1);
  t.colour *= vec3(1.0) + (fine.y - 0.5) * vec3(0.04, 0.07, 0.07);
  // What both masks share marks skin that is dark from the roots of hair.
  float roots = min(t.detail.z, t.detail.w);
  float blood = t.detail.z - roots;
  // Palms, soles and the pads of the fingers hold little pigment, and under a dark skin less
  // of the blood shows. tone.x runs from 0 (light) to 1 (darkest).
  float pale = tone.x * smoothstep(0.05, 0.95, t.pattern.y);
  t.colour = mix(t.colour, vec3(0.44, 0.215, 0.135), pale * 0.66);
  t.colour = mix(t.colour, t.colour * mix(vec3(0.98, 0.56, 0.52), vec3(1.0, 0.7, 0.68), tone.x),
    blood);
  t.colour = mix(t.colour, t.colour * mix(vec3(0.55, 0.36, 0.3), vec3(0.56, 0.48, 0.45), tone.x),
    t.detail.w - roots);
  roots = smoothstep(0.08, 1.0, roots);
  t.colour = mix(t.colour, vec3(0.032, 0.022, 0.018) * (0.8 + 0.4 * fine.x), roots * 0.92);
  t.colour *= mix(vec3(0.82, 0.58, 0.5), vec3(1.0), smoothstep(0.0, 0.7, t.open));
  t.height = 0.000018 * smoothstep(0.1, 0.5, pores.z) + 0.00003 * fine.x;
  t.rough += 0.1 * (fine.x - 0.5) - 0.08 * blood + 0.4 * roots;
  paintRidges(t);
}
`,
  light: glowThrough(0.9, [1, 0.34, 0.22]),
}

export const nail = {
  name: 'nail',
  paint: /* glsl */ `
void paint(inout Tissue t) {
  vec4 broad = noiseAt(t.place, 0.01);
  t.colour *= 0.97 + 0.06 * broad.x;
  // The half moon at the root and the free edge at the tip are paler.
  t.colour = mix(t.colour, vec3(0.8, 0.7, 0.62), t.detail.w * 0.75);
  t.colour *= mix(vec3(0.8, 0.6, 0.52), vec3(1.0), smoothstep(0.0, 0.7, t.open));
}
`,
}
