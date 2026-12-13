# Interactive UI

Interactive UI composes native components inside an Actovia assistant reply. The package owns the protocol and streaming compiler. Clients send `interactiveUI: 3` as the fallback. Capability flags opt into v4 icons, v5 chart series, v6 composition or v7 layers. Desktop and Web advertise `interactiveUILayers: true`.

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
- V4 adds `Icon name="..."` with optional `size`, `tone` and `label`. Use one of the semantic names in `MARKUP_ICON_NAMES`. The desktop renderer uses Hugeicons, and iOS uses SF Symbols. A label supplies an accessible name for a standalone icon. Leave it out when adjacent text already explains the icon.
- `BarChart` and `LineChart` accept `Point` children. In v5 they can also take up to six named `Series` containers, each with its own points. Matching point labels share an axis position. Omit missing measurements and use one unit across the chart. A chart with direct `Point` children remains valid.
- `Diagram` accepts `Rect`, `Line`, `Circle`, `Label` and `Path` children in a bounded SVG viewport.
- `Media ref="..."` resolves an opaque `mediaRef` from this turn's web search result. Images display the returned thumbnail and link to the source. Videos use the existing watch-link preview. A renderer never accepts a model-written media URL through this tag.
- Slider bindings expose local numeric values to metrics and chart points. Expressions support numbers, variables, parentheses and arithmetic. `Button action="reset"` restores the defaults for its fence. Use `actovia-ask` for answers that the assistant needs and `create_artifact` for executable applications.
- V6 adds `Details label="…"` for secondary content and `Select label="…" bind="…" default="…"` with two to eight `Choice` children. Each choice has a display label and a numeric value. The same fence can combine dropdown and slider values in metrics and chart points. Controls live within the fence and share its reset action.
- V7 adds `Toggle label="…" bind="…" default="0|1"`. A conditional `showIf="binding"` shows a content, layout or drawing node while the binding is nonzero. `Layer` groups diagram shapes in drawing order. Rectangles accept `rx`, `stroke`, `fill`, `dash` and `opacity`, and `Badge` draws a short label on the same coordinate system. Use the same binding for the annotation layer and any text legend.

### Freeform illustrations

Desktop and Web also advertise `interactiveUIIllustrations`. Use a standalone `actovia-svg` fence for static illustrations and custom diagrams. The standard SVG viewBox, paths, fills, strokes, groups and text give the model a drawing surface independent of the component catalog. A direct child `<title>` becomes the image's accessible name. The renderer checks the closed SVG and displays it in an image context. Use `actovia-ui` for local controls and create an Artifact for executable behavior.

### Markup validation

V2 through v7 accept a strict, case-sensitive subset of XML-like tags. Text goes in quoted attributes. The registry owns attribute types and child rules. The compiler validates the markup before rendering and bounds source length, element count, nesting and expression size. It validates complete tags as they arrive and checks closure and bindings on completion. Invalid completed fences render as code.

The system prompt asks the model to choose any useful composition after reviewing its evidence. Real media comes from search. Desktop and Web render chart data through the shared shadcn/Recharts components, and iOS uses Swift Charts. Banners and conceptual illustrations use layout and SVG primitives. Use an HTML/SVG/Canvas Artifact when a visual needs custom behavior. Interactive UI does not call image generation.

Compose display-only views from the same primitives. For an itinerary, pair departure and arrival stacks in a row, separate legs with dividers, and use a short status line. Check the reading order at phone width. When drawing relationships, use brief node titles and clear connector routes in a compact viewport. iOS fits the diagram to the message column and offers a larger view for detail.

The message store keeps the original text. Local control values survive appending text within the same mount and reset when history is reloaded. V1 through v6 requests still get a compatible prompt.

The iOS app runs the bundled compiler in JavaScriptCore and renders the validated tree with SwiftUI. The compiler bundle lives in the iOS repository so chat history can render offline. Refresh it whenever the markup parser, registry, or expression language changes.

```sh
bun scripts/export-interactive-ui-compiler.mjs > ../ios/Sources/ChatFeature/Interactive/InteractiveUICompiler.js
```
