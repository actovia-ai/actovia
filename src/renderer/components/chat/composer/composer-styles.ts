// Chat keeps the shadow outside the recording glow's clip. Composers without
// that clip can put the shadow and surface on the same element.
export const composerStyles = {
  shadow: 'shadow-composer rounded-[28px]',
  surface:
    'border-foreground/6 focus-within:border-foreground/8 dark:border-foreground/10 dark:focus-within:border-foreground/15 rounded-[28px] border px-2.5 py-2 transition-colors',
  field:
    'text-chat min-h-8 w-full min-w-0 resize-none rounded-none border-none bg-transparent! px-1 py-1 leading-6 shadow-none focus-visible:ring-0 md:text-chat'
}
