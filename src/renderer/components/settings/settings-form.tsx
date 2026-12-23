import { SettingsSchema } from '@actovia/shared/schemas/settings-schema'
import { zodResolver } from '@hookform/resolvers/zod'
import { lazy, Suspense, useEffect, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigationType } from 'react-router'

import { Spinner } from '@/components/ui/spinner'
import { useSettings } from '@/hooks/use-settings'
import { useSettingsAutosave } from '@/hooks/use-settings-autosave'
import { useSettingsTab } from '@/hooks/use-settings-tab'
import { EASE_OUT_CURVE } from '@/lib/motion'
import { isMotionReduced } from '@/lib/reduced-motion'
import { cn } from '@/lib/utils'

import { ChatAudit } from './settings-form/chat-audit'
import { ComputerUse } from './settings-form/computer-use'
import { DataControls } from './settings-form/data-controls'
import { DeepResearch } from './settings-form/deep-research'
import { Devices } from './settings-form/devices'
import { Discover } from './settings-form/discover'
import { General } from './settings-form/generals'
import { KeyboardShortcuts } from './settings-form/keyboard-shortcuts'
import { KnowledgeBase } from './settings-form/knowledge-base'
import { Logger } from './settings-form/logger'
import { McpServers } from './settings-form/mcp-servers'
import { MemorySettings } from './settings-form/memory'
import { Personality } from './settings-form/personality'
import { PhilharmonicSettings } from './settings-form/philharmonic'
import { Profile } from './settings-form/profile'
import { ProvidersTabs } from './settings-form/providers-tabs'
import { S3 } from './settings-form/s3'
import { SkillsMarketSetting } from './settings-form/skills-market'
import { SystemInfo } from './settings-form/system-info'
import { Tools } from './settings-form/tools'
import { Voice } from './settings-form/voice'
import { PAGE_ENTER } from './settings-kit'
import {
  NAV_TITLE_KEYS,
  SettingsLabel,
  loadToolCardPreview
} from './settings-menu'
import {
  SETTINGS_SEARCH_KEYS,
  SETTINGS_SEARCH_NAMESPACES
} from './settings-search'

const ToolCardPreview = loadToolCardPreview ? lazy(loadToolCardPreview) : null

export function SettingsForm() {
  const { t } = useTranslation(SETTINGS_SEARCH_NAMESPACES)
  const { data: settings } = useSettings()
  const [activeTitle, , activeSetting] = useSettingsTab()
  const { key: locationKey, state } = useLocation()
  const navigationType = useNavigationType()
  const flashDestination =
    navigationType === 'REPLACE' && state?.fromSettingsSearch === true
  const formElement = useRef<HTMLFormElement>(null)
  const destination = SETTINGS_SEARCH_KEYS[activeTitle]?.find(
    (key) => key === activeSetting
  )
  const destinationLabel = destination ? t(destination) : null

  useEffect(() => {
    if (!destinationLabel) return
    const target = formElement.current?.querySelector<HTMLElement>(
      `[data-setting-label="${CSS.escape(destinationLabel)}"]`
    )
    if (!target) return
    target.scrollIntoView({
      block: 'center',
      inline: 'nearest',
      behavior: 'instant'
    })
    target.focus({ preventScroll: true })
    if (!flashDestination || isMotionReduced()) return
    const animation = target.animate([{ opacity: 0.85 }, { opacity: 0 }], {
      pseudoElement: '::after',
      duration: 250,
      easing: `cubic-bezier(${EASE_OUT_CURVE.join(',')})`
    })
    return () => animation.cancel()
  }, [activeTitle, destinationLabel, flashDestination, locationKey])

  const form = useForm({
    resolver: zodResolver(SettingsSchema),
    values: settings,
    resetOptions: { keepDirtyValues: true }
  })

  // Per-field autosave. `flushNow` fires the pending save immediately so a text
  // input persists the instant focus leaves it (`onBlur` bubbles from any
  // input/textarea in the form); Switch/Select changes settle on their own.
  const { flushNow } = useSettingsAutosave(form)

  return (
    <form
      ref={formElement}
      className="mx-auto flex w-full max-w-3xl flex-1 flex-col"
      onBlur={(e) => {
        const el = e.target as HTMLElement
        if (
          el.tagName === 'INPUT' ||
          el.tagName === 'TEXTAREA' ||
          el.isContentEditable
        ) {
          flushNow()
        }
      }}
    >
      {/* Keyed by tab, so each page arrives rather than cutting in. */}
      <div
        key={activeTitle}
        className={cn('flex flex-1 flex-col gap-8', PAGE_ENTER)}
      >
        <h1 className="text-lg font-semibold tracking-tight" data-ui-label="">
          {t(NAV_TITLE_KEYS[activeTitle])}
        </h1>

        {activeTitle === SettingsLabel.Profile && <Profile form={form} />}

        {activeTitle === SettingsLabel.General && <General form={form} />}

        {activeTitle === SettingsLabel.Personality && (
          <Personality form={form} />
        )}

        {activeTitle === SettingsLabel.AiProviders && (
          <ProvidersTabs form={form} />
        )}

        {activeTitle === SettingsLabel.AmazonS3 && <S3 form={form} />}

        {activeTitle === SettingsLabel.Voice && <Voice form={form} />}

        {activeTitle === SettingsLabel.DeepResearch && (
          <DeepResearch form={form} />
        )}

        {activeTitle === SettingsLabel.Memory && (
          <MemorySettings
            form={form}
            openManagerOnMount={
              navigationType === 'PUSH' && state?.openMemoryManager === true
            }
          />
        )}

        {activeTitle === SettingsLabel.Discover && <Discover form={form} />}

        {activeTitle === SettingsLabel.BuiltinTools && <Tools form={form} />}

        {activeTitle === SettingsLabel.SkillsMarket && <SkillsMarketSetting />}

        {activeTitle === SettingsLabel.McpServers && <McpServers />}

        {activeTitle === SettingsLabel.KnowledgeBase && (
          <KnowledgeBase form={form} />
        )}

        {activeTitle === SettingsLabel.Philharmonic && (
          <PhilharmonicSettings form={form} />
        )}

        {activeTitle === SettingsLabel.ComputerUse && (
          <ComputerUse form={form} />
        )}

        {activeTitle === SettingsLabel.DataControls && <DataControls />}

        {activeTitle === SettingsLabel.Logger && <Logger />}

        {activeTitle === SettingsLabel.ChatAudit && <ChatAudit />}
        {activeTitle === SettingsLabel.ToolCardPreview && ToolCardPreview && (
          <Suspense fallback={<Spinner />}>
            <ToolCardPreview />
          </Suspense>
        )}
        {activeTitle === SettingsLabel.Devices && <Devices />}

        {activeTitle === SettingsLabel.KeyboardShortcuts && (
          <KeyboardShortcuts />
        )}

        {activeTitle === SettingsLabel.AboutActovia && (
          <SystemInfo form={form} />
        )}
      </div>
    </form>
  )
}
