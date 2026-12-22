# Interactive UI

Interactive UI composes native components inside an Actovia assistant reply. The package owns the protocol and streaming compiler. Clients send `interactiveUI: 3` as the fallback. Capability flags opt into v4 icons, v5 chart series, v6 composition, v7 layers v8 local data interaction, or v9 numeric functions. Desktop, Web and compatible iOS clients advertise `interactiveUIFunctions: true` alongside the older capability flags.

````markdown
```actovia-ui
<UI version="4">
  <Card title="Monthly API estimate">
    <Row gap="small"><Icon name="database" tone="accent" /><Heading text="Usage" /></Row>
    <Slider label="Monthly input" bind="input" min="0" max="1000" step="10" default="160" suffix="M" />
    <Slider label="Cache hit rate" bind="cached" min="0" max="100" step="1" default="80" suffix="%" />
    <Metric label="Estimated input cost" value="input * (1 - cached / 100) + input * cached / 100 * 0.03" format="currency" />
    <Button text="Reset" action="reset" />
  </Card>
</UI>
```
````

- Layout containers are `Card`, `Stack`, `Row` and `Grid`. Content primitives include `Heading`, citation-aware `Text` and `Divider`.
- V4 adds `Icon name="..."` with optional `size`, `tone` and `label`. Use one of the semantic names in `MARKUP_ICON_NAMES`. Both renderers use the bundled Hugeicons Free catalog. V4–V8 use the original semantic aliases; V9 accepts any library export name or kebab-case equivalent, with a circle fallback for unknown names. A label supplies an accessible name for a standalone icon. Leave it out when adjacent text already explains the icon.
- `BarChart` and `LineChart` accept `Point` children. In v5 they can also take up to six named `Series` containers, each with its own points. Matching point labels share an axis position. Omit missing measurements and use one unit across the chart. A chart with direct `Point` children remains valid.
- `Diagram` accepts `Rect`, `Line`, `Circle`, `Label` and `Path` children in a bounded SVG viewport.
- `Media ref="..."` resolves an opaque `mediaRef` from this turn's web search result. Images display the returned thumbnail and link to the source. Videos use the existing watch-link preview. A renderer never accepts a model-written media URL through this tag.
- Slider bindings expose local numeric values to metrics and chart points. Expressions support numbers, variables, parentheses and arithmetic. `Button action="reset"` restores the defaults for its fence. Use `actovia-ask` for answers that the assistant needs and `create_artifact` for executable applications.
- V6 adds `Details label="…"` for secondary content and `Select label="…" bind="…" default="…"` with two to eight `Choice` children. Each choice has a display label and a numeric value. The same fence can combine dropdown and slider values in metrics and chart points. Controls live within the fence and share its reset action.
- V7 adds `Toggle label="…" bind="…" default="0|1"`. A conditional `showIf="binding"` shows a content, layout or drawing node while the binding is nonzero. `Layer` groups diagram shapes in drawing order. Rectangles accept `rx`, `stroke`, `fill`, `dash` and `opacity`, and `Badge` draws a short label on the same coordinate system. Use the same binding for the annotation layer and any text legend.

- V8 adds `RadioGroup` with numeric `Choice` children, **Data**, **List**, **Status** and **Progress**. `Data` is a root-level self-closing table with a unique `name` and `rows` containing XML-escaped JSON: 1–24 flat records, identical fields, up to 12 fields per row, strings or finite numbers. `rank` is reserved. `List` references a table by `data` and names its result with `name`; optional `where`, `sort`, `order` (`asc` or `desc`, default `desc`), `limit` and `empty` configure the query. A List repeats its display-only children for up to 12 results. No nested lists or interactive controls are allowed inside the template. Use `row_field` in numeric expressions and `{{row_field}}` in text attributes; `row_rank` is the one-based rank after sorting and truncation. List text renders as plain text. `Status list="result" any="row_flag == 1" label="…" present="…" missing="…"` reports whether the final result contains matching evidence, and `Progress` accepts an arithmetic `value`, optional `max` (default 1), and `tone`. V8 `showIf`, `where` and `any` support numeric comparisons, `&&`, `||` and `!` alongside arithmetic; encode XML-reserved characters in attributes. The shared evaluator computes the same local result on every client, with no network, script execution or model requests.

- V9 adds bounded pure numeric functions `min`, `max`, `abs`, `round`, `floor`, `ceil`, and `clamp` to the local expression language. These functions are capability-negotiated.

### Freeform illustrations

Desktop and Web also advertise `interactiveUIIllustrations`. Use a standalone `actovia-svg` fence for static illustrations and custom diagrams. The standard SVG viewBox, paths, fills, strokes, groups and text give the model a drawing surface independent of the component catalog. A direct child `<title>` becomes the image's accessible name. The renderer checks the closed SVG and displays it in an image context. Use `actovia-ui` for local controls and create an Artifact for executable behavior.

### Markup validation

V2 through v9 accept a strict, case-sensitive subset of XML-like tags. Text goes in quoted attributes. The registry owns attribute types and child rules. The compiler validates the markup before rendering and bounds source length, element count, nesting and expression size. It validates complete tags as they arrive and checks closure and bindings on completion. Invalid completed fences render as code.

The system prompt asks the model to choose any useful composition after reviewing its evidence. Real media comes from search. Desktop and Web render chart data through the shared shadcn/Recharts components, and iOS uses Swift Charts. Banners and conceptual illustrations use layout and SVG primitives. Use an HTML/SVG/Canvas Artifact when a visual needs custom behavior. Interactive UI does not call image generation.

Compose display-only views from the same primitives. For an itinerary, pair departure and arrival stacks in a row, separate legs with dividers, and use a short status line. Check the reading order at phone width. When drawing relationships, use brief node titles and clear connector routes in a compact viewport. The renderers fit compact diagrams at their logical size, with a 560-unit upper width and a fixed semantic palette in each appearance.

The message store keeps the original text. The SSE writer compiles complete tags incrementally and attaches a JSON-compatible component tree to each matching fence. Clients use that tree for live messages and fall back to their local compiler for older servers and history. Stable tag identities and local bindings survive appended text and changing conditional siblings. Values reset when history is reloaded. V1 through v8 requests still get a compatible prompt.

The iOS app renders the validated tree with SwiftUI and uses the bundled JavaScriptCore compiler for local fallback and query resolution. The compiler bundle lives in the iOS repository so chat history can render offline. Refresh it whenever the markup parser, registry, or expression language changes.

```sh
bun scripts/export-interactive-ui-compiler.mjs > ../ios/Sources/ChatFeature/Interactive/InteractiveUICompiler.js
```

The full icon catalog shares the exact geometry and MIT license of the installed Hugeicons Free package. The desktop loads the indexed catalog lazily for expanded names; iOS memory-maps it and decodes individual glyphs. Regenerate both copies after upgrading the package:

```sh
bun scripts/export-interactive-ui-icons.mjs > src/renderer/assets/icons/interactive-hugeicons.catalog
cp src/renderer/assets/icons/interactive-hugeicons.catalog ../ios/Sources/ChatFeature/Interactive/InteractiveHugeicons.catalog
```
