// Advanced Rendering in the interface's language (Safelight 3.2.11, #326). It
// shows no text of its own: Safelight translates what it registers (the
// transforms' names and descriptions, Preferences ▸ Advanced Rendering) under
// the English keys in locales/. Every locale file translates every key it
// registers.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { activate, deactivate } from "../src/index.ts";
import type { PipelineContribution, SafelightAPI, SettingsContribution } from "../src/index.ts";

const root = new URL("../", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("safelight.json", root), "utf8")) as {
  name: string;
  minAppVersion: string;
  languages: { available: string[] };
};
const locale = (code: string): Record<string, string> =>
  JSON.parse(readFileSync(new URL(`locales/${code}.json`, root), "utf8"));
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

/** Every key Advanced Rendering shows: what it registers, at every anchor. */
function shownKeys(): Set<string> {
  const keys = new Set<string>([manifest.name]);
  const pipelines: PipelineContribution[] = [];
  const sections: SettingsContribution[] = [];
  let listener: ((key: string, value: unknown) => void) | undefined;
  const api: SafelightAPI = {
    registerPipeline: (c) => void pipelines.push(c),
    registerSettings: (c) => void sections.push(c),
    settings: {
      get: <T,>(_key: string, fallback: T) => fallback,
      set: () => {},
      onChange: (cb) => {
        listener = cb;
        return () => {};
      },
    },
  };
  activate(api);
  for (const field of sections.flatMap((s) => s.fields))
    for (const o of field.options) listener?.(field.key, o.value);
  deactivate();
  for (const p of pipelines) {
    keys.add(p.name);
    if (p.description) keys.add(p.description);
  }
  for (const s of sections) {
    if (s.title) keys.add(s.title);
    for (const f of s.fields) {
      keys.add(f.label);
      if (f.hint) keys.add(f.hint);
      for (const o of f.options) keys.add(o.label);
    }
  }
  return keys;
}

test("declares the languages it ships, and needs the Safelight that reads them", () => {
  const files = readdirSync(new URL("locales/", root)).map((f) => f.replace(/\.json$/, "")).sort();
  assert.deepEqual([...manifest.languages.available].sort(), files);
  assert.equal(manifest.minAppVersion, "3.2.11");
});

test("translates every key it registers, in every language, with the same placeholders", () => {
  const keys = [...shownKeys()].sort();
  for (const code of manifest.languages.available) {
    const table = locale(code);
    assert.deepEqual(keys.filter((k) => !(k in table)), [], `${code} is missing`);
    assert.deepEqual(Object.keys(table).filter((k) => !keys.includes(k)), [], `${code} has unused`);
    for (const k of keys) assert.deepEqual(placeholders(table[k]), placeholders(k), `${code} ${k}`);
  }
});

test("translates the descriptive names and keeps the transforms' own names", () => {
  const fr = locale("fr");
  assert.equal(fr["Advanced Rendering"], "Rendu avancé");
  assert.equal(fr["Linear (no tone map)"], "Linéaire (sans mappage tonal)");
  assert.equal(fr.AgX, "AgX");
  assert.equal(locale("de")["Mid-grey anchor"], "Mittelgrau-Anker");
});
