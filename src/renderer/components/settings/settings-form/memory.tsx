import { SETTING_DEFAULTS } from '@actovia/shared/constants/setting-defaults'
import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import { UseFormReturnType } from '@actovia/shared/schemas/settings-schema'
import {
  ArrowLeft02Icon,
  ArrowRight01Icon,
  EyeOffIcon,
  EyeIcon,
  Loading03Icon,
  Add01Icon,
  Cancel01Icon,
  Delete02Icon,
  AiBrainIcon,
  UnplugIcon,
  ArrowUp02Icon
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { format } from 'date-fns'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { Controller } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  InputGroup,
  InputGroupInput,
  InputGroupAddon
} from '@/components/ui/input-group'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { toast } from '@/components/ui/toast'
import { useMemories, useSetMemoryList } from '@/hooks/use-memory'
import { i18n } from '@/lib/i18n'
import { displayMemoryDetail } from '@/lib/memory-detail'
import { cn } from '@/lib/utils'

import {
  createMemory,
  deleteMemory,
  instructMemory,
  updateMemory,
  type MemoryItem,
  type MemorySection
} from '../../../services/memory'
import { ENTER, SettingsEmpty } from '../settings-kit'
import { SettingsRow, SettingsSection } from '../settings-row'
import { ShownDefault } from '../shown-default'

/** The day the entry last changed, or was made. */
function updatedLabel(m: MemoryItem): string {
  const raw = m.updatedAt ?? m.createdAt
  if (!raw) return ''
  const d = new Date(raw)
  return Number.isNaN(d.getTime())
    ? ''
    : i18n.t('settings:memory.updatedLabel', { date: format(d, 'MMM d') })
}

function detailsFromText(text: string): string[] {
  return text
    .split('\n')
    .map((d) => d.replace(/^[-*]\s*/, '').trim())
    .filter(Boolean)
}

function displayMemoryDetails(details: string[]): string {
  return details.map(displayMemoryDetail).join('\n')
}

function preserveDetailProvenance(
  next: string[],
  previous: string[]
): string[] {
  const remaining = previous
    .map((value) => ({
      value,
      lines: detailsFromText(displayMemoryDetail(value))
    }))
    .sort((a, b) => b.lines.length - a.lines.length)
  const restored: string[] = []
  for (let index = 0; index < next.length;) {
    const match = remaining.findIndex(
      ({ lines }) =>
        lines.length > 0 &&
        lines.every((line, offset) => line === next[index + offset])
    )
    if (match < 0) {
      restored.push(next[index++])
      continue
    }
    const [entry] = remaining.splice(match, 1)
    restored.push(entry.value)
    index += entry.lines.length
  }
  return restored
}

// ─── List row ─────────────────────────────────────────────────────────────────

function MemoryRow({
  item,
  onOpen,
  onToggle,
  onDelete
}: {
  item: MemoryItem
  onOpen: () => void
  onToggle: () => void
  onDelete: () => void
}) {
  const { t } = useTranslation(['common', 'settings'])
  const disabled = item.isActive === false
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (
          e.target === e.currentTarget &&
          (e.key === 'Enter' || e.key === ' ')
        ) {
          e.preventDefault()
          onOpen()
        }
      }}
      className={cn(
        'group hover:bg-muted/55 focus-visible:bg-muted/55 relative flex h-10 cursor-pointer items-center gap-3.5 px-3 outline-none',
        ENTER
      )}
    >
      <span
        className={cn(
          'max-w-[60%] shrink-0 truncate text-sm font-medium',
          disabled && 'text-muted-foreground'
        )}
      >
        {item.key}
      </span>
      <span className="text-muted-foreground text-ui min-w-0 flex-1 truncate">
        {item.summary || (
          <span className="italic">
            {t('settings:memory.row.noSummaryYet')}
          </span>
        )}
      </span>

      {/* Reserve space for the actions so the row stays aligned. */}
      <div className="relative flex h-7 w-16 shrink-0 items-center justify-end">
        <HugeiconsIcon
          icon={ArrowRight01Icon}

          className="text-muted-foreground/40 size-4 transition-opacity group-focus-within:opacity-0 group-hover:opacity-0"
          data-icon
        />
        <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center gap-0.5 opacity-0 transition-opacity group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            data-testid={TEST_IDS.memorySettings.toggle}
            className="text-muted-foreground hover:text-foreground size-7"
            title={
              disabled
                ? t('settings:memory.restoreLabel')
                : t('settings:memory.disableLabel')
            }
            onClick={(e) => {
              e.stopPropagation()
              onToggle()
            }}
          >
            <HugeiconsIcon
              icon={disabled ? EyeIcon : EyeOffIcon}
              className="size-3.5"
              data-icon
            />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="text-muted-foreground hover:text-destructive size-7"
            title={t('action.delete')}
            onClick={(e) => {
              e.stopPropagation()
              onDelete()
            }}
          >
            <HugeiconsIcon
              icon={Delete02Icon}

              className="size-3.5"
              data-icon
            />
          </Button>
        </div>
      </div>
    </div>
  )
}

// ─── Detail view ──────────────────────────────────────────────────────────────

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-muted-foreground text-2xs font-medium tracking-wider uppercase">
      {children}
    </span>
  )
}

function MemoryDraft({
  onCancel,
  onSave
}: {
  onCancel: () => void
  onSave: (
    draft: Pick<MemoryItem, 'key' | 'summary' | 'details'>
  ) => Promise<void>
}) {
  const { t } = useTranslation(['settings', 'common'])
  const [key, setKey] = useState('')
  const [summary, setSummary] = useState('')
  const [details, setDetails] = useState('')
  const [saving, setSaving] = useState(false)

  return (
    <fieldset disabled={saving} className="flex flex-col gap-5">
      <label className="flex flex-col gap-1.5">
        <FieldLabel>{t('memory.detail.titlePlaceholder')}</FieldLabel>
        <Input
          autoFocus
          value={key}
          onChange={(e) => setKey(e.target.value)}
          required
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <FieldLabel>{t('memory.detail.summaryLabel')}</FieldLabel>
        <Input
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          placeholder={t('memory.detail.summaryPlaceholder')}
        />
      </label>
      <label className="flex flex-col gap-1.5">
        <FieldLabel>{t('memory.detail.detailsLabel')}</FieldLabel>
        <Textarea
          rows={6}
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          placeholder={t('memory.detail.detailsPlaceholder')}
        />
      </label>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('common:action.cancel')}
        </Button>
        <Button
          type="button"
          data-testid={TEST_IDS.memorySettings.saveDraft}
          disabled={saving || !key.trim()}
          onClick={async () => {
            setSaving(true)
            try {
              await onSave({
                key: key.trim(),
                summary: summary.trim(),
                details: detailsFromText(details)
              })
            } finally {
              setSaving(false)
            }
          }}
        >
          {t('common:action.save')}
        </Button>
      </div>
    </fieldset>
  )
}

function MemoryDetail({
  item,
  onBack,
  onPatched,
  onDeleted,
  beginWrite,
  settleWrite
}: {
  item: MemoryItem
  onBack: () => void
  onPatched: (next: MemoryItem) => void
  onDeleted: () => void
  beginWrite: () => void
  settleWrite: () => void
}) {
  const { t } = useTranslation(['common', 'settings'])
  const [key, setKey] = useState(item.key)
  const [summary, setSummary] = useState(item.summary)
  const [detailsText, setDetailsText] = useState(() =>
    displayMemoryDetails(item.details)
  )
  const disabled = item.isActive === false
  // The item snapshot each field was last synced from — lets the effect
  // below tell "user hasn't touched this field since" apart from "user is
  // mid-edit," per field.
  const lastSyncedRef = useRef(item)

  type MemoryPatch = Partial<Pick<MemoryItem, 'key' | 'summary'>> & {
    details?: string[]
    isActive?: boolean
  }

  // Re-sync when a different entry is opened — always wins over any
  // in-progress, unblurred edit in the previous entry's fields.
  useEffect(() => {
    setKey(item.key)
    setSummary(item.summary)
    setDetailsText(displayMemoryDetails(item.details))
    lastSyncedRef.current = item
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id])

  // The same entry can also change underneath us without a different `item.id`
  // — e.g. the natural-language composer below patches it via `instructMemory`,
  // which reloads the list but leaves this view open. Pull in the new value
  // per field, but only for a field the user hasn't started typing into since
  // the last sync, so an in-progress edit in one field survives an unrelated
  // instruction that only touched another field.
  useEffect(() => {
    const prev = lastSyncedRef.current
    if (item.id !== prev.id) return
    const prevDetailsText = displayMemoryDetails(prev.details)
    setKey((cur) => (cur === prev.key ? item.key : cur))
    setSummary((cur) => (cur === prev.summary ? item.summary : cur))
    setDetailsText((cur) =>
      cur === prevDetailsText ? displayMemoryDetails(item.details) : cur
    )
    lastSyncedRef.current = item
  }, [item])

  const save = useCallback(
    async (patch: MemoryPatch) => {
      beginWrite()
      try {
        await updateMemory(item.id, patch)
        onPatched({ ...item, ...patch })
      } catch (e) {
        toast.add({
          type: 'error',
          title: t('settings:memory.detail.toast.notSavedTitle'),
          description:
            e instanceof Error
              ? e.message
              : t('settings:memory.genericRetryHint')
        })
      } finally {
        settleWrite()
      }
    },
    [item, onPatched, t, beginWrite, settleWrite]
  )

  const handleDelete = async () => {
    beginWrite()
    try {
      await deleteMemory(item.id, true)
      onDeleted()
    } catch (e) {
      toast.add({
        type: 'error',
        title: t('settings:memory.detail.toast.deleteFailedTitle'),
        description:
          e instanceof Error ? e.message : t('settings:memory.genericRetryHint')
      })
    } finally {
      settleWrite()
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="text-muted-foreground hover:text-foreground -ml-1 flex items-center gap-1.5 text-sm"
        >
          <HugeiconsIcon
            icon={ArrowLeft02Icon}

            className="size-4"
            data-icon
          />
          {t('settings:memory.detail.backButton')}
        </button>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => save({ isActive: disabled })}
          >
            {disabled
              ? t('settings:memory.restoreLabel')
              : t('settings:memory.disableLabel')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-muted-foreground hover:text-destructive"
            onClick={handleDelete}
          >
            {t('action.delete')}
          </Button>
        </div>
      </div>

      <input
        value={key}
        onChange={(e) => setKey(e.target.value)}
        onBlur={() => {
          const v = key.trim()
          if (v && v !== item.key) save({ key: v })
          else setKey(item.key)
        }}
        placeholder={t('settings:memory.detail.titlePlaceholder')}
        aria-label={t('settings:memory.detail.titlePlaceholder')}
        className="placeholder:text-muted-foreground/50 -my-1 border-0 bg-transparent p-0 text-lg font-semibold outline-none"
      />

      {updatedLabel(item) && (
        <p className="text-muted-foreground/70 -mt-3 text-xs">
          {updatedLabel(item)}
        </p>
      )}

      <div className="flex flex-col gap-1.5">
        <FieldLabel>{t('settings:memory.detail.summaryLabel')}</FieldLabel>
        <Input
          aria-label={t('settings:memory.detail.summaryLabel')}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          onBlur={() => {
            const v = summary.trim()
            if (v !== item.summary) save({ summary: v })
          }}
          placeholder={t('settings:memory.detail.summaryPlaceholder')}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <FieldLabel>{t('settings:memory.detail.detailsLabel')}</FieldLabel>
        <Textarea
          aria-label={t('settings:memory.detail.detailsLabel')}
          rows={6}
          value={detailsText}
          onChange={(e) => setDetailsText(e.target.value)}
          onBlur={() => {
            if (detailsText === displayMemoryDetails(item.details)) return
            const next = preserveDetailProvenance(
              detailsFromText(detailsText),
              item.details
            )
            if (JSON.stringify(next) !== JSON.stringify(item.details)) {
              save({ details: next })
            }
          }}
          placeholder={t('settings:memory.detail.detailsPlaceholder')}
        />
      </div>
    </div>
  )
}

// ─── Natural-language composer ────────────────────────────────────────────────

function MemoryComposer({
  scopeMemoryId,
  beginWrite,
  settleWrite
}: {
  scopeMemoryId?: string
  beginWrite: () => void
  settleWrite: () => void
}) {
  const { t } = useTranslation('settings')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const isComposingRef = useRef(false)

  const submit = async () => {
    const t2 = text.trim()
    if (!t2 || busy) return
    setBusy(true)
    beginWrite()
    try {
      const { applied } = await instructMemory(t2, scopeMemoryId)
      setText('')
      if (applied > 0) {
        toast.add({
          type: 'success',
          title: t('memory.composer.toast.updatedTitle'),
          description: t('memory.composer.toast.updatedDescription', {
            count: applied
          })
        })
      } else {
        toast.add({
          type: 'info',
          title: t('memory.composer.toast.noChangeTitle'),
          description: t('memory.composer.toast.noChangeDescription')
        })
      }
    } catch (e) {
      toast.add({
        type: 'error',
        title: t('memory.composer.toast.applyFailedTitle'),
        description:
          e instanceof Error ? e.message : t('memory.genericRetryHint')
      })
    } finally {
      setBusy(false)
      settleWrite()
    }
  }

  return (
    <div className="border-border focus-within:border-ring bg-background flex items-end gap-2 rounded-2xl border px-3 py-2 shadow-sm transition-colors">
      <Textarea
        data-testid={TEST_IDS.memorySettings.composer}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey) return
          // The IME can finish composition before the candidate-confirming Enter.
          if (
            isComposingRef.current ||
            e.nativeEvent.isComposing ||
            e.nativeEvent.keyCode === 229
          )
            return
          e.preventDefault()
          void submit()
        }}
        onCompositionStart={() => {
          isComposingRef.current = true
        }}
        onCompositionEnd={() => {
          isComposingRef.current = false
        }}
        rows={1}
        disabled={busy}
        placeholder={
          scopeMemoryId
            ? t('memory.composer.placeholderScoped')
            : t('memory.composer.placeholderGeneral')
        }
        className="max-h-32 min-h-6 min-w-0 flex-1 resize-none overflow-y-auto rounded-none border-none bg-transparent! px-0 py-1 text-sm focus-visible:ring-0"
      />
      <Button
        type="button"
        size="icon"
        aria-label={t('memory.composer.submitAria')}
        className="size-7 shrink-0 rounded-full"
        disabled={!text.trim() || busy}
        onClick={submit}
      >
        {busy ? (
          <HugeiconsIcon
            icon={Loading03Icon}

            className="size-4 animate-spin"
            data-icon
          />
        ) : (
          <HugeiconsIcon icon={ArrowUp02Icon} className="size-4" data-icon />
        )}
      </Button>
    </div>
  )
}

// ─── Stored memories ──────────────────────────────────────────────────────────

function MemoryManager() {
  const { t } = useTranslation(['settings', 'common'])
  const { data, isLoading, isError, refetch } = useMemories()
  const memories = data ?? []
  // A read that failed with nothing to show: say so and offer Retry — an
  // empty list here would read as "you have no memories". A failed
  // background re-read keeps showing the list it already has.
  const loadFailed = isError && data === undefined
  // One write counter for the whole page: it lives in this hook instance,
  // so the detail view and the composers get this instance's
  // `beginWrite`/`settleWrite` passed down rather than calling the hook
  // themselves.
  const { set: setMemoryList, beginWrite, settleWrite } = useSetMemoryList()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const scrollArea = useRef<HTMLDivElement>(null)
  const listScrollTop = useRef(0)

  useLayoutEffect(() => {
    if (scrollArea.current)
      scrollArea.current.scrollTop =
        selectedId || creating ? 0 : listScrollTop.current
  }, [selectedId, creating])

  const openDetail = (id: string) => {
    listScrollTop.current = scrollArea.current?.scrollTop ?? 0
    setSelectedId(id)
  }

  const sectionGroups: { section: MemorySection; label: string }[] = useMemo(
    () => [
      { section: 'profile', label: t('memory.sectionGroups.profile') },
      { section: 'topic', label: t('memory.sectionGroups.topic') },
      { section: 'person', label: t('memory.sectionGroups.person') }
    ],
    [t]
  )

  const selected = useMemo(
    () => memories.find((m) => m.id === selectedId) ?? null,
    [memories, selectedId]
  )
  useEffect(() => {
    if (selectedId && !isLoading && !selected) setSelectedId(null)
  }, [selectedId, selected, isLoading])

  const patchLocal = useCallback(
    (next: MemoryItem) =>
      setMemoryList((ms) => ms.map((m) => (m.id === next.id ? next : m))),
    [setMemoryList]
  )

  const handleCreate = async (
    draft: Pick<MemoryItem, 'key' | 'summary' | 'details'>
  ) => {
    beginWrite()
    try {
      const row = await createMemory({
        section: 'topic',
        ...draft,
        source: 'explicit'
      })
      // The row from the POST response, put straight into the cache — not
      // waited on any invalidate to bring it in, which a concurrent write's
      // own `set()` could cancel out from under us (round 3: the selection
      // must never depend on a read that might never land).
      await setMemoryList((ms) =>
        ms.some((m) => m.id === row.id) ? ms : [...ms, row]
      )
      setSelectedId(row.id)
      setCreating(false)
    } catch (e) {
      toast.add({
        type: 'error',
        title: t('memory.settings.toast.createFailedTitle'),
        description:
          e instanceof Error ? e.message : t('memory.genericRetryHint')
      })
    } finally {
      settleWrite()
    }
  }

  // `beginWrite()` comes before the optimistic change: a write already
  // settling in between would otherwise invalidate and re-read the list
  // before this one is counted, flickering the row back for a moment.
  const handleToggle = async (item: MemoryItem) => {
    beginWrite()
    try {
      await patchLocal({ ...item, isActive: item.isActive === false })
      await updateMemory(item.id, { isActive: item.isActive === false })
    } catch {
      // Silent — `settleWrite()`'s invalidate (below) resyncs to the true
      // state either way.
    } finally {
      settleWrite()
    }
  }

  const handleDelete = async (item: MemoryItem) => {
    beginWrite()
    try {
      await setMemoryList((ms) => ms.filter((m) => m.id !== item.id))
      await deleteMemory(item.id, true)
    } catch {
      // Silent — `settleWrite()`'s invalidate (below) resyncs to the true
      // state either way.
    } finally {
      settleWrite()
    }
  }

  const active = memories.filter((m) => m.isActive !== false)
  const inactive = memories.filter((m) => m.isActive === false)
  const activeGroups = sectionGroups
    .map((g) => ({
      ...g,
      rows: active.filter((m) => m.section === g.section)
    }))
    .filter((g) => g.rows.length > 0)

  return (
    <>
      <DialogHeader className="border-border flex shrink-0 flex-row items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <DialogTitle>
            {creating
              ? t('memory.settings.newMemoryHeading')
              : t('memory.settings.storedMemoriesHeading')}
          </DialogTitle>
          {data && !creating && (
            <span className="text-muted-foreground text-xs tabular-nums">
              {memories.length}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {!selected && !creating && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid={TEST_IDS.memorySettings.new}
              onClick={() => {
                listScrollTop.current = scrollArea.current?.scrollTop ?? 0
                setCreating(true)
              }}
            >
              <HugeiconsIcon icon={Add01Icon} className="size-3.5" data-icon />
              {t('memory.settings.newButton')}
            </Button>
          )}
          <DialogClose
            render={<Button type="button" variant="ghost" size="icon-sm" />}
            aria-label={t('common:action.close')}
          >
            <HugeiconsIcon icon={Cancel01Icon} className="size-4" />
          </DialogClose>
        </div>
      </DialogHeader>

      <div
        ref={scrollArea}
        role="region"
        aria-label={t('memory.settings.storedMemoriesHeading')}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5"
      >
        {creating ? (
          <MemoryDraft
            onCancel={() => setCreating(false)}
            onSave={handleCreate}
          />
        ) : selected ? (
          <MemoryDetail
            item={selected}
            onBack={() => setSelectedId(null)}
            onPatched={patchLocal}
            onDeleted={() => setSelectedId(null)}
            beginWrite={beginWrite}
            settleWrite={settleWrite}
          />
        ) : isLoading ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-10 w-full rounded-lg" />
            <Skeleton className="h-10 w-full rounded-lg" />
            <Skeleton className="h-10 w-full rounded-lg" />
          </div>
        ) : loadFailed ? (
          <SettingsEmpty
            icon={UnplugIcon}
            title={t('memory.settings.loadFailedTitle')}
            description={t('memory.settings.loadFailedHint')}
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid={TEST_IDS.memorySettings.retry}
              onClick={() => void refetch()}
            >
              {t('common:action.retry')}
            </Button>
          </SettingsEmpty>
        ) : memories.length === 0 ? (
          <SettingsEmpty
            icon={AiBrainIcon}
            title={t('memory.settings.emptyTitle')}
            description={t('memory.settings.emptyHint')}
          />
        ) : (
          <div className="divide-border divide-y">
            {activeGroups.map((g) => (
              <div key={g.section}>
                <p className="text-muted-foreground text-2xs px-3 pt-3 pb-1.5 font-semibold tracking-wider uppercase">
                  {g.label}
                </p>
                {g.rows.map((m) => (
                  <MemoryRow
                    key={m.id}
                    item={m}
                    onOpen={() => openDetail(m.id)}
                    onToggle={() => handleToggle(m)}
                    onDelete={() => handleDelete(m)}
                  />
                ))}
              </div>
            ))}

            {inactive.length > 0 && (
              <div>
                <p className="text-muted-foreground/70 text-2xs px-3 pt-3 pb-1.5 font-semibold tracking-wider uppercase">
                  {t('memory.settings.disabledHeading', {
                    count: inactive.length
                  })}
                </p>
                {inactive.map((m) => (
                  <MemoryRow
                    key={m.id}
                    item={m}
                    onOpen={() => openDetail(m.id)}
                    onToggle={() => handleToggle(m)}
                    onDelete={() => handleDelete(m)}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div
        hidden={creating}
        className="border-border bg-muted/25 shrink-0 border-t px-4 py-3 sm:px-5"
      >
        <MemoryComposer
          key={selected?.id ?? 'all'}
          scopeMemoryId={selected?.id}
          beginWrite={beginWrite}
          settleWrite={settleWrite}
        />
      </div>
    </>
  )
}

// ─── Settings ──────────────────────────────────────────────────────────────────

export function MemorySettings({
  form,
  openManagerOnMount = false
}: {
  form: UseFormReturnType
  openManagerOnMount?: boolean
}) {
  const { t } = useTranslation('settings')
  const lcmEnabled = form.watch('memory.lcmEnabled') ?? true

  return (
    <div className="flex flex-col gap-8">
      <SettingsSection title={t('memory.settings.sections.memory')}>
        <SettingsRow
          label={t('memory.settings.autoCapture.label')}
          description={t('memory.settings.autoCapture.description')}
        >
          <Controller
            control={form.control}
            name="memory.autoCapture"
            render={({ field }) => (
              <Switch
                checked={field.value ?? true}
                onCheckedChange={field.onChange}
              />
            )}
          />
        </SettingsRow>

        <SettingsRow
          label={t('memory.settings.useInChat.label')}
          description={t('memory.settings.useInChat.description')}
        >
          <Controller
            control={form.control}
            name="memory.useInChat"
            render={({ field }) => (
              <Switch
                checked={field.value ?? true}
                onCheckedChange={field.onChange}
              />
            )}
          />
        </SettingsRow>
        <Dialog defaultOpen={openManagerOnMount}>
          <SettingsRow
            label={t('memory.settings.storedMemoriesHeading')}
            description={t('memory.settings.storedMemoriesDescription')}
          >
            <DialogTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid={TEST_IDS.memorySettings.manage}
                />
              }
            >
              {t('memory.settings.manageButton')}
            </DialogTrigger>
          </SettingsRow>
          <DialogContent
            showCloseButton={false}
            className="flex h-[min(42rem,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
          >
            <MemoryManager />
          </DialogContent>
        </Dialog>
      </SettingsSection>

      <SettingsSection title={t('memory.settings.sections.context')}>
        <SettingsRow
          label={t('memory.settings.lcmEnabled.label')}
          description={t('memory.settings.lcmEnabled.description')}
        >
          <Controller
            control={form.control}
            name="memory.lcmEnabled"
            render={({ field }) => (
              <Switch
                checked={field.value ?? true}
                onCheckedChange={field.onChange}
              />
            )}
          />
        </SettingsRow>

        {lcmEnabled && (
          <>
            <Controller
              control={form.control}
              name="memory.contextWindowPercent"
              render={({ field, fieldState }) => (
                <SettingsRow
                  label={t('memory.settings.contextWindowPercent.label')}
                  description={t(
                    'memory.settings.contextWindowPercent.description'
                  )}
                  error={fieldState.error}
                >
                  <InputGroup>
                    <ShownDefault
                      value={field.value}
                      fallback={SETTING_DEFAULTS.memory.contextWindowPercent}
                      onBlur={field.onBlur}
                    >
                      {(shown) => (
                        <InputGroupInput
                          type="number"
                          min={30}
                          max={95}
                          className="w-14"
                          {...field}
                          {...shown}
                          onChange={(e) =>
                            field.onChange(Number(e.target.value))
                          }
                        />
                      )}
                    </ShownDefault>
                    <InputGroupAddon align="inline-end">%</InputGroupAddon>
                  </InputGroup>
                </SettingsRow>
              )}
            />

            <Controller
              control={form.control}
              name="memory.freshTailSize"
              render={({ field, fieldState }) => (
                <SettingsRow
                  label={t('memory.settings.freshTailSize.label')}
                  description={t('memory.settings.freshTailSize.description')}
                  error={fieldState.error}
                >
                  <ShownDefault
                    value={field.value}
                    fallback={SETTING_DEFAULTS.memory.freshTailSize}
                    onBlur={field.onBlur}
                  >
                    {(shown) => (
                      <Input
                        type="number"
                        min={2}
                        max={24}
                        className="w-20"
                        {...field}
                        {...shown}
                        onChange={(e) => field.onChange(Number(e.target.value))}
                      />
                    )}
                  </ShownDefault>
                </SettingsRow>
              )}
            />
          </>
        )}
      </SettingsSection>
    </div>
  )
}
