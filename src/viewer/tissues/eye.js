// The parts of the eye. On the iris, pattern.xy is the direction around the pupil and
// pattern.z the way from the pupil (0) to the edge (1).

export const iris = {
  name: 'iris',
  paint: /* glsl */ `
void paint(inout Tissue t) {
#ifdef HAS_PATTERN
  vec2 way = normalize(t.pattern.xy * 2.0 - 1.0 + 1e-5);
  float r = t.pattern.z;
  // Fibres run from the pupil outwards: the noise changes fast around it, slowly along them.
  float broad = noiseAt(vec3(way * 0.0045, r * 0.0016), 0.0009).x;
  float fine = noiseAt(vec3(way * 0.0045, 0.01 + r * 0.0012), 0.0003).x;
  float streak = 0.55 * broad + 0.45 * fine;
  t.colour *= 0.5 + 1.0 * streak;
  // A paler wreath around the pupil, a dark ring at the outer edge.
  float wreath = (r - 0.32 - 0.12 * (broad - 0.5)) / 0.11;
  t.colour = mix(t.colour, t.colour * vec3(1.7, 1.35, 0.95), 0.8 * exp(-wreath * wreath));
  t.colour *= 1.0 - 0.6 * smoothstep(0.86, 0.96, r);
  t.open = max(t.open, 0.55);
  t.colour *= mix(0.4, 1.0, smoothstep(0.0, 0.07, r));
  t.height = 0.00003 * streak;
#else
  t.colour *= 0.7 + 0.6 * noiseAt(t.place, 0.0006).x;
#endif
}
`,
}

export const sclera = {
  name: 'sclera',
  paint: /* glsl */ `
void paint(inout Tissue t) {
  vec3 up = inverseTransformDirection(normalize(vNormal), viewMatrix);
  // Fine vessels come in from the corners; the front stays white.
  float aside = smoothstep(0.35, 0.85, length(up.xy));
  vec3 bend = (noiseAt(t.place, 0.004).xyz - 0.5) * 0.003;
  float vessel = 1.0 - smoothstep(0.0, 0.12, abs(noiseAt(t.place + bend, 0.0022).x - 0.5) * 2.0);
  t.colour = mix(t.colour, t.colour * vec3(1.0, 0.86, 0.8), aside * 0.5);
  t.colour = mix(t.colour, t.colour * vec3(0.95, 0.5, 0.46), vessel * aside * 0.45);
  // The lids and lashes shade the ball from above, the lower lid a little from below.
  float lid = smoothstep(0.05, 0.62, up.y) * 0.5 + smoothstep(0.35, 0.8, -up.y) * 0.22;
  t.open *= 1.0 - lid * smoothstep(-0.1, 0.4, up.z);
}
`,
}

// Clear parts let the iris show through, but the light they mirror stays bright: it adds to
// the opacity instead of being thinned by it.
export const clear = {
  name: 'clear',
  paint: /* glsl */ `
void paint(inout Tissue t) {}
`,
  light: /* glsl */ `
#if NUM_DIR_LIGHTS > 0
{
  float glint = 0.0;
  vec3 toEye = normalize(vViewPosition);
  for (int i = 0; i < NUM_DIR_LIGHTS; i += 1) {
    vec3 halfway = normalize(directionalLights[i].direction + toEye);
    glint += pow(max(dot(normal, halfway), 0.0), 900.0);
  }
  glint = clamp(glint, 0.0, 1.0) * step(0.02, diffuseColor.a);
  diffuseColor.a = max(diffuseColor.a, glint);
  reflectedLight.directSpecular += vec3(glint);
}
#endif
`,
}

export const plain = {
  name: 'plain',
  paint: /* glsl */ `
void paint(inout Tissue t) {
  t.colour *= mix(vec3(0.7, 0.55, 0.5), vec3(1.0), smoothstep(0.0, 0.7, t.open));
}
`,
}
