// Hair. Every hair or tuft is a narrow ribbon (see pipeline/models/skin/hair.js): pattern.x is
// the way along it (0 root, 1 tip), y a number of its own (never 0), z the way across, and vKind
// how many strands lie side by side on it; detail.yzw is the direction it runs in. The strands
// are cut out here, so the ends look like hair and not like paper. Models without ribbons get
// streaks from noise instead.

export const hair = {
  name: 'hair',
  ribbons: true,
  paint: /* glsl */ `
void paint(inout Tissue t) {
#ifdef HAS_PATTERN
  float along = t.pattern.x;
  float own = t.pattern.y;
  float strands = floor(vKind * 65535.0 + 0.5);
  float shade = own;
  float blur = 0.0;
  float acrossPixel = fwidth(t.pattern.z);
  if (strands > 1.5) {
    float lane = t.pattern.z * strands;
    float strand = fract(sin(floor(lane) * 12.9898 + own * 78.233) * 43758.5453);
    // Strands thinner than a pixel are drawn as one, or they would flicker.
    blur = smoothstep(0.45, 1.1, fwidth(lane));
    float aside = abs(fract(lane) - 0.5) * 2.0;
    float limit = mix(mix(1.0, 0.45, along), 1.0, blur);
    float cover = (limit - aside) / max(2.0 * fwidth(lane), 1e-4) + 0.5;
    if (along > 0.62 + 0.42 * strand || along < 0.035 * strand) cover = 0.0;
    t.cover = mix(clamp(cover, 0.0, 1.0), 1.0, blur * step(along, 0.62 + 0.42 * strand));
    // Seen from far away hair is one smooth surface.
    shade = mix(0.6 * strand + 0.4 * own, 0.42 + 0.16 * own, blur);
  } else {
    // Fine hairs fade with distance; the skin below them is painted darker instead.
    t.cover = smoothstep(0.05, 0.36, 1.0 / max(acrossPixel, 1e-4));
  }
  if (t.cover < 0.02) discard;
  float grown = smoothstep(0.0, 0.6, along);
  t.colour *= (0.65 + 0.85 * shade) * mix(mix(0.7, 1.12, grown), mix(0.94, 1.06, grown), blur);
#else
  t.colour *= 0.65 + 0.8 * noiseAt(t.place, 0.0012).x;
#endif
  t.colour *= mix(0.45, 1.0, t.open);
}
`,
  // Light slides along a strand and shines in a band across it: a sharp white one, and a broad
  // one a little further up that has the colour of the hair.
  light: /* glsl */ `
reflectedLight.directSpecular *= 0.25;
#if defined(HAS_PATTERN) && defined(HAS_DETAIL) && NUM_DIR_LIGHTS > 0
{
  vec3 runs = (viewMatrix * vec4(vDetail.yzw * 2.0 - 1.0, 0.0)).xyz;
  // Along the smooth surface of the head, not in and out of it.
  runs -= normal * dot(runs, normal);
  float size = length(runs);
  if (size > 0.0) {
    vec3 strandWay = runs / size;
    float shift = (vPattern.y - 0.5) * 0.035;
    for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
      vec3 toLight = directionalLights[i].direction;
      float facing = smoothstep(-0.25, 0.35, dot(normal, toLight));
      vec3 halfway = normalize(toLight + normalize(vViewPosition));
      float slope = dot(strandWay, halfway) + shift;
      float across = sqrt(max(0.0, 1.0 - slope * slope));
      float slope2 = slope + 0.12;
      float across2 = sqrt(max(0.0, 1.0 - slope2 * slope2));
      vec3 band = vec3(0.03) * pow(across, 60.0) + diffuseColor.rgb * 0.7 * pow(across2, 10.0);
      reflectedLight.directSpecular += directionalLights[i].color * band * facing * tissue.open;
    }
  }
}
#endif
`,
}
