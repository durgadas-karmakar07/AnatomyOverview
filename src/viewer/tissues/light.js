// Light that enters soft tissue comes out again nearby, tinted by the blood in it: the edge of a
// shadow glows. Added after the lights of three.js' own material.

/**
 * GLSL for the light that glows through a tissue.
 * @param {number} amount 0 for none, about 0.9 for skin
 * @param {number[]} tint how much of red, green and blue comes back out
 */
export const glowThrough = (amount, tint) => /* glsl */ `
#if NUM_DIR_LIGHTS > 0
  {
    vec3 under = vec3(0.0);
    for (int i = 0; i < NUM_DIR_LIGHTS; i += 1) {
      float facing = dot(normal, directionalLights[i].direction);
      float soft = clamp((facing + 0.35) / 1.35, 0.0, 1.0) - clamp(facing, 0.0, 1.0);
      under += directionalLights[i].color * max(soft, 0.0);
    }
    reflectedLight.directDiffuse += under * BRDF_Lambert(diffuseColor.rgb) *
      vec3(${tint.map((part) => part.toFixed(3)).join(', ')}) * ${amount.toFixed(3)};
  }
#endif
`
