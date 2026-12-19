import { IS_WEB_CLIENT } from '@actovia/shared/constants/systems'
import {
  CloudIcon,
  CogIcon,
  DatabaseIcon,
  HammerIcon,
  InformationCircleIcon,
  KeyboardIcon,
  NetworkIcon,
  Scroll01Icon,
  ShoppingBagIcon,
  TelescopeIcon,
  UserIcon,
  Wrench01Icon,
  MousePointer2,
  CircleUserRound,
  MicIcon,
  CompassIcon,
  MonitorSmartphoneIcon,
  SparklesIcon,
  BrainCircuitIcon,
  SourceCodeIcon,
  MusicNote01Icon
} from '@hugeicons/core-free-icons'
import type { ParseKeys } from 'i18next'

export enum SettingsLabel {
  Profile = 'Profile',
  General = 'General',
  Personality = 'Personality',
  AiProviders = 'AI Providers',
  AmazonS3 = 'AWS S3',
  McpServers = 'MCP Servers',
  SkillsMarket = 'Skills Market',
  KnowledgeBase = 'Knowledge Base',
  BuiltinTools = 'Built-in Tools',
  Memory = 'Memory',
  Discover = 'Discover',
  Voice = 'Voice',
  DeepResearch = 'Deep Research',
  ComputerUse = 'Computer Use',
  Agents = 'Agents',
  Philharmonic = 'Philharmonic',
  DataControls = 'Data Controls',
  Logger = 'Logger',
  ChatAudit = 'Chat Audit',
  ToolCardPreview = 'Tool Card Preview',
  Devices = 'Devices',
  KeyboardShortcuts = 'Keyboard Shortcuts',
  AboutActovia = 'About Actovia'
}

export type SettingsPage = SettingsLabel

/**
 * i18n key for each tab's display title, keyed by the same stable
 * `SettingsLabel` identifier already used for comparisons and deep-link
 * slugs (`SETTINGS_TAB_SLUGS` in `use-settings-tab.ts`). `SettingsLabel`'s
 * own string VALUES stay English display text used only as internal
 * comparison identifiers (`activeTitle === SettingsLabel.Profile` etc,
 * throughout the settings tree) — they are never rendered directly;
 * `settings-form.tsx` and `settings-sidebar.tsx` render
 * `t(NAV_TITLE_KEYS[label])` instead. `as const satisfies Record<...>`
 * keeps every value's exact literal key type (so
 * `t(NAV_TITLE_KEYS[x])` type-checks with no cast) while still forcing a
 * compile error if a member is missing or a key doesn't exist in the
 * catalog.
 */
export const NAV_TITLE_KEYS = {
  [SettingsLabel.Profile]: 'nav.profile.title',
  [SettingsLabel.General]: 'nav.general.title',
  [SettingsLabel.Personality]: 'nav.personality.title',
  [SettingsLabel.AiProviders]: 'nav.aiProviders.title',
  [SettingsLabel.AmazonS3]: 'nav.amazonS3.title',
  [SettingsLabel.McpServers]: 'nav.mcpServers.title',
  [SettingsLabel.SkillsMarket]: 'nav.skillsMarket.title',
  [SettingsLabel.KnowledgeBase]: 'nav.knowledgeBase.title',
  [SettingsLabel.BuiltinTools]: 'nav.builtinTools.title',
  [SettingsLabel.Memory]: 'nav.memory.title',
  [SettingsLabel.Discover]: 'nav.discover.title',
  [SettingsLabel.Voice]: 'nav.voice.title',
  [SettingsLabel.DeepResearch]: 'nav.deepResearch.title',
  [SettingsLabel.ComputerUse]: 'nav.computerUse.title',
  [SettingsLabel.Agents]: 'nav.agents.title',
  [SettingsLabel.Philharmonic]: 'nav.philharmonic.title',
  [SettingsLabel.DataControls]: 'nav.dataControls.title',
  [SettingsLabel.Logger]: 'nav.logger.title',
  [SettingsLabel.ChatAudit]: 'nav.chatAudit.title',
  [SettingsLabel.ToolCardPreview]: 'nav.toolCardPreview.title',
  [SettingsLabel.Devices]: 'nav.devices.title',
  [SettingsLabel.KeyboardShortcuts]: 'nav.keyboardShortcuts.title',
  [SettingsLabel.AboutActovia]: 'nav.about.title'
} as const satisfies Record<SettingsLabel, ParseKeys<'settings'>>

// Flat menu — every entry is a top-level page. The content-side Cards provide
// the visual grouping, so the sidebar has no expandable second level. The final
// group has no label — it holds "About", pinned to the bottom.
// `label` holds a settings.json key path (empty string for the unlabeled
// group), not display text — settings-sidebar.tsx renders `t(group.label)`.
const allMenus = {
  navMain: [
    {
      label: 'nav.group.personal',
      items: [
        { title: SettingsLabel.General, icon: CogIcon },
        { title: SettingsLabel.Profile, icon: CircleUserRound },
        { title: SettingsLabel.KeyboardShortcuts, icon: KeyboardIcon }
      ]
    },
    {
      label: 'nav.group.aiTools',
      items: [
        { title: SettingsLabel.AiProviders, icon: SparklesIcon },
        { title: SettingsLabel.Personality, icon: UserIcon },
        { title: SettingsLabel.Memory, icon: BrainCircuitIcon },
        { title: SettingsLabel.Philharmonic, icon: MusicNote01Icon },
        { title: SettingsLabel.BuiltinTools, icon: Wrench01Icon },
        { title: SettingsLabel.DeepResearch, icon: TelescopeIcon },
        { title: SettingsLabel.ComputerUse, icon: MousePointer2 },
        { title: SettingsLabel.Voice, icon: MicIcon },
        { title: SettingsLabel.Discover, icon: CompassIcon }
      ]
    },
    {
      // Connections to external knowledge, tools and paired devices.
      label: 'nav.group.integrations',
      items: [
        { title: SettingsLabel.KnowledgeBase, icon: NetworkIcon },
        { title: SettingsLabel.McpServers, icon: HammerIcon },
        { title: SettingsLabel.SkillsMarket, icon: ShoppingBagIcon },
        { title: SettingsLabel.Devices, icon: MonitorSmartphoneIcon }
      ]
    },
    {
      // Where the user's data lives and how it moves in and out.
      label: 'nav.group.storage',
      items: [
        { title: SettingsLabel.DataControls, icon: DatabaseIcon },
        { title: SettingsLabel.AmazonS3, icon: CloudIcon }
      ]
    },
    {
      label: 'nav.group.developer',
      items: [
        { title: SettingsLabel.Logger, icon: Scroll01Icon },
        { title: SettingsLabel.ChatAudit, icon: DatabaseIcon },
        { title: SettingsLabel.ToolCardPreview, icon: SourceCodeIcon }
      ]
    },
    {
      label: '',
      items: [
        { title: SettingsLabel.AboutActovia, icon: InformationCircleIcon }
      ]
    }
  ]
} as const

const NATIVE_SETTINGS = new Set<SettingsLabel>([
  SettingsLabel.AboutActovia,
  SettingsLabel.Logger,
  SettingsLabel.ChatAudit,
  SettingsLabel.DataControls,
  SettingsLabel.KeyboardShortcuts,
  SettingsLabel.ComputerUse
])

export const loadToolCardPreview =
  (import.meta.env.DEV && !IS_WEB_CLIENT) ||
  import.meta.env.VITE_TOOL_CARD_PREVIEW_TEST === '1'
    ? () => import('./settings-form/tool-card-preview')
    : null

export function settingsPageAvailable(page: SettingsLabel) {
  if (page === SettingsLabel.ToolCardPreview)
    return loadToolCardPreview !== null
  return !IS_WEB_CLIENT || !NATIVE_SETTINGS.has(page)
}

export const menus = {
  navMain: allMenus.navMain
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => settingsPageAvailable(item.title))
    }))
    .filter((group) => group.items.length > 0)
}
