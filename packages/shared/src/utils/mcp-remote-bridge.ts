/** The bridge package name on npm. */
const MCP_REMOTE_PKG = 'mcp-remote'

/** Node package runners that invoke an npm package by name. */
const PACKAGE_RUNNERS = new Set(['npx', 'bunx', 'pnpm', 'yarn'])

/** Flags `npx`/`bunx` accept before the package name (we skip, not drop). */
const RUNNER_FLAGS = new Set([
  '-y',
  '--yes',
  '-q',
  '--quiet',
  // `pnpm dlx mcp-remote …`, `yarn dlx mcp-remote …`
  'dlx',
  // `pnpm exec …`
  'exec'
])

function baseName(command: string): string {
  // `/opt/homebrew/bin/npx` → `npx`; `npx.cmd` → `npx`.
  const last = command.trim().split(/[\\/]/u).pop() ?? command.trim()
  return last.replace(/\.(cmd|exe|bat|ps1)$/iu, '').toLowerCase()
}

function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * The URL an `npx [-y] mcp-remote <url> [extra…]` stdio config bridges to, or
 * `null` when the config is not that shape.
 */
export function mcpRemoteBridgeUrl(
  command: string | null | undefined,
  args: readonly string[] | null | undefined
): string | null {
  if (!command?.trim() || !args || args.length === 0) return null
  if (!PACKAGE_RUNNERS.has(baseName(command))) return null

  // Walk past the runner's own flags/subcommands to the package name.
  let i = 0
  while (i < args.length && RUNNER_FLAGS.has(args[i])) i++
  if (i >= args.length) return null

  // The package token may be `mcp-remote` or `mcp-remote@latest`.
  const pkg = args[i]
  const pkgName = pkg.split('@')[0]
  if (pkgName !== MCP_REMOTE_PKG) return null
  i++

  // Only rewrite the canonical package + URL form. Ignoring bridge arguments
  // such as `--header` here would silently drop its authentication settings.
  return args.length === i + 1 && isHttpUrl(args[i]) ? args[i] : null
}
