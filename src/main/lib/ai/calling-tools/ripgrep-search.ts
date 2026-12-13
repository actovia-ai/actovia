import { execFile } from 'node:child_process'

/** Match one searchable record per stdin line using ripgrep's default engine. */
export async function grepLineIndexes(
  lines: string[],
  pattern: string,
  signal?: AbortSignal
): Promise<Set<number>> {
  if (lines.length === 0) return new Set()
  const { rgPath } = await import('@vscode/ripgrep')
  const executable = rgPath.replace(
    /([/\\])app\.asar([/\\])/u,
    '$1app.asar.unpacked$2'
  )

  return new Promise((resolve, reject) => {
    const child = execFile(
      executable,
      [
        '--no-config',
        '--color=never',
        '--no-filename',
        '--line-number',
        '--ignore-case',
        '--max-columns=1',
        `--regexp=${pattern}`,
        '-'
      ],
      { signal, timeout: 3000, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error && error.code !== 1) {
          reject(stderr.trim() ? new Error(stderr.trim()) : error)
          return
        }
        const indexes = new Set<number>()
        for (const line of stdout.split('\n')) {
          const separator = line.indexOf(':')
          if (separator > 0) indexes.add(Number(line.slice(0, separator)) - 1)
        }
        resolve(indexes)
      }
    )
    // Invalid patterns can close stdin before all records have been written.
    // execFile reports that failure via its callback and stderr.
    child.stdin?.on('error', () => {})
    child.stdin?.end(lines.join('\n'))
  })
}
