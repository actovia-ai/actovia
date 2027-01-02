import {
  AndroidIcon,
  Message01Icon,
  MusicNote03Icon,
  PlayCircleIcon,
  ArrowRight01Icon,
  HeartCheckIcon,
  CommandLineIcon
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useTranslation } from 'react-i18next'

import { OdyMark } from '@/components/app/ody-mark'
import { cn } from '@/lib/utils'

const previewIcons = {
  android: { icon: AndroidIcon, color: 'bg-[#9be9ab] text-emerald-950' },
  health: { icon: HeartCheckIcon, color: 'bg-[#ffdee6] text-rose-600' },
  cli: { icon: CommandLineIcon, color: 'bg-[#212329] text-emerald-300' }
}
export type AppKind = 'iphone' | keyof typeof previewIcons

/** Small, non-interactive previews of the app surfaces. */
export function AppIllustration({ kind }: { kind: AppKind }) {
  return (
    <div
      aria-hidden="true"
      data-slot="app-illustration"
      className="bg-foreground/[.045] relative isolate flex h-[clamp(7.5rem,17dvh,10rem)] items-end justify-center overflow-hidden select-none dark:bg-white/[.06]"
    >
      <div className="absolute top-3 left-[max(12%,calc(50%-7rem))] -rotate-6">
        {kind === 'iphone' ? (
          <OdyMark className="size-14" />
        ) : (
          <div
            className={cn(
              'grid size-13 place-items-center rounded-2xl',
              previewIcons[kind].color
            )}
          >
            <HugeiconsIcon
              icon={previewIcons[kind].icon}
              size={30}
              strokeWidth={1.8}
            />
          </div>
        )}
      </div>
      <div className="bg-background ring-foreground/10 relative top-4 flex h-[min(70%,7rem)] w-[82%] max-w-60 -rotate-3 flex-col justify-start gap-2 rounded-2xl p-4 shadow-xs ring-1">
        <PreviewContent kind={kind} />
      </div>
      <div className="from-muted/90 absolute inset-x-0 bottom-0 h-9 bg-linear-to-t to-transparent" />
    </div>
  )
}

function PreviewContent({ kind }: { kind: AppKind }) {
  const { t } = useTranslation('chat')
  switch (kind) {
    case 'iphone':
      return (
        <>
          <div className="flex w-3/4 items-center justify-center gap-2 self-end rounded-full rounded-br-sm bg-blue-500 px-3 py-2 text-white">
            <HugeiconsIcon icon={PlayCircleIcon} size={18} />
            <svg
              viewBox="0 0 86 18"
              className="h-4 min-w-0"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="2.5"
            >
              <path d="M2 8v2 M7 6v6 M12 3v12 M17 5v8 M22 8v2 M27 4v10 M32 2v14 M37 6v6 M42 8v2 M47 5v8 M52 3v12 M57 6v6 M62 7v4 M67 5v8 M72 2v14 M77 6v6 M82 8v2" />
            </svg>
          </div>
          <div className="bg-foreground/10 text-foreground/45 flex h-6 w-12 items-center justify-center gap-1 rounded-full rounded-bl-sm">
            <span className="size-1 rounded-full bg-current" />
            <span className="size-1 rounded-full bg-current" />
            <span className="size-1 rounded-full bg-current" />
          </div>
        </>
      )
    case 'android':
      return (
        <>
          {[
            { label: t('sidebar.workspace.chat'), icon: Message01Icon },
            {
              label: t('sidebar.workspace.philharmonic'),
              icon: MusicNote03Icon
            }
          ].map(({ label, icon }) => (
            <div
              key={label}
              className="flex items-center gap-2 text-sm font-medium"
            >
              <span className="bg-muted grid size-7 place-items-center rounded-lg">
                <HugeiconsIcon icon={icon} size={16} />
              </span>
              {label}
              <HugeiconsIcon
                className="text-muted-foreground ml-auto"
                icon={ArrowRight01Icon}
                size={13}
              />
            </div>
          ))}
        </>
      )
    case 'health':
      return (
        <div className="flex items-center justify-between gap-3">
          <svg
            viewBox="0 0 80 80"
            className="size-17 shrink-0 -rotate-90"
            fill="none"
          >
            {['#fa4269', '#91c733', '#2ec6dd'].map((color, i) => (
              <g key={color} stroke={color} strokeWidth="8">
                <circle cx="40" cy="40" r={35 - i * 10} opacity=".16" />
                <circle
                  cx="40"
                  cy="40"
                  r={35 - i * 10}
                  pathLength="100"
                  strokeDasharray={`${78 - i * 12} 100`}
                  strokeLinecap="round"
                />
              </g>
            ))}
          </svg>
          <div className="flex h-14 flex-1 items-end gap-1">
            {[33, 64, 47, 82, 58, 98, 73].map((height) => (
              <span
                key={height}
                className="flex-1 rounded-full bg-rose-400"
                style={{ height: height + '%' }}
              />
            ))}
          </div>
        </div>
      )
    case 'cli':
      return (
        <div className="flex flex-col gap-2 font-mono text-xs whitespace-nowrap">
          <div className="mb-1 flex gap-1.5">
            <span className="size-2 rounded-full bg-red-400" />
            <span className="size-2 rounded-full bg-amber-400" />
            <span className="size-2 rounded-full bg-green-400" />
          </div>
          {['actovia status', 'actovia skills list'].map((command) => (
            <code key={command}>
              <span className="text-primary-ink">$</span> {command}
            </code>
          ))}
        </div>
      )
  }
}
