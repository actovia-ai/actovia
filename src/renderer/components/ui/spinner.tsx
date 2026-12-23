import { cn } from 'cn'

function Spinner({
  className,
  ...props
}: Omit<React.ComponentProps<'svg'>, 'strokeWidth'>) {
  return (
    <svg
      viewBox="0 0 24 24"
      data-slot="spinner"
      role="status"
      aria-label="Loading"
      className={cn(
        'size-4 animate-[spin_1s_steps(12)_infinite] text-muted-foreground motion-reduce:animate-none',
        className
      )}
      {...props}
    >
      {Array.from({ length: 12 }, (_, index) => (
        <rect
          key={index}
          x="11"
          y="2"
          width="2"
          height="5.5"
          rx="1"
          fill="currentColor"
          opacity={1 - index * 0.07}
          transform={`rotate(${-index * 30} 12 12)`}
        />
      ))}
    </svg>
  )
}

export { Spinner }
