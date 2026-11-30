import { Markdown } from '@/components/markdown/markdown'

/** How a group bubble renders its Markdown. */
export function BubbleMarkdown({
  text,
  className = 'text-chat'
}: {
  text: string
  className?: string
}) {
  return <Markdown src={text} interactive={false} className={className} />
}
