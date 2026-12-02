// The display transforms, each as its GLSL and its grey twin: the same curve in
// TypeScript, evaluated on neutral grey. The mid-grey anchor solves each twin
// for the gain that puts 18% grey at a chosen brightness, so the GLSL and the
// twin are both built from one set of constants.
//
// Each GLSL snippet defines vec3 pipelineToDisplay(vec3 lin), where `lin` is
// scene-linear sRGB (HDR, may exceed 1.0), and returns the display-encoded
// (piecewise sRGB) value. The develop shader's luma(vec3), linearToSrgb(vec3)
// (clamps to 0..1) and linearToSrgbU(vec3) (no upper clamp) are in scope.

export type Vec3 = [number, number, number];

export interface Transform {
  id: string;
  name: string;
  description: string;
  glsl: string;
  /** Display-linear luminance the GLSL renders neutral scene-linear grey `x` at. */
  grey(x: number): number;
}

const REC709_LUMA: Vec3 = [0.2126, 0.7152, 0.0722];

const f = (n: number): string => (Number.isInteger(n) ? n.toFixed(1) : String(n));
const vec3 = (v: readonly number[]): string => `vec3(${v.map(f).join(", ")})`;
const clamp01 = (x: number): number => Math.min(Math.max(x, 0), 1);
const dot = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const map3 = (v: Vec3, fn: (c: number, i: number) => number): Vec3 => [fn(v[0], 0), fn(v[1], 1), fn(v[2], 2)];
const srgbDecode = (v: number): number => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));

// ─── AgX: Benjamin Wrensch's polynomial fit of Troy Sobotka's AgX with Rec.709
// inset/outset matrices. Inset → log2 over a 16.5-stop window → 6th-order
// sigmoid → optional look (ASC CDL slope/power, then saturation about the
// luminance taken before it) → outset. The sigmoid approximates a 2.2-gamma
// encoding, so it is linearized and re-encoded as the app's piecewise sRGB.

/** Column-major, as GLSL's mat3() takes them. */
const AGX_INSET = [
  0.842479062253094, 0.0423282422610123, 0.0423756549057051,
  0.0784335999999992, 0.878468636469772, 0.0784336,
  0.0792237451477643, 0.0791661274605434, 0.879142973793104,
] as const;
const AGX_OUTSET = [
  1.19687900512017, -0.0528968517574562, -0.0529716355144438,
  -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
  -0.0990297440797205, -0.0989611768448433, 1.15107367264116,
] as const;
const AGX_MIN_EV = -12.47393;
const AGX_MAX_EV = 4.026069;
/** Sigmoid coefficients of x^6 down to x^0. */
const AGX_SIGMOID = [15.5, -40.14, 31.96, -6.868, 0.4298, 0.1191, -0.00232] as const;
const AGX_GAMMA = 2.2;

interface AgxLook {
  slope: Vec3;
  power: number;
  saturation: number;
}

const PUNCHY: AgxLook = { slope: [1, 1, 1], power: 1.35, saturation: 1.4 };
const GOLDEN: AgxLook = { slope: [1, 0.9, 0.5], power: 0.8, saturation: 0.8 };

const mat3Glsl = (m: readonly number[]): string =>
  `mat3(\n    ${[0, 3, 6].map((i) => m.slice(i, i + 3).map(f).join(", ")).join(",\n    ")})`;

const mat3Mul = (m: readonly number[], v: Vec3): Vec3 =>
  map3(v, (_, i) => m[i] * v[0] + m[3 + i] * v[1] + m[6 + i] * v[2]);

function agxSigmoid(x: number): number {
  const [c6, c5, c4, c3, c2, c1, c0] = AGX_SIGMOID;
  const x2 = x * x;
  const x4 = x2 * x2;
  return c6 * x4 * x2 + c5 * x4 * x + c4 * x4 + c3 * x2 * x + c2 * x2 + c1 * x + c0;
}

function agxGlsl(look: AgxLook | null): string {
  const powers = ["x4 * x2", "x4 * x", "x4", "x2 * x", "x2", "x", ""];
  const sigmoid = AGX_SIGMOID.map((c, i) => {
    const term = powers[i] ? `${f(Math.abs(c))} * ${powers[i]}` : f(Math.abs(c));
    return i === 0 ? `${c < 0 ? "-" : ""}${term}` : `${c < 0 ? "-" : "+"} ${term}`;
  }).join(" ");
  const lookGlsl = look
    ? `
  float lw = dot(v, ${vec3(REC709_LUMA)});
  v = pow(max(v * ${vec3(look.slope)}, 0.0), vec3(${f(look.power)}));
  v = lw + ${f(look.saturation)} * (v - lw);`
    : "";
  return `
vec3 agxContrast(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return ${sigmoid};
}
vec3 pipelineToDisplay(vec3 lin) {
  const mat3 agx_mat = ${mat3Glsl(AGX_INSET)};
  const mat3 agx_mat_inv = ${mat3Glsl(AGX_OUTSET)};
  const float min_ev = ${f(AGX_MIN_EV)};
  const float max_ev = ${f(AGX_MAX_EV)};
  vec3 v = agx_mat * max(lin, 0.0);
  v = clamp(log2(max(v, vec3(1e-10))), min_ev, max_ev);
  v = (v - min_ev) / (max_ev - min_ev);
  v = agxContrast(v);${lookGlsl}
  v = agx_mat_inv * v;
  return linearToSrgb(pow(max(v, vec3(0.0)), vec3(${f(AGX_GAMMA)})));
}`;
}

function agxGrey(look: AgxLook | null): (x: number) => number {
  return (x) => {
    const g = Math.max(x, 0);
    let v = mat3Mul(AGX_INSET, [g, g, g]);
    v = map3(v, (c) => {
      const ev = Math.min(Math.max(Math.log2(Math.max(c, 1e-10)), AGX_MIN_EV), AGX_MAX_EV);
      return agxSigmoid((ev - AGX_MIN_EV) / (AGX_MAX_EV - AGX_MIN_EV));
    });
    if (look) {
      const lw = dot(v, REC709_LUMA);
      v = map3(v, (c, i) => Math.pow(Math.max(c * look.slope[i], 0), look.power));
      v = map3(v, (c) => lw + look.saturation * (c - lw));
    }
    v = mat3Mul(AGX_OUTSET, v);
    return dot(map3(v, (c) => clamp01(Math.pow(Math.max(c, 0), AGX_GAMMA))), REC709_LUMA);
  };
}

// ─── ACES filmic (Narkowicz fit). The pre-exposure matches the canonical
// brightness; the linear result is sRGB-encoded.
const ACES = { exposure: 0.6, a: 2.51, b: 0.03, c: 2.43, d: 0.59, e: 0.14 };
const acesCurve = (x: number): number => (x * (ACES.a * x + ACES.b)) / (x * (ACES.c * x + ACES.d) + ACES.e);
const ACES_GLSL = `
vec3 pipelineToDisplay(vec3 lin) {
  vec3 x = max(lin, 0.0) * ${f(ACES.exposure)};
  return linearToSrgb((x * (${f(ACES.a)} * x + ${f(ACES.b)})) / (x * (${f(ACES.c)} * x + ${f(ACES.d)}) + ${f(ACES.e)}));
}`;

// ─── Hable's filmic operator, white point 11.2.
const HABLE = { a: 0.15, b: 0.5, c: 0.1, d: 0.2, e: 0.02, f: 0.3, exposure: 2, white: 11.2 };
const hablePartial = (x: number): number =>
  (x * (HABLE.a * x + HABLE.c * HABLE.b) + HABLE.d * HABLE.e) / (x * (HABLE.a * x + HABLE.b) + HABLE.d * HABLE.f) -
  HABLE.e / HABLE.f;
const HABLE_GLSL = `
vec3 hablePartial(vec3 x) {
  const float A = ${f(HABLE.a)}; const float B = ${f(HABLE.b)}; const float C = ${f(HABLE.c)};
  const float D = ${f(HABLE.d)}; const float E = ${f(HABLE.e)}; const float F = ${f(HABLE.f)};
  return ((x * (A * x + C * B) + D * E) / (x * (A * x + B) + D * F)) - E / F;
}
vec3 pipelineToDisplay(vec3 lin) {
  vec3 x = max(lin, 0.0) * ${f(HABLE.exposure)};
  vec3 whiteScale = vec3(1.0) / hablePartial(vec3(${f(HABLE.white)}));
  return linearToSrgb(hablePartial(x) * whiteScale);
}`;

// ─── Hejl–Burgess-Dawson filmic. The rational curve folds the sRGB gamma in, so
// its result is the display encoding. The black offset clips everything below
// it to black, which is what crushes this transform's shadows.
const HEJL = { black: 0.004, a: 6.2, b: 0.5, c: 1.7, d: 0.06 };
const hejlCurve = (x: number): number => (x * (HEJL.a * x + HEJL.b)) / (x * (HEJL.a * x + HEJL.c) + HEJL.d);
const HEJL_GLSL = `
vec3 pipelineToDisplay(vec3 lin) {
  vec3 x = max(vec3(0.0), lin - ${f(HEJL.black)});
  return (x * (${f(HEJL.a)} * x + ${f(HEJL.b)})) / (x * (${f(HEJL.a)} * x + ${f(HEJL.c)}) + ${f(HEJL.d)});
}`;

// ─── Khronos PBR Neutral: hue-preserving with a desaturating highlight shoulder.
const PBR = { knee: 0.76, desaturation: 0.15, toe: 0.08, toeCurve: 6.25, offset: 0.04 };
function pbrGrey(x: number): number {
  const c0 = Math.max(x, 0);
  const c = c0 - (c0 < PBR.toe ? c0 - PBR.toeCurve * c0 * c0 : PBR.offset);
  if (c < PBR.knee) return clamp01(c);
  const d = 1 - PBR.knee;
  return clamp01(1 - (d * d) / (c + d - PBR.knee));
}
const PBR_NEUTRAL_GLSL = `
vec3 pipelineToDisplay(vec3 lin) {
  vec3 c = max(lin, 0.0);
  const float startCompression = ${f(PBR.knee)};
  const float desaturation = ${f(PBR.desaturation)};
  float x = min(c.r, min(c.g, c.b));
  float offset = x < ${f(PBR.toe)} ? x - ${f(PBR.toeCurve)} * x * x : ${f(PBR.offset)};
  c -= offset;
  float peak = max(c.r, max(c.g, c.b));
  if (peak < startCompression) return linearToSrgb(c);
  float d = 1.0 - startCompression;
  float newPeak = 1.0 - d * d / (peak + d - startCompression);
  c *= newPeak / peak;
  float g = 1.0 - 1.0 / (desaturation * (peak - newPeak) + 1.0);
  return linearToSrgb(mix(c, vec3(newPeak), g));
}`;

// ─── Reinhard per channel: x/(1+x).
const REINHARD_GLSL = `
vec3 pipelineToDisplay(vec3 lin) {
  vec3 x = max(lin, 0.0);
  return linearToSrgb(x / (1.0 + x));
}`;

// ─── Extended Reinhard on luminance: hue-preserving, and reaches 1.0 at the
// white point instead of approaching it.
const REINHARD_WHITE = 4;
const reinhardLuma = (l: number): number => (l * (1 + l / (REINHARD_WHITE * REINHARD_WHITE))) / (1 + l);
const REINHARD_LUMA_GLSL = `
vec3 pipelineToDisplay(vec3 lin) {
  vec3 c = max(lin, 0.0);
  float l = max(luma(c), 1e-4);
  float ln = l * (1.0 + l / ${f(REINHARD_WHITE * REINHARD_WHITE)}) / (1.0 + l);
  return linearToSrgb(c * (ln / l));
}`;

// ─── No tone mapping: straight sRGB encode. Clips hard at display white.
const LINEAR_GLSL = `
vec3 pipelineToDisplay(vec3 lin) {
  return linearToSrgbU(lin);
}`;

export const TRANSFORMS: readonly Transform[] = [
  {
    id: "rendering.agx",
    name: "AgX",
    description: "Very wide dynamic range with smooth, hue-stable highlight roll-off; intentionally low contrast.",
    glsl: agxGlsl(null),
    grey: agxGrey(null),
  },
  {
    id: "rendering.agx-punchy",
    name: "AgX Punchy",
    description: "AgX with the 'punchy' look: extra contrast and saturation.",
    glsl: agxGlsl(PUNCHY),
    grey: agxGrey(PUNCHY),
  },
  {
    id: "rendering.agx-golden",
    name: "AgX Golden",
    description:
      "AgX with the 'golden' look: a strong golden-yellow cast that turns greys and whites yellow-olive and blues grey-green, a little desaturated.",
    glsl: agxGlsl(GOLDEN),
    grey: agxGrey(GOLDEN),
  },
  {
    id: "rendering.aces",
    name: "ACES Filmic",
    description: "Narkowicz ACES fit — strong shoulder, deep contrast, saturated. The common game/film look.",
    glsl: ACES_GLSL,
    grey: (x) => clamp01(acesCurve(Math.max(x, 0) * ACES.exposure)),
  },
  {
    id: "rendering.hable",
    name: "Hable Filmic",
    description:
      "Hable's filmic operator: filmic toe and shoulder with a true white point; more neutral mids than ACES.",
    glsl: HABLE_GLSL,
    grey: (x) => clamp01(hablePartial(Math.max(x, 0) * HABLE.exposure) / hablePartial(HABLE.white)),
  },
  {
    id: "rendering.hejl",
    name: "Hejl–Burgess-Dawson Filmic",
    description:
      "Hejl–Burgess-Dawson curve: crunchy filmic contrast that crushes the deepest shadows to black; fast and punchy.",
    glsl: HEJL_GLSL,
    grey: (x) => srgbDecode(hejlCurve(Math.max(0, x - HEJL.black))),
  },
  {
    id: "rendering.pbr-neutral",
    name: "PBR Neutral",
    description:
      "Khronos PBR Neutral: hue-preserving, colour-faithful below the knee with a gentle desaturating highlight shoulder.",
    glsl: PBR_NEUTRAL_GLSL,
    grey: pbrGrey,
  },
  {
    id: "rendering.reinhard",
    name: "Reinhard",
    description: "Classic x/(1+x) per channel. Soft and flat; nothing ever clips.",
    glsl: REINHARD_GLSL,
    grey: (x) => clamp01(Math.max(x, 0) / (1 + Math.max(x, 0))),
  },
  {
    id: "rendering.reinhard-luma",
    name: "Reinhard (Luminance)",
    description: "Extended Reinhard on luminance with a white point: hue-preserving and reaches true white.",
    glsl: REINHARD_LUMA_GLSL,
    grey: (x) => {
      const c = Math.max(x, 0);
      const l = Math.max(c, 1e-4);
      return clamp01((c * reinhardLuma(l)) / l);
    },
  },
  {
    id: "rendering.linear",
    name: "Linear (no tone map)",
    description:
      "Straight sRGB encode of the scene-linear image, with no tone curve; white balance, camera colour and exposure still apply. Highlights clip hard.",
    glsl: LINEAR_GLSL,
    grey: (x) => Math.max(x, 0),
  },
];

// ─── Mid-grey anchor (Preferences ▸ Extensions ▸ Advanced Rendering).
// "own" leaves every transform at its published brightness, and its GLSL
// unchanged. "plain" puts 18% grey where a plain sRGB encode does. "camera"
// puts it where Built-in puts it on a RAW. Only that one point lines up: the
// rest of each transform's curve differs from Built-in's camera S-curve.

export const ANCHOR_KEY = "midGreyAnchor";
export type AnchorMode = "own" | "plain" | "camera";

const MID_GREY = 0.18;
/** Built-in's display-linear 18% grey on a RAW at process version 2 and later:
 *  core rendering/baseline-tone.ts, baselineRefit(baselineTone(0.18)), about
 *  +0.96 EV. Core doesn't expose it, so it is copied here; version 1 edits sit
 *  at 0.309 (baselineTone alone). */
const BUILTIN_RAW_GREY = 0.351;
const ANCHOR_TARGETS: Record<Exclude<AnchorMode, "own">, number> = {
  plain: MID_GREY,
  camera: BUILTIN_RAW_GREY,
};

export const normalizeAnchor = (value: unknown): AnchorMode =>
  value === "plain" || value === "camera" ? value : "own";

/** The gain on `lin` that renders 18% grey at the anchor's target. */
export function anchorGain(t: Transform, mode: AnchorMode): number {
  if (mode === "own") return 1;
  const target = ANCHOR_TARGETS[mode];
  let lo = -8;
  let hi = 8;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (t.grey(MID_GREY * 2 ** mid) < target) lo = mid;
    else hi = mid;
  }
  return 2 ** ((lo + hi) / 2);
}

const ENTRY = "vec3 pipelineToDisplay(vec3 lin) {";

export function anchoredGlsl(t: Transform, mode: AnchorMode): string {
  const k = anchorGain(t, mode);
  if (Math.abs(k - 1) <= 1e-6) return t.glsl;
  return t.glsl.replace(ENTRY, `${ENTRY}\n  lin *= ${k.toFixed(6)};`);
}
