import { Copy01Icon, Tick02Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { memo, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useClipboard } from '@/hooks/use-clipboard'
import { parseUnifiedDiff } from '@/lib/unified-diff'
import { cn } from '@/lib/utils'

import { languageName } from './language-names'

/** One scroll surface per file; file identity and totals stay above the code. */
export const CodeDiff = memo(function CodeDiff({
  source,
  filePath
}: {
  source: string
  filePath?: string
}) {
  const files = useMemo(() => parseUnifiedDiff(source), [source])
  const { t } = useTranslation('common')
  const { copied, handleCopy } = useClipboard()
  if (!files)
    return (
      <pre className="bg-code text-ui max-h-96 overflow-auto rounded-xl p-4 font-mono leading-relaxed">
        <code>{source}</code>
      </pre>
    )
  return (
    <div
      data-interactive=""
      data-slot="code-diff"
      className="mb-(--md-gap) min-w-0 space-y-3 last:mb-0"
    >
      {files.map((file, index) => {
        const numbered = file.rows.some(
          (row) => row.newLine !== undefined || row.oldLine !== undefined
        )
        const name = file.path ?? filePath ?? languageName('diff')
        const caption = file.previousPath
          ? `${file.previousPath} → ${name}`
          : name
        return (
          <figure
            key={index}
            className="bg-code border-foreground/10 text-foreground has-[>pre:focus-visible]:ring-ring/50 m-0 min-w-0 overflow-hidden rounded-2xl border has-[>pre:focus-visible]:ring-2"
          >
            <figcaption className="flex min-h-11 min-w-0 items-center gap-2 px-4 py-1.5 font-sans text-sm leading-tight">
              <span
                className="min-w-0 flex-1 font-medium wrap-anywhere"
                title={file.path || filePath ? caption : undefined}
              >
                {file.previousPath && (
                  <span className="text-muted-foreground">
                    {file.previousPath} →{' '}
                  </span>
                )}
                {name}
              </span>
              {(file.added > 0 || file.removed > 0) && (
                <span className="flex shrink-0 gap-1.5 text-xs tabular-nums">
                  {file.added > 0 && (
                    <span className="text-(--diff-added)">+{file.added}</span>
                  )}
                  {file.removed > 0 && (
                    <span className="text-(--diff-removed)">
                      −{file.removed}
                    </span>
                  )}
                </span>
              )}
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground -me-1.5 pointer-coarse:size-11"
                aria-label={
                  copied === source ? t('state.copied') : t('action.copy')
                }
                onClick={() => void handleCopy(source)}
              >
                <HugeiconsIcon
                  icon={copied === source ? Tick02Icon : Copy01Icon}
                  className="size-3.5"
                />
              </Button>
            </figcaption>
            <pre
              dir="ltr"
              role="region"
              tabIndex={0}
              aria-label={caption}
              className="text-ui supports-[animation-timeline:scroll()]:scroll-fade-x m-0 max-h-96 scrollbar-thin overflow-auto pt-0.5 pb-3 font-mono leading-[1.7] font-normal outline-none [--scroll-fade-reveal:1rem] [--scroll-fade-size:1rem]"
            >
              <code
                data-numbered={numbered || undefined}
                className="grid w-max min-w-full grid-cols-[auto_1fr]"
              >
                {file.rows.map((row, i) => (
                  <span
                    key={i}
                    data-diff-line={row.kind}
                    className={cn(
                      'col-span-full grid min-h-lh grid-cols-subgrid',
                      row.kind === 'added' && 'bg-(--diff-added-background)',
                      row.kind === 'removed' &&
                        'bg-(--diff-removed-background)',
                      (row.kind === 'meta' || row.kind === 'hunk') &&
                        'text-muted-foreground'
                    )}
                  >
                    <span className="text-muted-foreground flex items-baseline justify-end gap-2 ps-2 pe-1.5 tabular-nums select-none">
                      {numbered && (
                        <span aria-hidden="true">
                          {row.newLine ?? row.oldLine}
                        </span>
                      )}
                      <span
                        aria-hidden="true"
                        className={cn(
                          'w-[1ch] text-center',
                          row.kind === 'added' && 'text-(--diff-added)',
                          row.kind === 'removed' && 'text-(--diff-removed)'
                        )}
                      >
                        {row.kind === 'added'
                          ? '+'
                          : row.kind === 'removed'
                            ? '−'
                            : ''}
                      </span>
                    </span>
                    <span className="pe-4">
                      <span className="sr-only">
                        {row.kind === 'added'
                          ? '+'
                          : row.kind === 'removed'
                            ? '−'
                            : ''}
                      </span>
                      {row.text || '\n'}
                    </span>
                  </span>
                ))}
              </code>
            </pre>
          </figure>
        )
      })}
    </div>
  )
})
