---
name: shaders
description: Animated WebGL fills (mesh and grain gradients, noise, waves, dot grids, god rays, metaballs) for hero backgrounds, cards and banners, set with two data attributes. Read before adding a shader or animated gradient background to any element.
---

# Shaders

Any element can get an animated WebGL fill from Paper Shaders. The fill paints behind the element's children, follows its size and border radius, animates on the canvas, in Preview and on share links, and exports as `@paper-design/shaders-react` components in React code.

## How to set one

Two attributes on the element, written with `edit_document` (`insert` with `attrs`, or `update {attrs}`):

- `data-shader`: the shader name from the table below.
- `data-shader-props`: a JSON object string with only the props you change; every other prop keeps its default. Leave it out to use the defaults.

```json
{
	"op": "update",
	"id": "hero",
	"attrs": {
		"data-shader": "mesh-gradient",
		"data-shader-props": "{\"colors\":[\"#0b1026\",\"#3b2bd9\",\"#f75092\",\"#ffd1e0\"],\"speed\":0.4,\"distortion\":0.6}"
	}
}
```

Remove it with `attrs: {"data-shader": null, "data-shader-props": null}`.

## Rules

- Keep a solid `bg-*` class on the element in the shader's dominant color: it shows while the shader loads and in renderers without WebGL.
- Text on a shader must stay readable: pick dark shader colors under light text (or the reverse), keep contrast at 4.5:1 against the lightest area behind the text, and add a scrim (`bg-black/30` layer or a gradient) when the shader is busy.
- One or two shaders per screen: a hero, a feature card, a CTA banner. Never on every card, and never on small controls (buttons, chips, inputs).
- Backgrounds move slowly: `speed` 0.2 to 0.6 behind text, up to 1 for decorative panels. `speed` 0 gives a still image.
- Colors are hex strings (`#rrggbb`, or `#rrggbbaa` for transparency). Use the design's palette or token values, not the defaults, unless the defaults fit.
- The element needs a real size (height from content, padding or `h-*`/`aspect-*`); a shader on an empty, zero-height element shows nothing.
- `view_frame` shows the shader as a still frame; that is expected.

## Shaders

Common props on every shader: `speed`, `scale` (zoom, 1 = default), `rotation` (degrees), `offsetX`, `offsetY`, `fit` (`contain`, `cover`, `none`). Colors arrays take up to the listed count.

| Name                     | Look                                                         | Main props (default)                                                                                                                                        |
| ------------------------ | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mesh-gradient`          | Soft flowing multi-color gradient, the go-to hero background | `colors` (4, max 10), `distortion` 0.8, `swirl` 0.1, `grainOverlay` 0                                                                                       |
| `static-mesh-gradient`   | Still mesh gradient                                          | `colors` (4), `positions` 2, `waveX` 1, `waveY` 1, `mixing` 0.69                                                                                            |
| `static-radial-gradient` | Still radial glow with a focal point                         | `colorBack`, `colors` (3), `radius` 0.8, `focalDistance` 0.99, `falloff` 0.24                                                                               |
| `grain-gradient`         | Gradient with film grain                                     | `colorBack`, `colors` (4, max 7), `softness` 0.5, `intensity` 0.5, `noise` 0.25, `shape` (`wave`, `dots`, `truchet`, `corners`, `ripple`, `blob`, `sphere`) |
| `smoke-ring`             | Glowing smoky ring                                           | `colorBack`, `colors` (1), `radius` 0.25, `thickness` 0.65                                                                                                  |
| `neuro-noise`            | Glowing neural web lines                                     | `colorFront`, `colorMid`, `colorBack`, `brightness` 0.05, `contrast` 0.3                                                                                    |
| `dot-orbit`              | Dots orbiting in cells                                       | `colorBack`, `colors` (5), `size` 1, `spreading` 1                                                                                                          |
| `dot-grid`               | Still dot pattern                                            | `colorBack`, `colorFill`, `colorStroke`, `size` 2, `gapX` 32, `gapY` 32, `shape` (`circle`, `diamond`, `square`, `triangle`)                                |
| `simplex-noise`          | Banded color noise                                           | `colors` (5), `stepsPerColor` 2, `softness` 0                                                                                                               |
| `metaballs`              | Merging blobs                                                | `colorBack`, `colors` (5, max 8), `count` 10, `size` 0.83                                                                                                   |
| `perlin-noise`           | Two-tone organic noise                                       | `colorBack`, `colorFront`, `proportion` 0.35, `softness` 0.1                                                                                                |
| `voronoi`                | Animated cells                                               | `colors` (2, max 5), `colorGap`, `colorGlow`, `gap` 0.04, `glow` 0                                                                                          |
| `waves`                  | Still line waves                                             | `colorBack`, `colorFront`, `frequency` 0.5, `amplitude` 0.5, `spacing` 1.2                                                                                  |
| `warp`                   | Warped patterns                                              | `colors` (4), `distortion` 0.25, `swirl` 0.8, `shape` (`checks`, `stripes`, `edge`)                                                                         |
| `god-rays`               | Light rays from a point                                      | `colorBack`, `colorBloom`, `colors` (4, max 5), `density` 0.3, `intensity` 0.8, `bloom` 0.4                                                                 |
| `spiral`                 | Spiral lines                                                 | `colorBack`, `colorFront`, `density` 1, `strokeWidth` 0.5                                                                                                   |
| `swirl`                  | Twisting color bands                                         | `colorBack`, `colors` (3), `bandCount` 4, `twist` 0.1                                                                                                       |
| `dithering`              | Retro 2-color dithered shape                                 | `colorBack`, `colorFront`, `shape` (`simplex`, `warp`, `dots`, `wave`, `ripple`, `swirl`, `sphere`), `type` (`random`, `2x2`, `4x4`, `8x8`), `size` 2       |
| `pulsing-border`         | Glowing animated border inside the element                   | `colorBack`, `colors` (3, max 5), `roundness` 0.25, `thickness` 0.1, `intensity` 0.2                                                                        |
| `color-panels`           | Overlapping translucent color panels                         | `colorBack`, `colors` (7), `density` 3, `angle1` 0, `angle2` 0                                                                                              |

## Good starting points

- Dark SaaS hero: `mesh-gradient`, colors `["#0b1026","#2a1fa6","#6d28d9","#db2777"]`, `speed` 0.3, white text.
- Warm editorial banner: `grain-gradient`, `colorBack` `#1a0f0a`, colors `["#f97316","#fbbf24","#be123c"]`, `shape` `wave`, `speed` 0.4.
- Light product card: `mesh-gradient`, colors `["#eef2ff","#c7d2fe","#fbcfe8","#ffffff"]`, `distortion` 0.4, `speed` 0.2, dark text.
- Technical background: `dot-grid`, `colorBack` `#0a0a0a`, `colorFill` `#3f3f46`, `size` 1.5, `gapX` 24, `gapY` 24.
- Spotlight section: `god-rays`, `colorBack` `#020617`, `colorBloom` `#1d4ed8`, colors `["#60a5fa88","#a78bfa88"]`, `speed` 0.4.
