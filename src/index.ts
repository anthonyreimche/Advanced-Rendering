// Advanced Rendering — Safelight extension
// Registers selectable display transforms (tone mappers). Develop's bottom bar
// picks one per photo (Safelight 2.6.0 and later); Preferences ▸ Rendering sets
// the default. The transforms themselves live in transforms.ts.
//
// skipBaseCurve: true → the transform IS the profile. Safelight drops both
// halves of its default baseline look: the RAW camera-matching S-curve at the
// input (the transform receives true scene-linear data) and the default
// baseline contrast in the tone-curve LUT (user curves compose on identity).
// Cores before 2.5.0 only gated the input S-curve, so the baseline contrast
// stacked on top of these transforms there — hence minAppVersion.
//
// skipToneShoulder: true → each transform also owns its highlight roll-off.
// Safelight 3.0.0 and later skip the core filmic shoulder for it, so the
// transform receives exposure-scaled scene-linear values with their full
// headroom instead of everything squeezed under 1.0 (which AgX rendered no
// brighter than about 0.8). It applies to photos on the current processing
// (process version 2); older edits keep the core shoulder, so this update
// never changes them. Pulling Highlights down still blends the core
// recovery in, in proportion to the slider. Older cores ignore the flag.
//
// Output colour management stays in the core: it converts the returned sRGB
// display encoding once, at the very end, for the selected output space
// (Display-P3 / Adobe RGB / ProPhoto exports + matching ICC). Transforms must
// NOT bake their own output-space handling in.

import { ANCHOR_KEY, anchoredGlsl, normalizeAnchor, TRANSFORMS, type AnchorMode } from "./transforms.ts";

// ─── Minimal Safelight API types (all present in 2.5.0) ──────────────────────

export interface PipelineContribution {
  id: string;
  name: string;
  description?: string;
  /** GLSL defining vec3 pipelineToDisplay(vec3 lin). Omit for the built-in. */
  glsl?: string;
  /** The transform replaces Safelight's whole baseline look (see header). */
  skipBaseCurve?: boolean;
  /** The transform also owns its highlight roll-off: the core's filmic shoulder
   *  doesn't squeeze the scene under 1.0 first (see header). */
  skipToneShoulder?: boolean;
}

export interface SelectSettingsField {
  key: string;
  label: string;
  hint?: string;
  type: "select";
  default: string;
  options: { value: string; label: string }[];
}

export interface SettingsContribution {
  title?: string;
  fields: SelectSettingsField[];
}

export interface SafelightAPI {
  /** Re-registering an id replaces that transform. */
  registerPipeline(c: PipelineContribution): void;
  registerSettings(c: SettingsContribution): void;
  settings: {
    get<T>(key: string, fallback: T): T;
    set(key: string, value: unknown): void;
    onChange(cb: (key: string, value: unknown) => void): () => void;
  };
}

const SETTINGS_TITLE = "Advanced Rendering";

const ANCHOR_FIELD: SelectSettingsField = {
  key: ANCHOR_KEY,
  label: "Mid-grey anchor",
  hint:
    "Where 18% grey lands under these transforms. Off: each transform's own brightness. Plain: where a plain sRGB encode puts it, as Built-in shows JPEGs. Built-in RAW grey: where Built-in puts it on a RAW, about 1 EV brighter than Plain.",
  type: "select",
  default: "own",
  options: [
    { value: "own", label: "Off" },
    { value: "plain", label: "Plain" },
    { value: "camera", label: "Built-in RAW grey" },
  ],
};

let stopListening: (() => void) | null = null;

function registerTransforms(api: SafelightAPI, mode: AnchorMode): void {
  for (const t of TRANSFORMS) {
    api.registerPipeline({
      id: t.id,
      name: t.name,
      description: t.description,
      glsl: anchoredGlsl(t, mode),
      skipBaseCurve: true,
      skipToneShoulder: true,
    });
  }
}

export function activate(api: SafelightAPI): void {
  stopListening?.();
  api.registerSettings({ title: SETTINGS_TITLE, fields: [ANCHOR_FIELD] });
  registerTransforms(api, normalizeAnchor(api.settings.get<unknown>(ANCHOR_KEY, ANCHOR_FIELD.default)));
  stopListening = api.settings.onChange((key, value) => {
    if (key === ANCHOR_KEY) registerTransforms(api, normalizeAnchor(value));
  });
}

// Safelight sweeps the registered pipelines and settings section on unload.
export function deactivate(): void {
  stopListening?.();
  stopListening = null;
}
