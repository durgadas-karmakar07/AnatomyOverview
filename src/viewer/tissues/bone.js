// Bone, teeth and cartilage. On bones, detail.z marks the smooth cartilage on the joint ends
// and detail.w the seams between the skull bones. On teeth, detail.w marks the enamel of the
// crown; the rest is root.

export const bone = {
  name: 'bone',
  paint: /* glsl */ `
void paint(inout Tissue t) {
  vec4 broad = noiseAt(t.place, 0.022);
  vec4 fine = noiseAt(t.place, 0.0016);
  t.colour *= 0.93 + 0.14 * broad.x;
  // Hollows keep more stain than the parts that stand out.
  t.colour *= mix(vec3(0.78, 0.62, 0.44), vec3(1.0), smoothstep(0.05, 0.75, t.open));
  t.colour *= 0.97 + 0.06 * fine.x;
  t.height = 0.00005 * fine.y;
  float cartilage = t.detail.z;
  t.colour = mix(t.colour, vec3(0.66, 0.73, 0.74), cartilage * 0.85);
  t.rough = mix(t.rough + 0.08 * (broad.y - 0.5), 0.32, cartilage);
  t.height *= 1.0 - cartilage;
  t.colour *= 1.0 - 0.45 * t.detail.w;
}
`,
}

export const tooth = {
  name: 'tooth',
  paint: /* glsl */ `
void paint(inout Tissue t) {
  float enamel = smoothstep(0.35, 0.65, t.detail.w);
  vec4 fine = noiseAt(t.place, 0.003);
  vec3 root = vec3(0.62, 0.5, 0.31);
  t.colour = mix(root * (0.92 + 0.16 * fine.x), t.colour * (0.97 + 0.06 * fine.x), enamel);
  t.rough = mix(0.62, 0.2, enamel);
}
`,
}

export const cartilage = {
  name: 'cartilage',
  paint: /* glsl */ `
void paint(inout Tissue t) {
  vec4 broad = noiseAt(t.place, 0.012);
  t.colour *= 0.95 + 0.1 * broad.x;
  t.rough += 0.1 * (broad.y - 0.5);
}
`,
}
