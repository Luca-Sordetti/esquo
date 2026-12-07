# Shaders plan

Animated WebGL fills on any layer, live on the canvas, powered by Paper Shaders (`@paper-design/shaders`, Apache-2.0).

## Document model

- A fill is two attributes on any element: `data-shader="mesh-gradient"` and `data-shader-props` (JSON: colors, speed, scale, distortion…, as Paper's uniforms). No new op or node kind: `update {attrs}`, instance overrides, undo, sync, checkpoints and code export all work as they do for other attributes.
- The shader paints behind the element's children (an absolutely positioned `<canvas>` inserted as the first child, `pointer-events-none`, the element gets `relative isolate` if it has no position). The element keeps its classes, so a `bg-*` color stays as the fallback.
- One shared runtime module (`src/canvas/shaders.ts`) mounts and unmounts `ShaderMount` for every `[data-shader]` element of a document, reacting to attribute changes.

## Rendering surfaces

| Surface | Behaviour |
| --- | --- |
| Canvas frames (live iframes) | Animated, through the shared runtime. |
| Tiles, sprite layer, home cards | A still frame (one render to an image), since they are thumbnails. |
| Capture (`view_frame`, PNG, JPG, PDF, SVG, store shots) | Freeze at a fixed time, read pixels (`preserveDrawingBuffer`) and swap the canvas for an `<img>` before `toSvg`; SVG export embeds it as `<image>`. |
| Video export | Static in v1 (one capture per screen); animated shaders in video come later. |
| Preview, share, View on phone | Animated: a bundled `shaders.js` (same module, built once) served next to `tailwind.js` and uploaded with shares. |
| Code export | React: `@paper-design/shaders-react` components. HTML: a module script importing `@paper-design/shaders`. Vue: the vanilla `ShaderMount` in `onMounted`. |

## Risks to settle first (phase 1 spike, in the real WKWebView)

1. **Blur.** A WebGL canvas is a composited layer. The canvas notes say a GPU scroll layer or a running animation inside the scaled world makes WebKit scale every frame as a bitmap. Measure with lossless window captures: one shader frame next to text frames, at 50%, 100% and 200% zoom, idle and while panning.
2. **WebGL context limit.** WebKit keeps about 16 live contexts and drops the oldest. Budget: at most 8 animated shaders (closest to the viewport center), the rest show their still frame.
3. **Cost.** Shaders render every animation frame; pause them while zooming or panning, when the frame is off screen, and when the window is hidden.

If the blur check fails, fallback options (decided after the spike): animate only the selected or hovered frame, or draw shaders as frequently refreshed images instead of live canvases.

## Editing

- Inspect tab › Fill: a Shader row with a preset gallery (8 to 10 tuned presets from Paper's catalog: mesh gradient, grain gradient, waves, perlin noise, dot grid, metaballs, god rays, warp, swirl, neuro noise), then each preset's controls: colors (existing swatch picker), speed, scale and the shader's own sliders, plus Remove.
- Agent: a `skills/shaders` skill listing each shader, its props and good defaults, and a line in the skill index. The agent writes the two attributes with `edit_document`; `view_frame` shows the frozen frame.

## Phases

1. Spike: runtime module, one shader in a frame, blur and context checks in WKWebView. Stop here and report if blur fails.
2. Runtime everywhere: frames with the context budget and pausing, tiles and captures (still frames), preview and share script.
3. Inspect UI and presets, French strings, command palette entry.
4. Agent skill, code export (React, HTML, Vue), docs (`AGENTS.md`, roadmap, README).
