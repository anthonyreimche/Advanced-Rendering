import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { activate, deactivate } from "../src/index.ts";
import type { PipelineContribution, SafelightAPI, SettingsContribution } from "../src/index.ts";
import { ANCHOR_KEY, anchorGain, TRANSFORMS } from "../src/transforms.ts";

// Built-in's camera baseline on process version 2 and later, at 18% grey:
// core rendering/baseline-tone.ts, baselineRefit(baselineTone(0.18)).
const BUILTIN_RAW_GREY = 0.351;

const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const readme = read("README.md");
const manifest = JSON.parse(read("safelight.json")) as { name: string; description: string; license?: string };
const pkg = JSON.parse(read("package.json")) as { description: string; license?: string };

function fakeApi(values: Record<string, unknown> = {}) {
  const pipelines = new Map<string, PipelineContribution>();
  const sections: SettingsContribution[] = [];
  const listeners = new Set<(key: string, value: unknown) => void>();
  const api: SafelightAPI = {
    registerPipeline: (c) => void pipelines.set(c.id, c),
    registerSettings: (c) => void sections.push(c),
    settings: {
      get: <T,>(key: string, fallback: T) => (key in values ? (values[key] as T) : fallback),
      set: (key, value) => {
        values[key] = value;
        for (const l of listeners) l(key, value);
      },
      onChange: (cb) => {
        listeners.add(cb);
        return () => void listeners.delete(cb);
      },
    },
  };
  return { api, pipelines, sections, listeners };
}

function registered(values: Record<string, unknown> = {}) {
  const fake = fakeApi(values);
  activate(fake.api);
  deactivate();
  return [...fake.pipelines.values()];
}

const byId = (id: string) => {
  const p = registered().find((c) => c.id === id);
  assert.ok(p, id);
  return p;
};

const readmeRow = (name: string) => {
  const row = readme.split(/\r?\n/).find((l) => l.startsWith(`| **${name}** |`));
  assert.ok(row, `README row for ${name}`);
  return row;
};

const close = (actual: number, expected: number, label: string, tol = 1e-4) =>
  assert.ok(Math.abs(actual - expected) <= tol * Math.max(1, Math.abs(expected)), `${label}: ${actual} vs ${expected}`);

test("every transform owns both its baseline and its highlight roll-off", () => {
  const all = registered();
  assert.equal(all.length, 10);
  for (const p of all) {
    assert.equal(p.skipBaseCurve, true, p.id);
    assert.equal(p.skipToneShoulder, true, p.id);
  }
});

test("names and descriptions shown in the Rendering picker name no other program", () => {
  const programs = /blender|uncharted|lightroom|adobe color|darktable|ansel|capture one|photoshop/i;
  for (const p of registered()) {
    assert.doesNotMatch(`${p.name} ${p.description ?? ""}`, programs, p.name);
  }
});

test("AgX Golden says it casts greys and whites yellow-olive, not a slight warmth", () => {
  const golden = byId("rendering.agx-golden");
  for (const text of [golden.description ?? "", readmeRow("AgX Golden")]) {
    assert.match(text, /strong golden-yellow cast/i);
    assert.match(text, /olive/i);
    assert.doesNotMatch(text, /slightly desaturated film tone/i);
  }
});

test("Hejl–Burgess-Dawson is named one way and described as crushing its shadows", () => {
  const hejl = byId("rendering.hejl");
  assert.equal(hejl.name, "Hejl–Burgess-Dawson Filmic");
  const row = readmeRow("Hejl–Burgess-Dawson Filmic");
  for (const text of [hejl.description ?? "", row]) {
    assert.match(text, /Hejl–Burgess-Dawson/);
    assert.doesNotMatch(text, /lifted blacks/i);
    assert.match(text, /crush/i);
  }
});

test("Linear doesn't claim to show raw sensor data", () => {
  const linear = byId("rendering.linear");
  for (const text of [linear.description ?? "", readmeRow("Linear (no tone map)")]) {
    assert.doesNotMatch(text, /sensor data/i);
    assert.match(text, /white balance/i);
  }
});

test("the manifest and README point to Develop's bottom bar, with Preferences as the default", () => {
  const intro = readme.split("## Transforms")[0];
  for (const text of [manifest.description, intro]) {
    assert.match(text, /bottom bar/i);
    assert.match(text, /Preferences ▸ Rendering/);
    assert.match(text, /default/i);
  }
});

test("the README doesn't promise a recompile-free switch", () => {
  assert.doesNotMatch(readme, /O\(1\)|no recompile/i);
  assert.match(readme, /first time/i);
});

test("the README describes tag-driven GitHub Releases, and the licence ships", () => {
  assert.doesNotMatch(readme, /cloning the repo/i);
  assert.match(readme, /release\.yml/);
  assert.match(readme, /tag such as `v\d+\.\d+\.\d+`/);
  assert.match(readme, /GitHub Release/);
  assert.ok(existsSync(new URL("LICENSE", root)), "LICENSE file");
  assert.match(read("LICENSE"), /^MIT License/);
  assert.equal(manifest.license, "MIT");
  assert.equal(pkg.license, "MIT");
  assert.match(readme, /\[LICENSE\]\(LICENSE\)/);
});

test("the app is spelled Safelight everywhere except its repo URL", () => {
  const sources = readdirSync(new URL("src/", root)).map((f) => read(`src/${f}`));
  for (const text of [readme, manifest.description, pkg.description, ...sources]) {
    assert.doesNotMatch(text, /(?<![/\w])SafeLight\b/);
  }
});

test("the grey twins render 18% grey where each published curve puts it", () => {
  const at18 = Object.fromEntries(TRANSFORMS.map((t) => [t.id, t.grey(0.18)]));
  close(at18["rendering.agx"], 0.2146, "AgX", 5e-3);
  close(at18["rendering.aces"], 0.14004, "ACES", 1e-3);
  close(at18["rendering.hable"], 0.1284, "Hable", 2e-3);
  close(at18["rendering.pbr-neutral"], 0.14, "PBR Neutral");
  close(at18["rendering.reinhard"], 0.18 / 1.18, "Reinhard");
  close(at18["rendering.reinhard-luma"], (0.18 * (1 + 0.18 / 16)) / 1.18, "Reinhard (Luminance)");
  close(at18["rendering.linear"], 0.18, "Linear");
  for (const t of TRANSFORMS) {
    assert.ok(t.grey(0.36) > t.grey(0.18), `${t.id} rises with exposure`);
  }
});

test("the mid-grey anchor is a Preferences choice that defaults to each transform's own brightness", () => {
  const fake = fakeApi();
  activate(fake.api);
  const field = fake.sections.flatMap((s) => s.fields).find((f) => f.key === ANCHOR_KEY);
  assert.ok(field && field.type === "select", "select field");
  assert.equal(field.default, "own");
  assert.deepEqual(field.options.map((o) => o.value), ["own", "plain", "camera"]);
  for (const p of fake.pipelines.values()) {
    assert.doesNotMatch(p.glsl ?? "", /lin \*=/, p.id);
  }
  deactivate();
});

test("with the anchor on, every transform renders 18% grey at the chosen brightness", () => {
  const targets = { plain: 0.18, camera: BUILTIN_RAW_GREY } as const;
  for (const [mode, target] of Object.entries(targets)) {
    const glsl = new Map(registered({ [ANCHOR_KEY]: mode }).map((p) => [p.id, p.glsl ?? ""]));
    for (const t of TRANSFORMS) {
      const k = anchorGain(t, mode as keyof typeof targets);
      close(t.grey(0.18 * k), target, `${t.id} ${mode}`, 1e-3);
      if (Math.abs(k - 1) > 1e-6) {
        assert.ok((glsl.get(t.id) ?? "").includes(`lin *= ${k.toFixed(6)};`), t.id);
      }
    }
  }
});

test("changing the anchor re-registers every transform; deactivate stops listening", () => {
  const fake = fakeApi();
  activate(fake.api);
  fake.api.settings.set(ANCHOR_KEY, "camera");
  for (const p of fake.pipelines.values()) assert.match(p.glsl ?? "", /lin \*=/, p.id);
  deactivate();
  assert.equal(fake.listeners.size, 0);
});

test("an unknown stored anchor falls back to each transform's own brightness", () => {
  for (const p of registered({ [ANCHOR_KEY]: "bogus" })) {
    assert.doesNotMatch(p.glsl ?? "", /lin \*=/, p.id);
  }
});

const anchorField = () => {
  const fake = fakeApi();
  activate(fake.api);
  deactivate();
  const section = fake.sections.find((s) => s.fields.some((f) => f.key === ANCHOR_KEY));
  assert.ok(section, "anchor section");
  const field = section.fields.find((f) => f.key === ANCHOR_KEY);
  assert.ok(field, "anchor field");
  return { section, field };
};

const brightness = () => {
  const section = readme.split("## Brightness")[1]?.split(/\r?\n## /)[0];
  assert.ok(section, "README Brightness section");
  return section;
};

test("the Preferences section is titled with the extension's name, not its id", () => {
  assert.equal(anchorField().section.title, manifest.name);
  assert.equal(manifest.name, "Advanced Rendering");
});

test("the anchor's options are short names; the hint gives each one's meaning and the README explains it", () => {
  const { field } = anchorField();
  assert.deepEqual(field.options.map((o) => o.label), ["Off", "Plain", "Built-in RAW grey"]);
  for (const o of field.options) {
    assert.doesNotMatch(o.label, /[()]/, o.label);
    assert.ok((field.hint ?? "").includes(`${o.label}:`), `hint gives the meaning of ${o.label}`);
    assert.ok(brightness().includes(`**${o.label}**`), `README names ${o.label}`);
  }
});

test("the anchor promises only mid-grey, not a whole-photo match with Built-in", () => {
  const { field } = anchorField();
  for (const text of [field.hint ?? "", brightness(), ...field.options.map((o) => o.label)]) {
    assert.doesNotMatch(text, /like Built-in|as Built-in opens RAWs|1 to 1\.5 EV|0\.75 EV/i);
  }
  assert.match(brightness(), /only mid-grey/i);
  assert.match(brightness(), /brighter or darker/i);
});

test("at their own brightness every transform renders 18% grey darker than Built-in does on a RAW", () => {
  for (const t of TRANSFORMS) assert.ok(t.grey(0.18) < BUILTIN_RAW_GREY, t.id);
  assert.match(brightness(), /At 18% grey/);
});

test("the README says thumbnails don't follow an anchor change until the photo is edited", () => {
  assert.match(brightness(), /thumbnails/i);
  assert.match(brightness(), /edited/i);
});

test("the anchor hint is a short line under the select, not a paragraph", () => {
  const hint = anchorField().field.hint ?? "";
  const words = hint.split(/\s+/).filter(Boolean).length;
  assert.ok(words <= 40, `hint is ${words} words`);
  assert.doesNotMatch(hint, /thumbnail|only mid-grey/i, "the caveats live in the README");
});

test("the hint says what Built-in RAW grey is brighter than, as the README does", () => {
  const hint = anchorField().field.hint ?? "";
  const rawGrey = hint.split("Built-in RAW grey:")[1] ?? "";
  assert.match(rawGrey, /brighter than Plain/);
  assert.match(brightness(), /\*\*Built-in RAW grey\*\*:[^\n]*brighter than Plain/);
});
