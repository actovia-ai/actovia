# Interactive UI

Interactive UI composes native components inside an Actovia assistant reply. The package owns the protocol and streaming compiler. Desktop, Web, and iOS send `interactiveUI: 3` with `interactiveUIIcons: true` and `interactiveUIChartSeries: true`. The host uses the flags it recognizes to select v4 for icons or v5 for chart series. The v3 request remains the fallback.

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

V2 through v5 accept a strict, case-sensitive subset of XML-like tags. Text goes in quoted attributes. The registry owns attribute types and child rules. Raw markup never enters a renderer. The compiler bounds source length, element count, nesting and expression size. It validates complete tags as they arrive and checks closure and bindings on completion. Invalid completed fences render as code.

The system prompt asks the model to choose any useful composition after reviewing its evidence. Real media comes from search. Desktop and Web render chart data through the shared shadcn/Recharts components, and iOS uses Swift Charts. Banners and conceptual illustrations use layout and SVG primitives. Use an HTML/SVG/Canvas Artifact when a visual needs custom behavior. Interactive UI does not call image generation.

Compose display-only views from the same primitives. For an itinerary, pair departure and arrival stacks in a row, separate legs with dividers, and use a short status line. Check the reading order at phone width. When drawing relationships, use brief node titles and clear connector routes in a compact viewport. iOS fits the diagram to the message column and offers a larger view for detail.

The message store keeps the original text. Local control values survive appending text within the same mount and reset when history is reloaded. V1 through v4 requests still get a compatible prompt.

The iOS app runs the bundled compiler in JavaScriptCore and renders the validated tree with SwiftUI. The compiler bundle lives in the iOS repository so chat history can render offline. Refresh it whenever the markup parser, registry, or expression language changes.

```sh
bun scripts/export-interactive-ui-compiler.mjs > ../ios/Sources/ChatFeature/Interactive/InteractiveUICompiler.js
```
