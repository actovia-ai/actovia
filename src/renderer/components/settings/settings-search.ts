import { IS_WEB_CLIENT } from '@actovia/shared/constants/systems'
import {
  GROUP_TITLE_KEYS,
  TOOL_REGISTRY
} from '@actovia/shared/constants/tools'
import type { ParseKeys } from 'i18next'

import {
  CATEGORY_TITLE_KEYS,
  SHORTCUT_MAP
} from '@/hooks/use-keyboard-shortcuts'

import { SettingsLabel } from './settings-menu'

export const SETTINGS_SEARCH_NAMESPACES = [
  'settings',
  'computerUse',
  'deepResearch',
  'discover',
  'knowledgeBase',
  'lock',
  'philharmonic'
] as const

export type SettingsSearchKey = ParseKeys<typeof SETTINGS_SEARCH_NAMESPACES>

// Only index headings and rows that are rendered when their page opens.
// Landing on a search result must not enable a feature or open a dialog.
export const SETTINGS_SEARCH_KEYS: Partial<
  Record<SettingsLabel, readonly SettingsSearchKey[]>
> = {
  [SettingsLabel.General]: [
    'general.theme.label',
    'general.colorTone.label',
    'general.reduceMotion.label',
    'general.language.label',
    ...(IS_WEB_CLIENT
      ? []
      : ([
          'general.runOnStartup.label',
          'general.menuBar.label',
          'lock:privacy.title'
        ] as const))
  ],
  [SettingsLabel.Profile]: [
    'profile.insights.sectionTitle',
    'profile.topModels.sectionTitle'
  ],
  [SettingsLabel.KeyboardShortcuts]: [
    ...Object.values(CATEGORY_TITLE_KEYS),
    ...SHORTCUT_MAP.map((shortcut) => shortcut.labelKey)
  ],
  [SettingsLabel.AiProviders]: ['providers.keys.sectionTitle'],
  [SettingsLabel.Personality]: [
    'personality.sections.style',
    'personality.baseStyle.label',
    'personality.warm',
    'personality.enthusiastic',
    'personality.headersAndLists',
    'personality.emoji',
    'personality.interactiveUI.label',
    'personality.customInstructions.label',
    'personality.nickname.label',
    'personality.occupation.label',
    'personality.aboutYou.label'
  ],
  [SettingsLabel.Memory]: [
    'memory.settings.autoCapture.label',
    'memory.settings.useInChat.label',
    'memory.settings.lcmEnabled.label'
  ],
  [SettingsLabel.Philharmonic]: [
    'philharmonic:runtimeSettings.limits',
    'philharmonic:runtimeSettings.maxRunning.label',
    'philharmonic:runtimeSettings.pmMaxToolCalls.label',
    'philharmonic:runtimeSettings.staffMaxToolCalls.label',
    'philharmonic:runtimeSettings.failureLimit.label',
    'philharmonic:runtimeSettings.autoModelRouting.label'
  ],
  [SettingsLabel.BuiltinTools]: [
    ...Object.values(GROUP_TITLE_KEYS),
    ...TOOL_REGISTRY.map((tool) => tool.labelKey)
  ],
  [SettingsLabel.DeepResearch]: [
    'deepResearch:form.breadth.label',
    'deepResearch:form.depth.label'
  ],
  [SettingsLabel.ComputerUse]: [
    'computerUse:desktopTitle',
    'computerUse:enable.label',
    'computerUse:browser.title'
  ],
  [SettingsLabel.Voice]: [
    'tools.voice.speechToTextModel.label',
    'tools.voice.textToSpeechModel.label',
    'tools.voice.textToSpeechVoice.label',
    'tools.voice.outputFormat.label',
    'tools.voice.speed.label'
  ],
  [SettingsLabel.Discover]: [
    'discover:enable.label',
    'discover:topicCount.label',
    'discover:articlesPerTopic.label'
  ],
  [SettingsLabel.KnowledgeBase]: [
    'knowledgeBase:serverUrl.label',
    'knowledgeBase:apiKey.label',
    'knowledgeBase:queryMode.label',
    'knowledgeBase:connection.label'
  ],
  [SettingsLabel.DataControls]: [
    'dataControls.sections.backups',
    'dataControls.autoBackup.label',
    'dataControls.lastBackup.label',
    'dataControls.export.label',
    'dataControls.import.label',
    'dataControls.delete.label'
  ],
  [SettingsLabel.AmazonS3]: [
    'tools.s3.region.label',
    'tools.s3.bucket.label',
    'tools.s3.accessKeyId.label',
    'tools.s3.secretAccessKey.label'
  ],
  [SettingsLabel.ChatAudit]: [
    'chatAudit.snapshot.title',
    'chatAudit.presets.title',
    'chatAudit.query.title'
  ],
  [SettingsLabel.AboutActovia]: [
    'about.version',
    'about.autoUpdate.label',
    'about.sections.runtime',
    'about.sections.links'
  ]
}
