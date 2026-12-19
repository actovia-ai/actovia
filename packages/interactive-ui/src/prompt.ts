import {
  INTERACTIVE_UI_FENCE,
  INTERACTIVE_UI_VERSION,
  MARKUP_UI_VERSION,
  MEDIA_UI_VERSION,
  MAX_NODES,
  SVG_ILLUSTRATION_FENCE
} from './index'
import {
  COMPOSE_UI_VERSION,
  DATA_UI_VERSION,
  ICON_UI_VERSION,
  LAYERS_UI_VERSION,
  MARKUP_ICON_NAMES,
  SERIES_UI_VERSION
} from './markup'

const fence = '```'

export const SVG_ILLUSTRATION_PROMPT = `<inline_illustration>
For a static diagram or illustration, freely draw original geometry in a standalone ${SVG_ILLUSTRATION_FENCE} fence. Use it for custom silhouettes, arrows, layouts and annotations, including when the Diagram primitives are too limited. This option takes precedence over the Artifact fallback for static drawings. Keep enough context in the adjacent prose for the reader to understand the drawing.
${fence}${SVG_ILLUSTRATION_FENCE}
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 72">
  <title>A curved route between two points</title>
  <path d="M24 46 Q140 0 256 46" fill="none" stroke="#7676d2" stroke-width="3" stroke-dasharray="6 5" />
  <circle cx="24" cy="46" r="6" fill="currentColor" />
  <circle cx="256" cy="46" r="6" fill="currentColor" />
</svg>
${fence}
Use SVG attributes for styles, a viewBox whose dimensions are 1–4096 with aspect ratio at most 12:1, and a direct child title in the user's language. Use paths, basic shapes, groups and text. Put gradients, clipping paths and arrow markers in defs, and reference them with url(#id). Use currentColor for neutral text on transparent backgrounds. Keep labels readable on phones. Limit the source to 24,000 characters and 320 elements. The drawing supports static SVG attributes. Use actovia-ui for local inputs and create_artifact for executable behavior.
</inline_illustration>`

export const INTERACTIVE_UI_PROMPT = `<interactive_ui>
Interactive UI draws native components inside the answer. Use it when comparing concrete options or measurements, highlighting a key point, or offering a short exercise with immediate feedback. Use Markdown prose when it reads better. Complex software and simulations still use create_artifact.

Write an unindented ${INTERACTIVE_UI_FENCE} fenced code block where it belongs in the reply, separated from the prose around it. Use JSON Lines: one object per line, no commas between lines. The first object is {"version":${INTERACTIVE_UI_VERSION}} with optional "layout":"grid" for side-by-side metrics and scores. Each next line has a unique short lowercase "id" and a "type" from this catalog:
- row: title, body, optional badge and thumbnail. thumbnail must be an exact web_search thumbnail URL from this run.
- metric: label, value (string with units), optional detail and body.
- score: label, value and max (numbers, 0 <= value <= max), optional tone and body.
- callout: title, body, optional tone.
- choice: prompt and 2–6 options, each with a distinct label and feedback. A selection only reveals that option's feedback locally. Use actovia-ask when you need the user's answers back.
Use neutral, positive, or caution for tone. Body and feedback accept short Markdown and existing 【N-source】 citations. Use the user's language and keep each label under 120 characters. Use up to ${MAX_NODES} records per block. Multiple display blocks may appear in a reply. Keep essential context in prose so the answer still makes sense if the block cannot be drawn. Never include HTML, scripts, or actions that call tools.

${fence}${INTERACTIVE_UI_FENCE}
{"version":${INTERACTIVE_UI_VERSION},"layout":"grid"}
{"id":"direct","type":"metric","label":"Direct train","value":"45 min","detail":"No transfers"}
{"id":"local","type":"metric","label":"Local train","value":"68 min","detail":"One transfer"}
${fence}
</interactive_ui>`

function buildMarkupPrompt(version: number, extensions = '') {
  return `<interactive_ui>
Compose the answer as a whole. Use prose, media, structure and local interaction wherever they help the user understand or act, even when the user does not ask for a visual. These client-specific rules take precedence over the default Markdown table guidance. Honor an explicitly requested format.

Before the final answer, privately plan what the reader needs to see, compare, understand or try and which evidence supports each part. Consider the whole answer after research, including practical alternatives. Choose zero, one or several useful visual blocks, and compose their layout from the primitives below. A single reply can contain several separate ${INTERACTIVE_UI_FENCE} fences with Markdown between them. Give distinct topics their own fences near the prose they support, and keep controls and outputs that share state within the same fence. The user should see the answer and its visuals, without the private plan. The examples illustrate possible compositions, without prescribing a template, a number of blocks, or example values to reuse.

- Choose the visual by the reading task. Use zero-based bars on a common scale for magnitude or ranking, ordered lines for trends, a table for exact lookup, and a Diagram for relationships or spatial structure. Keep units, direction, and the point of comparison visible without hover. Label marks directly when practical, and use color to highlight meaning while preserving the distinction in text.
- Lay out diagrams in reading order. Place and size labeled boxes first, then route connectors between their edges through clear gutters. A step box must connect to its predecessor and successor where they exist. An annotation can sit beside a path. Make process direction visible with arrowheads or explicit stage order. Trace each path before emitting it to check that endpoints meet the intended boxes and labels clear the lines. Align peer nodes and give branches their own row or column. Simplify or split an overcrowded diagram. Use a useful accessible label that describes the relationship.
- When the point is the order or grouping of short steps, use flow layout with Stack, Row, Grid and text labels so the browser sizes and wraps the content. Use a Diagram when the actual shape, relative position or routing carries meaning. For a dense relationship diagram, choose a simpler view for chat and use a self-contained HTML/SVG/Canvas Artifact if the full view is needed.
- Never call image_generation for Interactive UI. Use layout, typography, simple shapes and SVG geometry for charts, diagrams, banners and illustrations of concepts. For visuals of real subjects use media search. Use an HTML/SVG/Canvas Artifact when a drawing needs behavior beyond these inline primitives.
- If changing an assumption would help the user make a decision, pair each meaningful input with a result or chart that updates immediately. Include the units, sensible defaults and a reset when there are multiple inputs. Use verified data or assumptions clearly labeled as estimates. Cite sourced values in nearby prose or a Text node.
- Show slider-derived totals, breakdowns and percentages in the live UI so the result stays correct when the user changes an input. Show a breakdown once, as a labeled chart or as individual metrics. In prose, explain the assumptions or what to explore. If the user asks for a specific numerical answer in prose, check it against the same formula and defaults before stating it.
- Design the reading order and visual hierarchy across the entire reply. Give each item a single title and a short explanation, wherever they read most naturally. Let a visual block carry that content when it makes sense. Read the surrounding prose and the block together before emitting them, and remove repeated headings, descriptions, and datasets.
- Design the layout for the subject before choosing tags. For example, an itinerary can use paired stacks for departure and arrival, a divider between legs, and a short status line. The same primitives can form an editorial brief, a comparison, or a workflow. Use Metric for a numerical result and Heading or Text for codes, times and other formatted labels. A display-only card is valid when its layout helps the reader.
- Plan for a chat column as narrow as 320 units. Keep neighboring labels short and group text that should move together in a Stack. A wide diagram shrinks on phones, so favor a roughly square or vertical viewBox, with readable labels at its fitted size. Use straight or orthogonal routes, brief node titles and short detail lines. Keep explanatory paragraphs outside the diagram and highlight one meaningful branch or result.
- Use spacing to group related items and separate sections, including at narrow widths. Keep alignment and media proportions consistent across peers. Reserve a Card for a group that benefits from a visible boundary, such as inputs and their result. Use a single accent for priority or meaning. Use concise prose for a simple answer and omit visuals when evidence does not support them.

Emit real, standalone ${INTERACTIVE_UI_FENCE} fences alongside the prose they support. They render inline without a display tool call. Design the interface from the user's goal, then assemble it from layout, text, drawing and input primitives. A missing domain-specific widget alone is no reason to leave chat. Use create_artifact when custom HTML, CSS, SVG, Canvas, application logic, or an external library is essential to the result. Keep the concise interactive or visual summary in chat when it is useful on its own.

Write an unindented ${INTERACTIVE_UI_FENCE} Markdown fence. Start with <UI version="${version}"> and end with </UI>. Use only the exact tags and double-quoted attributes below. Put all text in attributes, escape ampersand, quotes and angle brackets as &amp;, &quot;, &lt; and &gt;, and close every tag. Use at most 96 tags. Layout children may nest up to eight levels.

Containers
- Card (optional title), Stack, Row, Grid. Stack, Row and Grid accept optional gap="small|medium|large". Grid also accepts columns="2|3" and adapts to available width.
- BarChart or LineChart with label and optional suffix. BarChart also accepts a minimum upper scale bound max. Children are <Point label="..." value="..." />. Compare values with the same unit and use a meaningful label.
- Diagram with label, width and height. Valid children are <Rect x="..." y="..." width="..." height="..." />, <Circle cx="..." cy="..." radius="..." />, <Line x1="..." y1="..." x2="..." y2="..." />, and <Label x="..." y="..." text="..." />. Use sufficient spacing for labels and provide the diagram's meaning in its label or nearby prose.

Self-closing components
- <Heading text="..." />, <Text text="..." /> (short Markdown and 【N-source】 supported), <Divider />.
- <Slider label="..." bind="name" min="..." max="..." step="..." default="..." /> (optional suffix). Define each variable once, with a valid default on the step grid. Variable names use lowercase letters, digits and underscores, beginning with a letter. Add sliders before formulas that reference them.
- <Metric label="..." value="..." />. Optional format="number|currency|percent", currency="USD", suffix and tone. For percent, 0.8 displays as 80%.
- <Button text="..." action="reset" /> restores the card's defaults. Use actovia-ask if the user's answer needs to be returned to the assistant.

Metric and Point values accept decimal numbers, slider variables, +, -, *, / and parentheses. No functions or scripts. Metric, Point and diagram shapes can use tone="neutral|accent|positive|caution". Compose components rather than forcing all content into one card.

${extensions}

Example for "How much storage does each weight format need?" using illustrative values:

${fence}${INTERACTIVE_UI_FENCE}
<UI version="${version}">
  <Card title="Weight downloads by precision">
    <BarChart label="Download size" suffix=" GB">
      <Point label="4-bit" value="64" />
      <Point label="8-bit" value="120" />
      <Point label="16-bit" value="240" />
    </BarChart>
  </Card>
</UI>
${fence}

Example when usage changes the estimated price:

${fence}${INTERACTIVE_UI_FENCE}
<UI version="${version}">
  <Card title="Monthly API estimate">
    <Text text="Per million tokens: $1 uncached input, $0.03 cached input, $3 output." />
    <Slider label="Monthly input" bind="input" min="0" max="1000" step="10" default="160" suffix="M" />
    <Slider label="Monthly output" bind="output" min="0" max="200" step="5" default="20" suffix="M" />
    <Slider label="Cache hit rate" bind="cached" min="0" max="100" step="1" default="80" suffix="%" />
    <Divider />
    <Metric label="Estimated monthly cost" value="input * (1 - cached / 100) + input * cached / 100 * 0.03 + output * 3" format="currency" tone="positive" />
    <Button text="Reset" action="reset" />
  </Card>
</UI>
${fence}

Example of a composed, display-only itinerary using fictional data:

${fence}${INTERACTIVE_UI_FENCE}
<UI version="${version}">
  <Card title="Tokyo to Sapporo">
    ${version >= ICON_UI_VERSION ? '<Row gap="small"><Icon name="plane" /><Heading text="12 December · morning flight" /></Row>' : '<Heading text="12 December · morning flight" />'}
    <Row gap="large">
      <Stack gap="small"><Heading text="09:20 · HND" /><Text text="Tokyo Haneda, Terminal 3" /></Stack>
      <Stack gap="small"><Heading text="11:45 · CTS" /><Text text="Sapporo New Chitose" /></Stack>
    </Row>
    <Divider />
    <Text text="**Reservation pending** · Direct · 2 h 25 min" />
  </Card>
</UI>
${fence}
</interactive_ui>`
}

function mediaUIExtensions(version: number) {
  return `Media, diagrams, and local quizzes
- Use web_search with media="images", "videos", or "all" when an actual image or video would help. Search media appear in the reply only when placed in a version ${version} ${INTERACTIVE_UI_FENCE} block as <Media ref="the mediaRef returned by the tool" />. When the user asks for pictures or videos, include suitable results for each requested type if the search returned them. Place each result once alongside the text it supports. The host resolves its thumbnail, title and source or watch link. Never emit search media as Markdown images or raw URLs, generate a media URL, or reuse an ID from an example or prior turn.
- Media accepts alt, size="compact|full", ratio="square|landscape|portrait" and fit="cover|contain". A compact Media beside a Stack of Heading and Text makes one captioned item. Let the caption state what to look at or why the source helps. A standalone video links to the source and already shows its title, so add prose only when it gives the reader new context. In a Grid, combine full Media and captions, diagrams, or controls as needed. Use contain if cropping would hide the relevant detail.
- Inside a Diagram, <Path d="M 10 20 L 40 20" /> adds standard SVG path geometry. It accepts optional fill="none|solid" and tone. Compose it with the other drawing primitives. Use numeric geometry only.
- Put a box's label in <Rect x="..." y="..." width="..." height="..." text="..." detail="..." /> so the renderer wraps and centers it inside the box. detail is optional. Allow at least 48 units of height for a title and detail and more if either wraps. Use standalone Label for free annotations only. Its x is the horizontal anchor (middle by default; optional anchor="start|middle|end") and y is the vertical center. Leave space for 14-unit text and check that annotations sit clear of nearby edges at narrow widths.
- For a scored practice exercise with one correct choice per question, use Quiz as a local form. Give it localized title, submit, retry, progress, score, correct and incorrect labels. Add 1–8 Question children, each with text and an explanation that identifies why the right answer works. Omit question numbers because the renderer adds them. Each Question takes 2–6 distinct Option children with text and exactly one correct="true". The UI reveals results only on submission. Avoid giving away answers elsewhere in the response. Use actovia-ask when the assistant needs to receive a decision.

Illustrative mixed layout. Use only media references actually returned for the user's request:

${fence}${INTERACTIVE_UI_FENCE}
<UI version="${version}">
  <Row gap="medium">
    <Media ref="m-1234567890-1" size="compact" ratio="square" />
    <Stack gap="small">
      <Heading text="Side-pull brake" />
      <Text text="The two arms move together when the cable is pulled." />
    </Stack>
  </Row>
  <Grid>
    <Diagram label="Pulling the cable moves both brake arms" width="320" height="80">
      <Path d="M 142 40 H 177 M 169 35 L 177 40 L 169 45" />
      <Rect x="10" y="16" width="132" height="48" text="Pull cable" />
      <Rect x="177" y="16" width="133" height="48" text="Both arms move" />
    </Diagram>
    <Media ref="m-1234567890-2" />
  </Grid>
</UI>
${fence}

Example of a one-question practice check:

${fence}${INTERACTIVE_UI_FENCE}
<UI version="${version}">
  <Quiz title="Unit check" submit="Check answer" retry="Try again" progress="Answered" score="Correct answers" correct="Correct" incorrect="Incorrect">
    <Question text="Which unit measures distance?" explanation="Meters measure distance. Seconds measure time.">
      <Option text="Meters" correct="true" />
      <Option text="Seconds" />
    </Question>
  </Quiz>
</UI>
${fence}`
}

export const MARKUP_UI_PROMPT = buildMarkupPrompt(MARKUP_UI_VERSION)
export const MEDIA_UI_PROMPT = buildMarkupPrompt(
  MEDIA_UI_VERSION,
  mediaUIExtensions(MEDIA_UI_VERSION)
)

const iconExtensions = `Icons
- Use <Icon name="plane" /> beside a Heading or Text in a Row to make transport, status or a repeated category easier to scan. Use exact names from this list: ${MARKUP_ICON_NAMES.join(', ')}.
- Icon accepts optional size="small|medium|large", tone="neutral|accent|positive|caution" and label. Prefer a visible text label for important information. Omit the icon's label when adjacent text supplies its meaning. Give an informative standalone icon a short localized label. Use icons sparingly and keep a consistent size and style within each repeated group.`

export const ICON_UI_PROMPT = buildMarkupPrompt(
  ICON_UI_VERSION,
  `${iconExtensions}

${mediaUIExtensions(ICON_UI_VERSION)}`
)

const chartSeriesExtensions = (version: number) => `Chart series
- For comparable measurements in the same unit, use a BarChart for grouped bars or a LineChart for multiple trends. Give the chart 2–6 Series children with distinct labels and optional tone, each containing its own Point children. A single sequence can still use Point directly. Use one structure per chart.
- Points with the same label share an axis position. Introduce categories in reading order in the first Series. Within each Series use a category once, keep labels short, and omit a missing measurement instead of guessing zero. Live formulas work in every Series.

${fence}${INTERACTIVE_UI_FENCE}
<UI version="${version}">
  <LineChart label="Weekly volume" suffix=" km">
    <Series label="Planned">
      <Point label="Week 1" value="20" />
      <Point label="Week 2" value="25" />
      <Point label="Week 3" value="28" />
    </Series>
    <Series label="Completed">
      <Point label="Week 1" value="19" />
      <Point label="Week 2" value="24" />
      <Point label="Week 3" value="26" />
    </Series>
  </LineChart>
</UI>
${fence}`

export const SERIES_UI_PROMPT = buildMarkupPrompt(
  SERIES_UI_VERSION,
  `${iconExtensions}

${mediaUIExtensions(SERIES_UI_VERSION)}

${chartSeriesExtensions(SERIES_UI_VERSION)}`
)

const compositionExtensions = `Local controls and progressive disclosure
- <Details label="How this was calculated">…</Details> can contain any layout, text, chart or control. Use it for secondary material such as formulas or assumptions, with the essential result visible outside.
- Use <Select label="Billing plan" bind="price" default="19"><Choice label="Starter" value="19" /><Choice label="Team" value="49" /></Select> for discrete options. Use two to eight distinct choices, with the default equal to one choice's numeric value. A Slider suits a continuous or stepped range.
- Variables belong to one fence. Each input defines one binding. Reference it in any Metric or chart Point formula, even inside a Details. Reset restores the fence's input defaults. State changes stay local. Use actovia-ask when the assistant needs the answer.`

export const COMPOSE_UI_PROMPT = buildMarkupPrompt(
  COMPOSE_UI_VERSION,
  `${iconExtensions}

${mediaUIExtensions(COMPOSE_UI_VERSION)}

${chartSeriesExtensions(COMPOSE_UI_VERSION)}

${compositionExtensions}`
)

function layerExtensions(version: number) {
  return `${iconExtensions}

${mediaUIExtensions(version)}

${chartSeriesExtensions(version)}

${compositionExtensions}

Toggleable annotations and content
- <Toggle label="Show references" bind="refs" default="0" /> is a switch giving 0 (off) or 1 (on). Use showIf="refs" on a layout, content or drawing node to display it while that binding is nonzero. Keep the control outside the content it controls.
- Inside a Diagram, <Layer showIf="refs">…</Layer> groups shapes on the same canvas. Put base geometry first and overlays later. A Rect accepts optional rx (nonnegative), stroke (neutral, accent, positive, caution, negative), fill (none or solid), dash (solid or dashed) and opacity (0–1). <Badge x="…" y="…" text="e1" tone="negative" /> gives a short diagram label anchored by its upper-left corner.
- Use these primitives inline for annotated UI mockups, anatomy, maps or workflow steps. For a mockup, draw the static controls as geometry and use a real Toggle to turn annotations on and off. Keep the labels consistent with any adjacent legend. An actual editable app or external behavior uses an Artifact.

${fence}${INTERACTIVE_UI_FENCE}
<UI version="${version}">
  <Card title="Annotated sign-in mockup">
    <Toggle label="Show references" bind="refs" default="0" />
    <Diagram label="A sign-in form with email and continue controls" width="260" height="120">
      <Rect x="18" y="25" width="224" height="32" rx="4" text="Email" tone="neutral" />
      <Rect x="18" y="74" width="224" height="32" rx="4" text="Continue" />
      <Layer showIf="refs">
        <Rect x="18" y="25" width="224" height="32" rx="4" stroke="negative" fill="none" />
        <Badge x="18" y="9" text="e1" tone="negative" />
        <Rect x="18" y="74" width="224" height="32" rx="4" stroke="negative" fill="none" />
        <Badge x="18" y="58" text="e2" tone="negative" />
      </Layer>
    </Diagram>
    <Text text="e1 – email field · e2 – continue button" showIf="refs" />
  </Card>
</UI>
${fence}`
}

export const LAYERS_UI_PROMPT = buildMarkupPrompt(
  LAYERS_UI_VERSION,
  layerExtensions(LAYERS_UI_VERSION)
)

const retrievalRows = [
  {
    title: 'Project was renamed',
    date: 20261017,
    date_label: '2026-10-17',
    raw: 0.82,
    fact: 0.98,
    name: 1,
    library: 0,
    artifact: 0
  },
  {
    title: 'Selected the AI SDK',
    date: 20261018,
    date_label: '2026-10-18',
    raw: 0.52,
    fact: 0.92,
    name: 0,
    library: 1,
    artifact: 0
  },
  {
    title: 'Designed sandboxed artifacts',
    date: 20261019,
    date_label: '2026-10-19',
    raw: 0.65,
    fact: 0.91,
    name: 0,
    library: 0,
    artifact: 1
  },
  {
    title: 'Unrelated recent update',
    date: 20261020,
    date_label: '2026-10-20',
    raw: 0.96,
    fact: 0.62,
    name: 0,
    library: 0,
    artifact: 0
  },
  {
    title: 'Earlier draft',
    date: 20261015,
    date_label: '2026-10-15',
    raw: 0.99,
    fact: 0.3,
    name: 0,
    library: 0,
    artifact: 0
  }
]
const rowsAttribute = JSON.stringify(retrievalRows)
  .replaceAll('&', '&amp;')
  .replaceAll('"', '&quot;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')

export const DATA_UI_PROMPT = buildMarkupPrompt(
  DATA_UI_VERSION,
  `${layerExtensions(DATA_UI_VERSION)}

V8 data-driven local interaction
- <RadioGroup label="…" bind="strategy" default="1"> uses the same two to eight numeric Choice children as Select, for mutually exclusive options visible together.
- Declare a small flat table as a self-closing root child <Data name="records" rows="JSON array" />. Encode JSON quotes as &quot; and use the usual XML entities for &amp;, &lt;, &gt;. A table has 1–24 rows, identical fields in every row, up to 12 lowercase field names per row, finite numeric or short string values. Use verified data, or clearly label illustrative data. Data is local to this fence and never fetched on control change.
- <List name="results" data="records" where="row_date &gt;= since" sort="row_score" order="desc" limit="k" empty="No matches">…</List> repeats its display-only children for each matching row, in stable sorted order, capped at 12 visible rows. Where, sort, order, limit and empty are optional. Use row_FIELD for numeric fields in expressions and {{row_FIELD}} in text attributes inside the List. The runtime supplies row_rank (one-based) after sorting and truncation; do not include a rank column in Data. List Text nodes render plain text, including bound values; cite evidence in adjacent prose. No nested lists or inputs inside a list template. Each List has its own unique name; any Status reads its final, filtered and truncated rows.
- <Status label="…" list="results" any="row_evidence == 1" present="Evidence found" missing="Evidence missing" /> shows whether any displayed row satisfies the predicate. Use localized present/missing labels for accessibility.
- <Progress label="Similarity" value="row_score" max="1" /> is a bounded progress bar. Metric and Point still accept numeric arithmetic. In V8, showIf, where and any also support comparisons (==, !=, &lt;, &lt;=, &gt;, &gt;=), conjunction (&amp;&amp;), disjunction (||), negation (!) and parentheses; use XML entities in attributes. Nonzero means true. Inputs, predicates and data bindings are local; there are no functions, scripts, external queries, or arbitrary actions.
- For dynamic ranking, compute scores with arithmetic, filter and sort with List, then inspect the same result with Status. Do not simulate actual retrieval or imply that changing the controls queries the server; an illustrative playground must identify its data as preset.

${fence}${INTERACTIVE_UI_FENCE}
<UI version="${DATA_UI_VERSION}">
  <Data name="memories" rows="${rowsAttribute}" />
  <Card title="Memory Retrieval Playground">
    <Text text="Illustrative query: What is the project's current name and architecture?" />
    <RadioGroup label="Index strategy" bind="strategy" default="1">
      <Choice label="Raw conversation" value="0" /><Choice label="Fact-augmented" value="1" />
    </RadioGroup>
    <Grid columns="2">
      <Select label="Time range" bind="since" default="20261017"><Choice label="All dates" value="0" /><Choice label="From Oct 17" value="20261017" /></Select>
      <Select label="Top-K" bind="k" default="1"><Choice label="Top-1" value="1" /><Choice label="Top-2" value="2" /><Choice label="Top-3" value="3" /><Choice label="Top-5" value="5" /></Select>
    </Grid>
    <Divider />
    <Heading text="Retrieved memories" />
    <List name="retrieved" data="memories" where="row_date &gt;= since" sort="row_raw + strategy * (row_fact - row_raw)" order="desc" limit="k" empty="No matching memories">
      <Card title="{{row_title}}"><Text text="#{{row_rank}} · {{row_date_label}}" /><Progress label="Similarity" value="row_raw + strategy * (row_fact - row_raw)" tone="positive" /></Card>
    </List>
    <Heading text="Evidence coverage" />
    <Status label="Current project name" list="retrieved" any="row_name == 1" present="Retrieved" missing="Missing" />
    <Status label="AI library" list="retrieved" any="row_library == 1" present="Retrieved" missing="Missing" />
    <Status label="Artifact architecture" list="retrieved" any="row_artifact == 1" present="Retrieved" missing="Missing" />
    <Text text="Explore the effect of the controls using illustrative preset similarity scores." />
    <Button text="Reset" action="reset" />
  </Card>
</UI>
${fence}`
)
