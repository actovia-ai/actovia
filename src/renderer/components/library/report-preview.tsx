import type { LibraryItem } from '@actovia/shared/types/library'
import { File01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

import { Markdown } from '@/components/markdown/markdown'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import { useClipboard } from '@/hooks/use-clipboard'
import { useDeepResearchResult } from '@/hooks/use-deep-research'
import { useInView } from '@/hooks/use-in-view'
import { useWorkspaceFileContent } from '@/hooks/use-workspace-files'

const previewElements = [
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'strong',
  'em',
  'del',
  'ul',
  'ol',
  'li',
  'code',
  'pre',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'hr',
  'br'
]

export function ReportThumbnail({ item }: { item: LibraryItem }) {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, '400px')
  const { data } = useWorkspaceFileContent(
    item.path ?? '',
    inView && !!item.path && !item.previewText,
    item.chatId
  )
  const text = inView
    ? item.previewText || (data?.ok ? data.content.slice(0, 1000) : '')
    : ''
  const markdown =
    item.kind === 'research' ||
    (data?.ok
      ? data.kind === 'markdown'
      : /\.(?:md|markdown|mdx)$/iu.test(item.path ?? ''))
  return (
    <div
      ref={ref}
      className="bg-muted relative aspect-video overflow-hidden"
      aria-hidden="true"
    >
      {text && markdown ? (
        <div className="absolute inset-0 space-y-1.5 overflow-clip mask-[linear-gradient(to_top,transparent,black_3lh)] px-2 py-1.5 text-[10px] leading-[1.45] wrap-anywhere [&_:is(h1,h2,h3,h4,h5,h6)]:font-semibold [&_blockquote]:border-l [&_blockquote]:pl-2 [&_h1]:text-sm [&_h2]:text-[11px] [&_ol]:list-decimal [&_ol]:pl-3 [&_td]:px-1 [&_th]:px-1 [&_ul]:list-disc [&_ul]:pl-3">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            allowedElements={previewElements}
            unwrapDisallowed
            skipHtml
          >
            {text}
          </ReactMarkdown>
        </div>
      ) : text ? (
        <div className="px-5 py-4">
          <p className="text-muted-foreground line-clamp-7 text-xs leading-relaxed whitespace-pre-wrap">
            {text}
          </p>
        </div>
      ) : (
        <div className="text-muted-foreground flex h-full items-center justify-center">
          <HugeiconsIcon icon={File01Icon} className="size-8" />
        </div>
      )}
    </div>
  )
}

export function ResearchReportPreview({
  item,
  onClose
}: {
  item: LibraryItem
  onClose: () => void
}) {
  const { t } = useTranslation('chat')
  const { data, isPending, error } = useDeepResearchResult(item.researchId)
  const { copied, handleCopy } = useClipboard()
  const content = data?.finalReport
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="flex max-h-[85vh] flex-col sm:max-w-3xl"
        aria-describedby={undefined}
      >
        <DialogHeader className="pr-8">
          <DialogTitle>{item.title}</DialogTitle>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-1 py-3 select-text">
          {content ? (
            <Markdown
              src={content}
              webSearchResults={data.webSources ?? undefined}
            />
          ) : error || !isPending ? (
            <p>{t('workspaceFile.readFailed')}</p>
          ) : (
            <Spinner />
          )}
        </div>
        {content && (
          <Button
            variant="outline"
            className="self-end"
            onClick={() => void handleCopy(content)}
          >
            {t(
              copied === content ? 'workspaceFile.copied' : 'workspaceFile.copy'
            )}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  )
}
