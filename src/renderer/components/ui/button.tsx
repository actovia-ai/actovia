import { Button as ButtonPrimitive } from '@base-ui/react/button'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from 'cn'

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-[var(--control-radius)] border border-transparent text-[length:var(--control-text-size)] font-medium whitespace-nowrap transition-[background-color,color,border-color,box-shadow,filter] duration-150 ease-out outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/35 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground hover:bg-primary-hover active:not-aria-[haspopup]:brightness-90',
        outline:
          'border-[color:var(--outline-button-border)] bg-[color:var(--outline-button-fill)] hover:bg-control hover:text-foreground aria-expanded:bg-control aria-expanded:text-foreground',
        secondary:
          'bg-control text-secondary-foreground hover:bg-control-hover active:bg-control-hover aria-expanded:bg-control-hover aria-expanded:text-secondary-foreground',
        ghost:
          'hover:bg-control hover:text-foreground aria-expanded:bg-control aria-expanded:text-foreground',
        destructive:
          'bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40',
        link: 'text-primary-ink'
      },
      size: {
        default:
          'h-[var(--button-height)] gap-2 px-[var(--control-button-padding)] has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
        xs: "h-[var(--button-height-xs)] gap-1 rounded-[4px] px-2 text-xs leading-none in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-[var(--button-height-sm)] gap-2 rounded-[5px] px-2 text-xs leading-none in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: 'h-[var(--button-height-lg)] gap-2 rounded-full px-4 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
        icon: 'size-[var(--button-height)]',
        'icon-xs':
          "size-[var(--button-height-xs)] rounded-[4px] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        'icon-sm':
          'size-[var(--button-height-sm)] rounded-[5px] in-data-[slot=button-group]:rounded-lg',
        'icon-lg': 'size-[var(--button-height-lg)] rounded-full'
      }
    },
    defaultVariants: {
      variant: 'default',
      size: 'default'
    }
  }
)

function Button({
  className,
  variant = 'default',
  size = 'default',
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
