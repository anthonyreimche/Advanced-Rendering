# safelight-advanced-rendering

A [Safelight](https://github.com/anthonyreimche/SafeLight) extension that adds selectable display transforms (tone mappers). Pick one per photo from the display transform menu in Develop's bottom bar (Safelight 2.6.0 and later). **Preferences ▸ Rendering ▸ Default display transform** sets the default for photos that don't pick their own.

## Transforms

| Name | Description |
|---|---|
| **AgX** | Wide dynamic range, smooth hue-stable highlight roll-off, low contrast. |
| **AgX Punchy** | AgX + extra contrast and saturation. |
| **AgX Golden** | AgX + a strong golden-yellow cast: greys and whites turn yellow-olive and blues turn grey-green, a little desaturated. |
| **ACES Filmic** | Narkowicz ACES fit. Strong shoulder, deep contrast, saturated — the common game/film look. |
| **Hable Filmic** | Hable's filmic operator. Filmic toe and shoulder with a true white point; more neutral mids than ACES. |
| **Hejl–Burgess-Dawson Filmic** | Hejl–Burgess-Dawson curve. Crunchy contrast that crushes the deepest shadows to black; fast and punchy. |
| **PBR Neutral** | Khronos PBR Neutral. Hue-preserving, colour-faithful below the knee with a gentle desaturating highlight shoulder. |
| **Reinhard** | Classic x/(1+x) per channel. Soft and flat; nothing ever clips. |
| **Reinhard (Luminance)** | Extended Reinhard on luminance with a white point. Hue-preserving and reaches true white. |
| **Linear (no tone map)** | Straight sRGB encode of the scene-linear image with no tone curve. White balance, camera colour and exposure still apply. Highlights clip hard. |

Each transform is a complete profile, not a contrast curve: selecting one replaces Safelight's whole baseline look — the default RAW input S-curve **and** Safelight's default baseline contrast that the built-in transform bakes into the tone-curve LUT (Safelight 2.5.0 and later). Tone-curve edits compose on identity, starting from the transform's native rendering, and the same edit will read differently between transforms by design.

Each transform also owns its highlight roll-off (`skipToneShoulder`, honoured by Safelight 3.0.0 and later): Safelight hands it exposure-scaled scene-linear values with their full headroom instead of compressing them under 1.0 first, so AgX, ACES and the others reach the highlights they were designed for. Safelight applies it to photos on the current processing; older edits keep the core shoulder, so updating this extension never changes them. Pulling **Highlights** down still blends Safelight's recovery in, in proportion to the slider. Older cores ignore the flag and keep compressing.

Output colour management stays in Safelight: transforms return the display (sRGB) encoding, and the core converts once at the end for the selected output space (Display-P3 / Adobe RGB / ProPhoto exports with matching ICC). Transforms never handle output spaces themselves.

## Brightness

Built-in opens RAWs with a camera-style S-curve that lifts 18% grey by about 1 EV and holds the deepest shadows down. The transforms here replace that look. At 18% grey every one of them, at its own brightness, renders a RAW darker than Built-in does. Their curves differ from Built-in's everywhere else, though, so a whole photo can still come out brighter or darker than with Built-in, depending on where its tones sit. AgX and AgX Golden, for example, can render brighter.

**Preferences ▸ Extensions ▸ Advanced Rendering ▸ Mid-grey anchor** chooses where 18% grey lands under every transform:

- **Off**, the default: each transform renders at its published brightness.
- **Plain**: 18% grey renders where a plain sRGB encode puts it, which is how Built-in shows JPEGs and other non-RAW files.
- **Built-in RAW grey**: 18% grey renders where Built-in puts it on a RAW, about 1 EV brighter than Plain.

The anchor scales the light going into each transform, so switching between them keeps mid-grey where it was. Only mid-grey lines up: shadows and highlights follow each transform's own curve, so a photo can still look brighter or darker than with Built-in.

Photos that already use these transforms change with the anchor in Develop and export. Their Library and Filmstrip thumbnails keep the old brightness until the photo is edited again.

## Languages

From 1.3.0, on Safelight 3.2.11 or newer, the transforms' names and descriptions and Preferences ▸ Extensions ▸ Advanced Rendering follow Safelight's language: English, French, German, Simplified Chinese and Traditional Chinese. The translations are in `locales/`, keyed by the English text. Transforms named after their authors or standards (AgX, ACES, Hable, Reinhard, PBR Neutral) keep their names.

## Installation

Search for **Advanced Rendering** in Safelight's Extensions panel, or paste the repo URL there. Safelight installs the zip attached to the repo's latest GitHub Release.

## Development

```bash
npm install
npm run build      # → dist/index.js
npm run dev        # watch mode
npm run typecheck  # tsc --noEmit
npm test           # node:test
```

To try a change in the app, install **Developer Tools** from the Extensions store and choose this folder's parent as the dev folder. Safelight loads `dist/index.js`, so run `npm run build` after each change.

## Release

`.github/workflows/release.yml` publishes a GitHub Release when you push a tag such as `v1.2.2`. Set the same version in `safelight.json`, `package.json` and `package-lock.json`, then push the tag. The workflow builds the extension, checks that the tag matches `safelight.json` and attaches a zip of `safelight.json`, `dist/`, `locales/`, `README.md` and `LICENSE`. Safelight installs and updates from that zip.

## How it works

Safelight's WebGL renderer accepts a pluggable GLSL snippet defining:

```glsl
vec3 pipelineToDisplay(vec3 lin)
```

where `lin` is scene-linear sRGB (HDR, may exceed 1.0) and the return value is the display-encoded (piecewise sRGB) output — Safelight's display-space edits (whites/blacks, tone curve, HSL, masks) run on it, and the output colour-space conversion decodes it as sRGB. The following helpers from the develop shader are in scope: `luma(vec3)`, `linearToSrgb(vec3)`, `linearToSrgbU(vec3)`.

Each transform is registered with `api.registerPipeline()` in `activate()`. Its GLSL is compiled into Safelight's develop program, so the first time a photo uses a transform, Safelight builds a program for it. With many processing-stage extensions installed, that build can take several seconds, and export builds its own. Later picks of the same transform reuse the built program. Changing the mid-grey anchor re-registers every transform, so each one builds again on its next use.

## Credits

AgX is Troy Sobotka's view transform as shipped in Blender, with Eary Chow's punchy and golden looks; this port uses Benjamin Wrensch's polynomial fit. Hable Filmic is John Hable's filmic operator from Uncharted 2.

## Licence

MIT. See [LICENSE](LICENSE).
