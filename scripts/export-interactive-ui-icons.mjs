import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

import * as hugeicons from '@hugeicons/core-free-icons'

const require = createRequire(import.meta.url)
const packageRoot = dirname(
  dirname(dirname(require.resolve('@hugeicons/core-free-icons')))
)
const { version } = JSON.parse(
  await readFile(join(packageRoot, 'package.json'), 'utf8')
)
const license = await readFile(join(packageRoot, 'LICENSE.md'), 'utf8')

const aliases = {
  plane: 'AirplaneIcon',
  train: 'Train01Icon',
  hotel: 'HotelIcon',
  'map-pin': 'Location01Icon',
  calendar: 'Calendar03Icon',
  clock: 'Clock01Icon',
  globe: 'Globe02Icon',
  check: 'CheckmarkCircle02Icon',
  alert: 'Alert02Icon',
  info: 'InformationCircleIcon',
  'arrow-left': 'ArrowLeft01Icon',
  'arrow-right': 'ArrowRight01Icon',
  'external-link': 'ArrowUpRight01Icon',
  download: 'Download01Icon',
  link: 'Link01Icon',
  mail: 'Mail01Icon',
  database: 'Database01Icon',
  chart: 'ChartBarLineIcon',
  code: 'CodeIcon',
  book: 'BookOpen01Icon',
  wallet: 'Wallet01Icon',
  user: 'UserIcon'
}

// The header indexes the UTF-8, ASCII geometry below it. Decode only the icon
// being displayed. Alias exports share the same serialized glyph.
const names = Object.create(null)
const glyphs = new Map()
const chunks = []
let offset = 0
for (const [name, glyph] of Object.entries(hugeicons)) {
  if (!Array.isArray(glyph)) continue
  let entry = glyphs.get(glyph)
  if (!entry) {
    const data = JSON.stringify(glyph)
    if (Buffer.byteLength(data) !== data.length)
      throw new Error(`Non-ASCII icon geometry: ${name}`)
    entry = [offset, data.length]
    glyphs.set(glyph, entry)
    chunks.push(data)
    offset += data.length
  }
  names[name] = entry
}
for (const [alias, name] of Object.entries(aliases)) {
  if (!names[name]) throw new Error(`Missing Hugeicons alias: ${name}`)
  names[alias] = names[name]
}
process.stdout.write(
  JSON.stringify({ version, license, names }) + '\n' + chunks.join('')
)
