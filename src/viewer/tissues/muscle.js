// Muscle and tendon. pattern.xyz is the place where the fibre through this point crosses the
// middle of the muscle, in metres (65535 stands for one metre), and pattern.w how far along
// the fibre the point is. The same number all along a fibre makes the streaks run from
// origin to insertion and close up where the muscle narrows. detail.z marks tendon.

const FIBRES = /* glsl */ `
// Streaks of bundles with the given width in metres, and where one bundle ends.
vec2 bundles(vec4 pattern, float width) {
  vec4 n = noiseAt(pattern.xyz + pattern.w * width * 1.5, width);
  return vec2(n.x, n.w);
}
`

export const muscle = {
  name: 'muscle',
  paint: /* glsl */ `
${FIBRES}
void paint(inout Tissue t) {
  vec2 coarse = bundles(t.pattern, 0.003);
  vec2 fine = bundles(t.pattern, 0.001);
  float streak = 0.6 * coarse.x + 0.4 * fine.x;
  vec4 broad = noiseAt(t.place, 0.03);
  vec3 belly = t.colour * (0.72 + 0.56 * streak) * (0.92 + 0.16 * broad.x);
  // Thin pale sheets of connective tissue run between the bundles.
  belly = mix(belly, vec3(0.62, 0.36, 0.3), 0.35 * (1.0 - smoothstep(0.0, 0.3, coarse.y)));
  belly *= mix(vec3(0.55, 0.34, 0.34), vec3(1.0), smoothstep(0.0, 0.75, t.open));
  vec3 tendon = vec3(0.78, 0.7, 0.58) * (0.86 + 0.24 * fine.x);
  tendon *= mix(vec3(0.7, 0.55, 0.42), vec3(1.0), smoothstep(0.0, 0.75, t.open));
  // Muscle and tendon reach into each other like fingers.
  float white = smoothstep(0.35, 0.65, t.detail.z + (streak - 0.5) * 0.5);
  t.colour = mix(belly, tendon, white);
  t.height = 0.00022 * coarse.x + 0.00009 * fine.x;
  t.rough = mix(0.5 + 0.12 * (streak - 0.5), 0.36, white);
  t.wet = mix(0.8, 1.0, white);
}
`,
  // Light from behind skims the sides of the body: there the fibres keep their colour.
  light: /* glsl */ `
  float facing = mix(0.25, 1.0, smoothstep(0.2, 0.9, dot(nonPerturbedNormal, geometryViewDir)));
  reflectedLight.directSpecular = facing * softGloss(reflectedLight.directSpecular);
  #ifdef USE_CLEARCOAT
    clearcoatSpecularDirect = facing * softGloss(clearcoatSpecularDirect);
  #endif
`,
}

export const tendon = {
  name: 'tendon',
  paint: /* glsl */ `
void paint(inout Tissue t) {
  vec4 broad = noiseAt(t.place, 0.008);
  vec4 fine = noiseAt(t.place, 0.0014);
  t.colour *= 0.92 + 0.1 * broad.x + 0.06 * fine.x;
  t.colour *= mix(vec3(0.72, 0.58, 0.44), vec3(1.0), smoothstep(0.0, 0.75, t.open));
  t.height = 0.00005 * fine.x;
}
`,
}
