// The fine ridges of fingers, palms, toes and soles, and the creases across them.
//
// The model only says where a point lies on its pad (see pipeline/models/skin/ridges.js); the
// lines are worked out here for every pixel. They follow the known pattern types (whorl, loop,
// arch) and are an illustration, not the print of a person.

export const RIDGES = /* glsl */ `
#ifdef HAS_PATTERN
const float PAD_REACH = 0.16; // metres from the middle to the end of the stored range
const float RIDGE = 0.00048;  // metres from one ridge to the next

float chance(float n) {
  return fract(sin(n * 91.345 + 3.7) * 47453.5453);
}

// A soft line: 1 in the middle, 0 a little more than one width away.
float softLine(float far, float width) {
  return exp(-far * far / (width * width));
}

struct Pad {
  float way;    // grows by RIDGE from one ridge to the next
  float crease; // 0 to 1
};

// x across the finger, y from the last crease towards the tip.
Pad fingerPad(vec2 p, int kind, float opens, float variation, float middle, float first) {
  float wave = (noiseAt(vPlace, 0.014).x - 0.5) * 0.0011;
  float base = p.y + 0.0015 + 14.0 * p.x * p.x;
  float way = base;
  if (p.y > -0.002) {
    float top = 0.0115 + 0.0012 * variation;
    if (kind == 2) {
      vec2 from = (p - vec2(0.0006 * (variation - 1.5), top)) * vec2(1.0, 0.8);
      way = min(base, length(from));
    } else if (kind == 1) {
      vec2 to = normalize(vec2(opens > 0.5 ? 0.82 : -0.82, -0.57));
      vec2 from = p - vec2(0.0, top + 0.001);
      way = min(base, length(from - to * max(dot(from, to), 0.0)));
    } else {
      float bump = p.x / 0.0042;
      way = base - 0.0042 * exp(-bump * bump) * smoothstep(0.0, 0.01, p.y);
    }
  } else {
    way = p.y + 0.0015 + 0.1 * p.x;
  }
  vec4 slow = noiseAt(vPlace, 0.021);
  float bend = (slow.y - 0.5) * 0.0011 - 3.0 * p.x * p.x;
  float crease = softLine(p.y + bend, 0.00048);
  if (middle > 0.0) {
    float at = p.y + middle + bend;
    crease = max(crease, softLine(at - 0.0009, 0.00045));
    crease = max(crease, 0.7 * softLine(at + 0.0013 + 0.0006 * slow.x, 0.0004));
  }
  if (first > 0.0) {
    crease = max(crease, 0.85 * softLine(p.y + middle + first * 0.62 + bend * 1.5, 0.0006));
  }
  crease *= 1.0 - smoothstep(0.0065, 0.0105, abs(p.x));
  return Pad(way + wave, crease * (0.6 + 0.5 * slow.x));
}

// How far a place is from an ellipse around the origin.
float fromEllipse(vec2 p, vec2 radii) {
  float size = length(p / radii);
  return size * (size - 1.0) / max(length(p / (radii * radii)), 1e-3);
}

// x towards the thumb, y from the wrist to the fingers.
Pad palmPad(vec2 p) {
  vec4 slow = noiseAt(vPlace, 0.03);
  float wave = (slow.x - 0.5) * 0.005 + (noiseAt(vPlace, 0.01).x - 0.5) * 0.001;
  vec2 ball = p - vec2(0.047, 0.022);
  float thenar = length(ball * vec2(1.0, 0.8));
  float slanted = 0.86 * p.y - 0.5 * p.x + 0.02;
  vec2 q = p + (slow.xy - 0.5) * 0.0035;
  // Around the ball of the thumb.
  float life = fromEllipse(q - vec2(0.048, 0.024), vec2(0.045, 0.047));
  float lifeEnds = (1.0 - smoothstep(0.040, 0.044, q.x)) * smoothstep(-0.006, 0.012, q.y);
  // From above the thumb across the palm.
  float u = (q.x + 0.030) / 0.070;
  float head = q.y - (0.0498 + 0.0205 * u * (1.3 - 0.3 * u));
  float headEnds = smoothstep(-0.16, 0.12, u);
  // From the little finger's edge up to the gap beside the index finger.
  float s = max((q.x + 0.046) / 0.058, 0.0);
  float heart = (q.y - (0.0605 + 0.0275 * pow(s, 1.8))) / sqrt(1.0 + 0.75 * s * s);
  float heartEnds = 1.0 - smoothstep(0.86, 1.08, s);
  float crease = max(
    lifeEnds * softLine(life, 0.0008),
    max(headEnds * softLine(head, 0.0007), heartEnds * softLine(heart, 0.0007))
  );
  return Pad(min(thenar, slanted) + wave, crease);
}

// x towards the little toe, y from the heel to the toes.
Pad solePad(vec2 p) {
  float wave = (noiseAt(vPlace, 0.03).x - 0.5) * 0.006 + (noiseAt(vPlace, 0.01).x - 0.5) * 0.001;
  float ball = length((p - vec2(-0.02, 0.185)) * vec2(0.8, 1.0));
  float across = abs(p.y - 0.12) + 0.004 + 2.0 * p.x * p.x;
  return Pad(min(ball, across) + wave, 0.0);
}

void paintRidges(inout Tissue t) {
  float strength = t.pattern.y;
  if (strength < 0.02) return;
  vec2 p = (t.pattern.xz * 2.0 - 1.0) * PAD_REACH;
  // On the edge of a pad its ways run askew or are pressed together: no lines there.
  float onPad = length(dFdx(p)) + length(dFdy(p));
  float onSkin = length(dFdx(vPlace)) + length(dFdy(vPlace));
  float stretch = onPad / max(onSkin, 1e-9);
  strength *= smoothstep(0.3, 0.6, stretch) * (1.0 - smoothstep(1.8, 2.8, stretch));
  if (strength < 0.02) return;
  int code = int(vKind * 65535.0 + 0.5);
  int kind = code & 3;
  float opens = float((code >> 2) & 1);
  float variation = float((code >> 3) & 3);
  Pad pad;
  if (kind == 3) {
    if (opens > 0.5) pad = solePad(p);
    else pad = palmPad(p);
  } else {
    pad = fingerPad(p, kind, opens, variation, float((code >> 5) & 63) * 0.0005,
      float(code >> 11) * 0.002);
  }
  // Ridges narrower than a few pixels would only flicker, so they fade out with distance.
  float phase = pad.way / RIDGE;
  float step1 = fwidth(phase);
  float clear = 1.0 - smoothstep(0.2, 0.42, step1);
  if (clear > 0.0 && kind < 3) {
    // Places where a ridge ends or splits: walking around one adds a single ridge.
    for (int i = 0; i < 5; i += 1) {
      float seed = float(i) + 7.0 * float(code & 31);
      vec2 spot = vec2(chance(seed) - 0.5, chance(seed + 0.37)) * vec2(0.012, 0.018);
      vec2 from = p - spot;
      phase += atan(from.y, from.x) / 6.2831853 * (i % 2 == 0 ? 1.0 : -1.0);
    }
  }
  float ridge = smoothstep(0.08, 0.7, 0.5 + 0.5 * cos(6.2831853 * phase));
  float share = strength * clear;
  t.colour *= mix(vec3(1.0), mix(vec3(0.82, 0.66, 0.61), vec3(1.03, 1.02, 1.02), ridge), share);
  // Bent light needs several pixels per ridge, or it breaks up into small squares.
  t.height += share * (1.0 - smoothstep(0.07, 0.15, step1)) * 0.00005 * ridge;
  t.rough -= 0.06 * share * ridge;
  float crease = clamp(pad.crease, 0.0, 1.0) * strength;
  t.colour *= mix(vec3(1.0), vec3(0.72, 0.5, 0.45), crease * 0.7);
  t.height -= crease * 0.00016;
}
#else
void paintRidges(inout Tissue t) {}
#endif
`
