const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'
const XMLNS_NAMESPACE = 'http://www.w3.org/2000/xmlns/'

const allowedElements = new Set([
  'svg',
  'title',
  'desc',
  'defs',
  'g',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'linearGradient',
  'radialGradient',
  'stop',
  'clipPath',
  'marker'
])
const definitions = new Set([
  'linearGradient',
  'radialGradient',
  'clipPath',
  'marker'
])

const allowedAttributes = new Set([
  'id',
  'viewBox',
  'width',
  'height',
  'preserveAspectRatio',
  'x',
  'y',
  'x1',
  'x2',
  'y1',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'fx',
  'fy',
  'd',
  'points',
  'transform',
  'color',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'vector-effect',
  'opacity',
  'font-size',
  'font-family',
  'font-weight',
  'font-style',
  'text-anchor',
  'dominant-baseline',
  'alignment-baseline',
  'dx',
  'dy',
  'letter-spacing',
  'gradientUnits',
  'gradientTransform',
  'spreadMethod',
  'offset',
  'stop-color',
  'stop-opacity',
  'clip-path',
  'clip-rule',
  'clipPathUnits',
  'marker-start',
  'marker-mid',
  'marker-end',
  'markerWidth',
  'markerHeight',
  'markerUnits',
  'refX',
  'refY',
  'orient'
])

const paints = new Set(['color', 'fill', 'stroke', 'stop-color'])
const references = new Set([
  'marker-start',
  'marker-mid',
  'marker-end',
  'clip-path'
])
const localReference = /^url\(#[A-Za-z_][\w.-]*\)$/u
const solidPaint =
  /^(?:[a-z]+|#[\da-f]{3,8}|(?:rgb|rgba|hsl|hsla)\([\d\s.,%/+-]+\))$/iu

/** The drawing stays in the image context. Nothing from the XML is inserted into the page. */
export function readSvgIllustration(source: string, dark: boolean) {
  if (source.length > 24_000 || /<\?|<!(?!--)/u.test(source)) return null

  const xml = new DOMParser().parseFromString(source.trim(), 'image/svg+xml')
  const svg = xml.documentElement
  if (
    svg.localName !== 'svg' ||
    svg.namespaceURI !== SVG_NAMESPACE ||
    svg.prefix
  )
    return null

  const viewBox = svg
    .getAttribute('viewBox')
    ?.trim()
    .split(/[\s,]+/u)
    .map(Number)
  if (viewBox?.length !== 4 || viewBox.some((value) => !Number.isFinite(value)))
    return null
  const [, , width, height] = viewBox
  if (
    width < 1 ||
    height < 1 ||
    width > 4096 ||
    height > 4096 ||
    width / height > 12 ||
    height / width > 12
  )
    return null
  const title = [...svg.children]
    .find((child) => child.localName === 'title')
    ?.textContent?.trim()
  if (!title || title.length > 250) return null

  const elements = svg.querySelectorAll('*')
  if (elements.length > 320) return null
  for (const element of [svg, ...elements]) {
    if (
      element.namespaceURI !== SVG_NAMESPACE ||
      element.prefix ||
      !allowedElements.has(element.localName)
    )
      return null
    const inDefs = element.closest('defs') !== null
    if (definitions.has(element.localName) && !inDefs) return null
    for (const { name, value, namespaceURI } of element.attributes) {
      if (
        element === svg &&
        name === 'xmlns' &&
        namespaceURI === XMLNS_NAMESPACE &&
        value === SVG_NAMESPACE
      )
        continue
      if (namespaceURI || !allowedAttributes.has(name)) return null
      if (
        paints.has(name) &&
        !solidPaint.test(value) &&
        !localReference.test(value)
      )
        return null
      if (
        references.has(name) &&
        value !== 'none' &&
        (inDefs || !localReference.test(value))
      )
        return null
    }
  }

  svg.setAttribute('width', String(width))
  svg.setAttribute('height', String(height))
  svg.setAttribute('viewBox', viewBox.join(' '))
  if (!svg.hasAttribute('color'))
    svg.setAttribute('color', dark ? '#e5e5e5' : '#262626')
  svg.setAttribute('fill', svg.getAttribute('fill') ?? 'currentColor')
  return {
    title,
    width: Math.round(width),
    height: Math.round(height),
    src: `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`
  }
}
