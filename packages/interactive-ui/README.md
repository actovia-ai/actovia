# Interactive UI

Interactive UI composes native components inside an Actovia assistant reply. The package owns the protocol and streaming compiler. Desktop, Web, and iOS advertise `interactiveUI: 3` with the Chat request.

````markdown
```actovia-ui
<UI version="3">
  <Card title="Monthly API estimate">
    <Slider label="Monthly input" bind="input" min="0" max="1000" step="10" default="160" suffix="M" />
    <Slider label="Cache hit rate" bind="cached" min="0" max="100" step="1" default="80" suffix="%" />
    <Metric label="Estimated input cost" value="input * (1 - cached / 100) + input * cached / 100 * 0.03" format="currency" />
    <Button text="Reset" action="reset" />
  </Card>
</UI>
```
````

- Layout containers are `Card`, `Stack`, `Row` and `Grid`. Content primitives include `Heading`, citation-aware `Text` and `Divider`.
- `BarChart` and `LineChart` accept `Point` children. `Diagram` accepts `Rect`, `Line`, `Circle`, `Label` and `Path` children in a bounded SVG viewport.
- `Media ref="..."` resolves an opaque `mediaRef` from this turn's web search result. Images display the returned thumbnail and link to the source. Videos use the existing watch-link preview. A renderer never accepts a model-written media URL through this tag.
- Slider bindings expose local numeric values to metrics and chart points. Expressions support numbers, variables, parentheses and arithmetic. `Button action="reset"` restores the defaults for its fence. Use `actovia-ask` for answers that the assistant needs and `create_artifact` for executable applications.

V2 and v3 accept a strict, case-sensitive subset of XML-like tags. Text goes in quoted attributes. The registry owns attribute types and child rules. Raw markup never enters a renderer. The compiler bounds source length, element count, nesting and expression size. It validates complete tags as they arrive and checks closure and bindings on completion. Invalid completed fences render as code.

The system prompt asks the model to choose any useful composition after reviewing its evidence. Real media comes from search, and charts, banners and conceptual illustrations use layout and SVG primitives. Use an HTML/SVG/Canvas Artifact when a visual needs custom behavior. Interactive UI does not call image generation.

Compose display-only views from the same primitives. For an itinerary, pair departure and arrival stacks in a row, separate legs with dividers, and use a short status line. Check the reading order at phone width. When drawing relationships, use brief node titles and clear connector routes in a compact viewport. iOS fits the diagram to the message column and offers a larger view for detail.

The message store keeps the original text. Local control values survive appending text within the same mount and reset when history is reloaded. V1 and v2 requests still get a compatible prompt.

The iOS app runs the bundled compiler in JavaScriptCore and renders the validated tree with SwiftUI. The compiler bundle lives in the iOS repository so chat history can render offline. Refresh it whenever the markup parser, registry, or expression language changes.

```sh
bun scripts/export-interactive-ui-compiler.mjs > ../ios/Sources/ChatFeature/Interactive/InteractiveUICompiler.js
```
