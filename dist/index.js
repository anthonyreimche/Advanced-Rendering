const $ = [0.2126, 0.7152, 0.0722], t = (e) => Number.isInteger(e) ? e.toFixed(1) : String(e), _ = (e) => `vec3(${e.map(t).join(", ")})`, g = (e) => Math.min(Math.max(e, 0), 1), S = (e, n) => e[0] * n[0] + e[1] * n[1] + e[2] * n[2], p = (e, n) => [n(e[0], 0), n(e[1], 1), n(e[2], 2)], F = (e) => e <= 0.04045 ? e / 12.92 : Math.pow((e + 0.055) / 1.055, 2.4), N = [
  0.842479062253094,
  0.0423282422610123,
  0.0423756549057051,
  0.0784335999999992,
  0.878468636469772,
  0.0784336,
  0.0792237451477643,
  0.0791661274605434,
  0.879142973793104
], B = [
  1.19687900512017,
  -0.0528968517574562,
  -0.0529716355144438,
  -0.0980208811401368,
  1.15190312990417,
  -0.0980434501171241,
  -0.0990297440797205,
  -0.0989611768448433,
  1.15107367264116
], x = -12.47393, A = 4.026069, P = [15.5, -40.14, 31.96, -6.868, 0.4298, 0.1191, -232e-5], H = 2.2, E = { slope: [1, 1, 1], power: 1.35, saturation: 1.4 }, M = { slope: [1, 0.9, 0.5], power: 0.8, saturation: 0.8 }, T = (e) => `mat3(
    ${[0, 3, 6].map((n) => e.slice(n, n + 3).map(t).join(", ")).join(`,
    `)})`, G = (e, n) => p(n, (a, o) => e[o] * n[0] + e[3 + o] * n[1] + e[6 + o] * n[2]);
function O(e) {
  const [n, a, o, i, l, u, X] = P, m = e * e, f = m * m;
  return n * f * m + a * f * e + o * f + i * m * e + l * m + u * e + X;
}
function w(e) {
  const n = ["x4 * x2", "x4 * x", "x4", "x2 * x", "x2", "x", ""], a = P.map((i, l) => {
    const u = n[l] ? `${t(Math.abs(i))} * ${n[l]}` : t(Math.abs(i));
    return l === 0 ? `${i < 0 ? "-" : ""}${u}` : `${i < 0 ? "-" : "+"} ${u}`;
  }).join(" "), o = e ? `
  float lw = dot(v, ${_($)});
  v = pow(max(v * ${_(e.slope)}, 0.0), vec3(${t(e.power)}));
  v = lw + ${t(e.saturation)} * (v - lw);` : "";
  return `
vec3 agxContrast(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return ${a};
}
vec3 pipelineToDisplay(vec3 lin) {
  const mat3 agx_mat = ${T(N)};
  const mat3 agx_mat_inv = ${T(B)};
  const float min_ev = ${t(x)};
  const float max_ev = ${t(A)};
  vec3 v = agx_mat * max(lin, 0.0);
  v = clamp(log2(max(v, vec3(1e-10))), min_ev, max_ev);
  v = (v - min_ev) / (max_ev - min_ev);
  v = agxContrast(v);${o}
  v = agx_mat_inv * v;
  return linearToSrgb(pow(max(v, vec3(0.0)), vec3(${t(H)})));
}`;
}
function b(e) {
  return (n) => {
    const a = Math.max(n, 0);
    let o = G(N, [a, a, a]);
    if (o = p(o, (i) => {
      const l = Math.min(Math.max(Math.log2(Math.max(i, 1e-10)), x), A);
      return O((l - x) / (A - x));
    }), e) {
      const i = S(o, $);
      o = p(o, (l, u) => Math.pow(Math.max(l * e.slope[u], 0), e.power)), o = p(o, (l) => i + e.saturation * (l - i));
    }
    return o = G(B, o), S(p(o, (i) => g(Math.pow(Math.max(i, 0), H))), $);
  };
}
const s = { exposure: 0.6, a: 2.51, b: 0.03, c: 2.43, d: 0.59, e: 0.14 }, j = (e) => e * (s.a * e + s.b) / (e * (s.c * e + s.d) + s.e), U = `
vec3 pipelineToDisplay(vec3 lin) {
  vec3 x = max(lin, 0.0) * ${t(s.exposure)};
  return linearToSrgb((x * (${t(s.a)} * x + ${t(s.b)})) / (x * (${t(s.c)} * x + ${t(s.d)}) + ${t(s.e)}));
}`, r = { a: 0.15, b: 0.5, c: 0.1, d: 0.2, e: 0.02, f: 0.3, exposure: 2, white: 11.2 }, R = (e) => (e * (r.a * e + r.c * r.b) + r.d * r.e) / (e * (r.a * e + r.b) + r.d * r.f) - r.e / r.f, W = `
vec3 hablePartial(vec3 x) {
  const float A = ${t(r.a)}; const float B = ${t(r.b)}; const float C = ${t(r.c)};
  const float D = ${t(r.d)}; const float E = ${t(r.e)}; const float F = ${t(r.f)};
  return ((x * (A * x + C * B) + D * E) / (x * (A * x + B) + D * F)) - E / F;
}
vec3 pipelineToDisplay(vec3 lin) {
  vec3 x = max(lin, 0.0) * ${t(r.exposure)};
  vec3 whiteScale = vec3(1.0) / hablePartial(vec3(${t(r.white)}));
  return linearToSrgb(hablePartial(x) * whiteScale);
}`, c = { black: 4e-3, a: 6.2, b: 0.5, c: 1.7, d: 0.06 }, Y = (e) => e * (c.a * e + c.b) / (e * (c.a * e + c.c) + c.d), V = `
vec3 pipelineToDisplay(vec3 lin) {
  vec3 x = max(vec3(0.0), lin - ${t(c.black)});
  return (x * (${t(c.a)} * x + ${t(c.b)})) / (x * (${t(c.a)} * x + ${t(c.c)}) + ${t(c.d)});
}`, h = { knee: 0.76, desaturation: 0.15, toe: 0.08, toeCurve: 6.25, offset: 0.04 };
function J(e) {
  const n = Math.max(e, 0), a = n - (n < h.toe ? n - h.toeCurve * n * n : h.offset);
  if (a < h.knee) return g(a);
  const o = 1 - h.knee;
  return g(1 - o * o / (a + o - h.knee));
}
const z = `
vec3 pipelineToDisplay(vec3 lin) {
  vec3 c = max(lin, 0.0);
  const float startCompression = ${t(h.knee)};
  const float desaturation = ${t(h.desaturation)};
  float x = min(c.r, min(c.g, c.b));
  float offset = x < ${t(h.toe)} ? x - ${t(h.toeCurve)} * x * x : ${t(h.offset)};
  c -= offset;
  float peak = max(c.r, max(c.g, c.b));
  if (peak < startCompression) return linearToSrgb(c);
  float d = 1.0 - startCompression;
  float newPeak = 1.0 - d * d / (peak + d - startCompression);
  c *= newPeak / peak;
  float g = 1.0 - 1.0 / (desaturation * (peak - newPeak) + 1.0);
  return linearToSrgb(mix(c, vec3(newPeak), g));
}`, K = `
vec3 pipelineToDisplay(vec3 lin) {
  vec3 x = max(lin, 0.0);
  return linearToSrgb(x / (1.0 + x));
}`, v = 4, q = (e) => e * (1 + e / (v * v)) / (1 + e), Q = `
vec3 pipelineToDisplay(vec3 lin) {
  vec3 c = max(lin, 0.0);
  float l = max(luma(c), 1e-4);
  float ln = l * (1.0 + l / ${t(v * v)}) / (1.0 + l);
  return linearToSrgb(c * (ln / l));
}`, Z = `
vec3 pipelineToDisplay(vec3 lin) {
  return linearToSrgbU(lin);
}`, ee = [
  {
    id: "rendering.agx",
    name: "AgX",
    description: "Very wide dynamic range with smooth, hue-stable highlight roll-off; intentionally low contrast.",
    glsl: w(null),
    grey: b(null)
  },
  {
    id: "rendering.agx-punchy",
    name: "AgX Punchy",
    description: "AgX with the 'punchy' look: extra contrast and saturation.",
    glsl: w(E),
    grey: b(E)
  },
  {
    id: "rendering.agx-golden",
    name: "AgX Golden",
    description: "AgX with the 'golden' look: a strong golden-yellow cast that turns greys and whites yellow-olive and blues grey-green, a little desaturated.",
    glsl: w(M),
    grey: b(M)
  },
  {
    id: "rendering.aces",
    name: "ACES Filmic",
    description: "Narkowicz ACES fit — strong shoulder, deep contrast, saturated. The common game/film look.",
    glsl: U,
    grey: (e) => g(j(Math.max(e, 0) * s.exposure))
  },
  {
    id: "rendering.hable",
    name: "Hable Filmic",
    description: "Hable's filmic operator: filmic toe and shoulder with a true white point; more neutral mids than ACES.",
    glsl: W,
    grey: (e) => g(R(Math.max(e, 0) * r.exposure) / R(r.white))
  },
  {
    id: "rendering.hejl",
    name: "Hejl–Burgess-Dawson Filmic",
    description: "Hejl–Burgess-Dawson curve: crunchy filmic contrast that crushes the deepest shadows to black; fast and punchy.",
    glsl: V,
    grey: (e) => F(Y(Math.max(0, e - c.black)))
  },
  {
    id: "rendering.pbr-neutral",
    name: "PBR Neutral",
    description: "Khronos PBR Neutral: hue-preserving, colour-faithful below the knee with a gentle desaturating highlight shoulder.",
    glsl: z,
    grey: J
  },
  {
    id: "rendering.reinhard",
    name: "Reinhard",
    description: "Classic x/(1+x) per channel. Soft and flat; nothing ever clips.",
    glsl: K,
    grey: (e) => g(Math.max(e, 0) / (1 + Math.max(e, 0)))
  },
  {
    id: "rendering.reinhard-luma",
    name: "Reinhard (Luminance)",
    description: "Extended Reinhard on luminance with a white point: hue-preserving and reaches true white.",
    glsl: Q,
    grey: (e) => {
      const n = Math.max(e, 0), a = Math.max(n, 1e-4);
      return g(n * q(a) / a);
    }
  },
  {
    id: "rendering.linear",
    name: "Linear (no tone map)",
    description: "Straight sRGB encode of the scene-linear image, with no tone curve; white balance, camera colour and exposure still apply. Highlights clip hard.",
    glsl: Z,
    grey: (e) => Math.max(e, 0)
  }
], y = "midGreyAnchor", I = 0.18, ne = 0.351, te = {
  plain: I,
  camera: ne
}, C = (e) => e === "plain" || e === "camera" ? e : "own";
function ae(e, n) {
  if (n === "own") return 1;
  const a = te[n];
  let o = -8, i = 8;
  for (let l = 0; l < 80; l++) {
    const u = (o + i) / 2;
    e.grey(I * 2 ** u) < a ? o = u : i = u;
  }
  return 2 ** ((o + i) / 2);
}
const L = "vec3 pipelineToDisplay(vec3 lin) {";
function oe(e, n) {
  const a = ae(e, n);
  return Math.abs(a - 1) <= 1e-6 ? e.glsl : e.glsl.replace(L, `${L}
  lin *= ${a.toFixed(6)};`);
}
const re = "Advanced Rendering", k = {
  key: y,
  label: "Mid-grey anchor",
  hint: "Where 18% grey lands under these transforms. Off: each transform's own brightness. Plain: where a plain sRGB encode puts it, as Built-in shows JPEGs. Built-in RAW grey: where Built-in puts it on a RAW, about 1 EV brighter than Plain.",
  type: "select",
  default: "own",
  options: [
    { value: "own", label: "Off" },
    { value: "plain", label: "Plain" },
    { value: "camera", label: "Built-in RAW grey" }
  ]
};
let d = null;
function D(e, n) {
  for (const a of ee)
    e.registerPipeline({
      id: a.id,
      name: a.name,
      description: a.description,
      glsl: oe(a, n),
      skipBaseCurve: !0,
      skipToneShoulder: !0
    });
}
function ie(e) {
  d == null || d(), e.registerSettings({ title: re, fields: [k] }), D(e, C(e.settings.get(y, k.default))), d = e.settings.onChange((n, a) => {
    n === y && D(e, C(a));
  });
}
function le() {
  d == null || d(), d = null;
}
export {
  ie as activate,
  le as deactivate
};
//# sourceMappingURL=index.js.map
