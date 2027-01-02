/**
 * Stable, semantic test ids ("checkpoints") for key interactive elements.
 *
 * Single source of truth: components apply these via `data-testid={TEST_IDS.…}`
 * and Playwright tests reference the same constants via `getByTestId(...)`.
 * The value mirrors the object path (camelCase → kebab-case), e.g.
 * `TEST_IDS.lock.pinInput` → `'lock.pin-input'`. Ids are a durable contract:
 * once added, do not rename or regenerate them. The linkage test
 * (`test-ids.linkage.test.ts`) enforces that every id is applied in source and
 * referenced by a test.
 */
export const TEST_IDS = {
  lock: {
    pinInput: 'lock.pin-input',
    touchIdButton: 'lock.touch-id-button',
    enablePinInput: 'lock.enable-pin-input',
    confirmPinInput: 'lock.confirm-pin-input',
    idleSelect: 'lock.idle-select',
    removeButton: 'lock.remove-button',
    removePinInput: 'lock.remove-pin-input'
  },
  gallery: {
    thumbnail: 'gallery.thumbnail',
    lightboxClose: 'gallery.lightbox-close',
    lightboxPrev: 'gallery.lightbox-prev',
    lightboxNext: 'gallery.lightbox-next',
    lightboxDot: 'gallery.lightbox-dot',
    /** In the lightbox's toolbar: saves the image on the stage. */
    lightboxDownload: 'gallery.lightbox-download'
  },
  /**
   * An image in the transcript (sent, generated, a search result's): the
   * download button at its corner on hover/focus, and the one in the zoomed
   * view's toolbar.
   */
  attachment: {
    download: 'attachment.download',
    zoomDownload: 'attachment.zoom-download'
  },
  video: {
    card: 'video.card'
  },
  mapItinerary: {
    fullscreenButton: 'map-itinerary.fullscreen-button',
    placeRow: 'map-itinerary.place-row'
  },
  schedule: {
    page: 'schedule.page',
    composer: 'schedule.composer',
    example: 'schedule.example',
    tab: 'schedule.tab',
    taskCard: 'schedule.task-card',
    cancelButton: 'schedule.cancel-button',
    archiveDialog: 'schedule.archive-dialog',
    archiveConfirmButton: 'schedule.archive-confirm-button',
    restoreButton: 'schedule.restore-button',
    editButton: 'schedule.edit-button',
    originLink: 'schedule.origin-link',
    originDeleted: 'schedule.origin-deleted'
  },
  skillsMarket: {
    searchInput: 'skills-market.search-input',
    viewToggle: 'skills-market.view-toggle',
    discoverTab: 'skills-market.discover-tab',
    installedTab: 'skills-market.installed-tab',
    row: 'skills-market.row',
    expandGroupButton: 'skills-market.expand-group-button',
    curatedOwnerButton: 'skills-market.curated-owner-button',
    loadMoreButton: 'skills-market.load-more-button',
    backButton: 'skills-market.back-button',
    installButton: 'skills-market.install-button',
    uninstallButton: 'skills-market.uninstall-button',
    confirmUninstallButton: 'skills-market.confirm-uninstall-button',
    activeSwitch: 'skills-market.active-switch',
    auditPanel: 'skills-market.audit-panel',
    cliCommand: 'skills-market.cli-command',
    copyCommandButton: 'skills-market.copy-command-button',
    agentsBanner: 'skills-market.agents-banner',
    agentsUseDirectlySwitch: 'skills-market.agents-use-directly-switch',
    agentsMergeButton: 'skills-market.agents-merge-button',
    agentsDismissButton: 'skills-market.agents-dismiss-button',
    agentsConfirmMergeButton: 'skills-market.agents-confirm-merge-button'
  },
  chatAudit: {
    buildButton: 'chat-audit.build-button',
    openFolderButton: 'chat-audit.open-folder-button',
    presetButton: 'chat-audit.preset-button',
    sqlInput: 'chat-audit.sql-input',
    runButton: 'chat-audit.run-button',
    resultsTable: 'chat-audit.results-table',
    downloadCsvButton: 'chat-audit.download-csv-button'
  },
  devices: {
    pairButton: 'devices.pair-button',
    qrCode: 'devices.qr-code',
    copyLinkButton: 'devices.copy-link-button',
    cancelPairingButton: 'devices.cancel-pairing-button',
    deviceRow: 'devices.device-row',
    revokeButton: 'devices.revoke-button',
    renameButton: 'devices.rename-button',
    resetButton: 'devices.reset-button',
    testPushButton: 'devices.test-push-button',
    /** The notice shown while the certificate's key does not decrypt. */
    certificateUnreadable: 'devices.certificate-unreadable',
    /** In that notice: Reset all, the way back. */
    certificateResetButton: 'devices.certificate-reset-button'
  },
  webAccess: {
    origin: 'web-access.origin',
    enabled: 'web-access.enabled',
    save: 'web-access.save',
    pair: 'web-access.pair',
    pairingCode: 'web-access.pairing-code',
    copyCode: 'web-access.copy-code',
    cancelPairing: 'web-access.cancel-pairing'
  },
  webTerminal: {
    downloadSource: 'web-terminal.download-source',
    gate: 'web-terminal.gate',
    name: 'web-terminal.name',
    code: 'web-terminal.code',
    connect: 'web-terminal.connect',
    retry: 'web-terminal.retry',
    forget: 'web-terminal.forget',
    lock: 'web-terminal.lock'
  },
  knowledgeBase: {
    testConnectionButton: 'knowledge-base.test-connection-button',
    reindexButton: 'knowledge-base.reindex-button',
    addButton: 'knowledge-base.add-button',
    docDialog: 'knowledge-base.doc-dialog',
    docTitleInput: 'knowledge-base.doc-title-input',
    docContentInput: 'knowledge-base.doc-content-input',
    docSaveButton: 'knowledge-base.doc-save-button'
  },
  discover: {
    enableToggle: 'discover.enable-toggle',
    section: 'discover.section'
  },
  computerUse: {
    browserEnabled: 'computer-use.browser-enabled',
    browserHeaded: 'computer-use.browser-headed',
    enableToggle: 'computer-use.enable-toggle',
    stopButton: 'computer-use.stop-button',
    continueButton: 'computer-use.continue-button'
  },
  philharmonicControls: {
    input: 'philharmonic-controls.input',
    menu: 'philharmonic-controls.menu',
    option: 'philharmonic-controls.option',
    mention: 'philharmonic-controls.mention',
    briefButton: 'philharmonic-controls.brief-button',
    briefDialog: 'philharmonic-controls.brief-dialog',
    briefInput: 'philharmonic-controls.brief-input',
    briefSave: 'philharmonic-controls.brief-save',
    briefReload: 'philharmonic-controls.brief-reload',
    briefEdit: 'philharmonic-controls.brief-edit'
  },
  philharmonicSettings: {
    maxRunning: 'philharmonic-settings.max-running',
    failureLimit: 'philharmonic-settings.failure-limit',
    autoModelRouting: 'philharmonic-settings.auto-model-routing'
  },
  logger: {
    scopeSelect: 'logger.scope-select',
    traceBadge: 'logger.trace-badge',
    traceFilterChip: 'logger.trace-filter-chip',
    searchInput: 'logger.search-input',
    liveToggle: 'logger.live-toggle',
    chart: 'logger.chart',
    chartBar: 'logger.chart-bar',
    levelToggle: 'logger.level-toggle',
    windowChip: 'logger.window-chip',
    row: 'logger.row',
    detailSheet: 'logger.detail-sheet',
    detailPrev: 'logger.detail-prev',
    detailNext: 'logger.detail-next',
    linesAround: 'logger.lines-around',
    copyForAi: 'logger.copy-for-ai'
  },
  chatToc: {
    rail: 'chat-toc.rail',
    entry: 'chat-toc.entry'
  },
  settings: {
    reduceMotion: 'settings.reduce-motion',
    themeMode: 'settings.theme-mode',
    colorTone: 'settings.color-tone',
    languageSelect: 'settings.language-select',
    interactiveUiIntensity: 'settings.interactive-ui-intensity',
    search: 'settings.search',
    /** One per page in the Settings sidebar; `data-tab` is its `SettingsLabel`. */
    navItem: 'settings.nav-item'
  },
  library: {
    page: 'artifacts.page',
    card: 'artifacts.card',
    /** A card's picture of its page: the sandbox frame, scaled down. */
    preview: 'artifacts.preview',
    search: 'artifacts.search'
  },
  chatLayout: {
    scheduled: 'chat-layout.scheduled',
    workspaceSwitcher: 'chat-layout.workspace-switcher',
    workspaceChat: 'chat-layout.workspace-chat',
    workspacePhilharmonic: 'chat-layout.workspace-philharmonic',
    library: 'chat-layout.artifacts',
    searchButton: 'chat-layout.search-button',
    newChat: 'chat-layout.new-chat',
    account: 'chat-layout.account',
    accountSettings: 'chat-layout.account-settings',
    /** In the account menu: opens the "Actovia everywhere" dialog. */
    accountApps: 'chat-layout.account-apps',
    /** In the account menu, while a PIN is set: locks the app now. */
    accountLock: 'chat-layout.account-lock',
    /** Above the account menu while a downloaded update waits for a restart. */
    updateReady: 'chat-layout.update-ready',
    updateRestart: 'chat-layout.update-restart',
    /** On the header's sidebar toggle, while the sidebar is away. */
    updateDot: 'chat-layout.update-dot',
    /** The "Actovia everywhere" dialog (iPhone, Health, CLI). */
    appsDialog: 'chat-layout.apps-dialog',
    /** In that dialog: Settings → Devices, to pair an iPhone. */
    appsPairPhone: 'chat-layout.apps-pair-phone',
    /** One per chat in the sidebar: the "…" that opens its menu. */
    historyItemMenu: 'chat-layout.history-item-menu',
    /** A Chat with an active scheduled task. */
    scheduledChatIcon: 'chat-layout.scheduled-chat-icon',
    /** In that menu: puts the conversation's id on the clipboard. */
    copyChatId: 'chat-layout.copy-chat-id'
  },
  philharmonic: {
    changeIcon: 'philharmonic.change-icon',
    copyConversationId: 'philharmonic.copy-conversation-id',
    monitorCharts: 'philharmonic.monitor-charts',
    monitorPlan: 'philharmonic.monitor-plan',
    emojiPicker: 'philharmonic.emoji-picker',
    emojiOption: 'philharmonic.emoji-option',
    newGroup: 'philharmonic.new-group',
    membersToggle: 'philharmonic.members-toggle',
    contextToggle: 'philharmonic.context-toggle',
    planToggle: 'philharmonic.plan-toggle',
    resourcesPanel: 'philharmonic.resources-panel',
    resourcesTab: 'philharmonic.resources-tab',
    resourcesMenu: 'philharmonic.resources-menu',
    finalOutputItem: 'philharmonic.final-output-item',
    finalOutputFolder: 'philharmonic.final-output-folder',
    contextSection: 'philharmonic.context-section',
    /** Under a PM message: opens the round's decision process. */
    decisionToggle: 'philharmonic.decision-toggle',
    /** A PM's live thought stream, folded while the round is running. */
    questionAttach: 'philharmonic.question-attach',
    activityToggle: 'philharmonic.activity-toggle',
    codingActivity: 'philharmonic.coding-activity',
    codingChanges: 'philharmonic.coding-changes',
    codingPatch: 'philharmonic.coding-patch',
    liveThinkingToggle: 'philharmonic.live-thinking-toggle',
    /** The PM's question to the owner, saved in the transcript (`data-status`). */
    questionCard: 'philharmonic.question-card',
    /** A pending question's suggested answer. */
    questionOption: 'philharmonic.question-option',
    /** A pending question's free-text answer and its Send. */
    questionInput: 'philharmonic.question-input',
    questionSend: 'philharmonic.question-send'
  },
  providerModels: {
    refreshButton: 'provider-models.refresh-button',
    modelSelect: 'provider-models.model-select',
    /** The refresh refused: a saved key cannot go to an unsaved base URL. */
    reenterError: 'provider-models.reenter-error'
  },
  /**
   * Stored secrets in Settings. Every key input carries `data-field="<settings
   * path>"` and, while it shows a saved key's mask, `data-masked="true"`.
   */
  secrets: {
    keyInput: 'secrets.key-input',
    /** Under a key input whose saved key was cleared or can't be read. */
    reenterPrompt: 'secrets.reenter-prompt',
    /** Under a base-URL field whose key is saved: changing it clears the key. */
    destinationHint: 'secrets.destination-hint',
    /** Settings → General: the keychain is unavailable. */
    encryptionNotice: 'secrets.encryption-notice',
    /** Settings → General: the keys that need entering again. */
    reentryNotice: 'secrets.reentry-notice'
  },
  /** Settings → MCP Servers, the server form. */
  mcpServers: {
    recommendation: 'mcp-servers.recommendation',
    search: 'mcp-servers.search',
    preview: 'mcp-servers.preview',
    website: 'mcp-servers.website',
    /** The stdio server's environment variables (JSON). */
    envInput: 'mcp-servers.env-input',
    /** A field the server refused (`data-field`: url, args, env, headers…). */
    fieldError: 'mcp-servers.field-error',
    /** Shown while a stdio server's args hold a secret (`ps` shows args). */
    argsSecretNotice: 'mcp-servers.args-secret-notice'
  },
  chat: {
    /** One per assistant message (= one per run). */
    messageAction: 'chat.message-action',
    /** The header of a run's thinking timeline: opens on its steps. */
    timelineToggle: 'chat.timeline-toggle',
    /**
     * A file a turn wrote or edited in the chat's workspace: its card, the
     * card's actions, the Quick look dialog, and a path in an answer that
     * names such a file (a link that opens it).
     */
    workspaceFile: {
      card: 'chat.workspace-file.card',
      open: 'chat.workspace-file.open',
      reveal: 'chat.workspace-file.reveal',
      quickLook: 'chat.workspace-file.quick-look',
      preview: 'chat.workspace-file.preview',
      pathLink: 'chat.workspace-file.path-link'
    },
    /** In that bar: asks the last question again, as a comparison. */
    regenerate: 'chat.regenerate',
    /**
     * At the foot of a run whose tool call waits for the user's approval (a
     * secret outside Actovia): the card, its two answers, and the settled
     * state (`data-state`: allowed | denied | timed_out | stopped | expired).
     */
    approval: {
      card: 'chat.approval.card',
      allow: 'chat.approval.allow',
      deny: 'chat.approval.deny',
      state: 'chat.approval.state',
      details: 'chat.approval.details'
    },
    /** Over text selected in a message: asks about it (see composer.quote). */
    ask: {
      button: 'chat.ask.button'
    },
    followUp: {
      prompt: 'chat.follow-up.prompt',
      schedule: 'chat.follow-up.schedule'
    },
    /**
     * In a user bubble whose message was asked from the phone's Health
     * workspace: the chips of the numbers it carried, and what they open.
     */
    health: {
      trigger: 'chat.health.trigger',
      details: 'chat.health.details'
    },
    /**
     * A regenerate group: "Use this one" over each of the two answers (and
     * the tab of each, in a narrow window), the link to the answer not kept,
     * and "Use this instead" in the dialog it opens.
     */
    compare: {
      useThis: 'chat.compare.use-this',
      tab: 'chat.compare.tab',
      otherVersionLink: 'chat.compare.other-version-link',
      useInstead: 'chat.compare.use-instead'
    },
    /** At the foot of a run that changed memory (the `update_memory` tool). */
    memoryStrip: {
      root: 'chat.memory-strip.root',
      toggle: 'chat.memory-strip.toggle',
      undo: 'chat.memory-strip.undo'
    },
    /** At the foot of a run that used memories: the line and its popover. */
    usedMemories: {
      trigger: 'chat.used-memories.trigger',
      popover: 'chat.used-memories.popover',
      /** One per entry in the popover. */
      wrong: 'chat.used-memories.wrong',
      openSettings: 'chat.used-memories.open-settings'
    },
    /** A remote markdown image that has not been loaded yet (see remote-image.tsx). */
    remoteImage: {
      placeholder: 'chat.remote-image.placeholder',
      loadButton: 'chat.remote-image.load-button'
    },
    /** The phase-2 blocks drawn in a reply: steps, the stock chart, the entity link and its panel (chat/interactive/). */
    richBlocks: {
      steps: 'chat.rich-blocks.steps',
      step: 'chat.rich-blocks.step',
      stepImage: 'chat.rich-blocks.step-image',
      stock: 'chat.rich-blocks.stock',
      stockFrame: 'chat.rich-blocks.stock-frame',
      stockFallback: 'chat.rich-blocks.stock-fallback',
      entityLink: 'chat.rich-blocks.entity-link',
      entityPanel: 'chat.rich-blocks.entity-panel'
    },
    interactiveUi: {
      block: 'chat.interactive-ui.block',
      choice: 'chat.interactive-ui.choice',
      select: 'chat.interactive-ui.select',
      details: 'chat.interactive-ui.details',
      toggle: 'chat.interactive-ui.toggle',
      illustration: 'chat.interactive-ui.illustration',
      fallback: 'chat.interactive-ui.fallback',
      fallbackToggle: 'chat.interactive-ui.fallback-toggle'
    },
    /** The chat header (chat/header/): the history arrows, the title group, the panel toggle. */
    header: {
      back: 'chat.header.back',
      forward: 'chat.header.forward',
      title: 'chat.header.title',
      modelChip: 'chat.header.model-chip',
      /** One per model in the chip's list (`data-model` holds the id). */
      modelOption: 'chat.header.model-option',
      menu: 'chat.header.menu',
      panelToggle: 'chat.header.panel-toggle',
      /** How full the chat's context is; opens the panel on Context (ISSUE-235). */
      contextRing: 'chat.header.context-ring'
    },
    /** The header's files / tools / sources panel (chat/panel/): its root, a section tab, a row, the empty line. */
    panel: {
      root: 'chat.panel.root',
      tab: 'chat.panel.tab',
      item: 'chat.panel.item',
      empty: 'chat.panel.empty',
      /** The Context section: the bar, a row per part, the foot. */
      contextSection: 'chat.panel.context-section'
    }
  },
  composer: {
    mcpMentionMenu: 'composer.mcp-mention-menu',
    mcpMentionOption: 'composer.mcp-mention-option',
    mcpMention: 'composer.mcp-mention',
    /** The text selected in a message, over the field, and its ✕. */
    quote: 'composer.quote',
    quoteRemove: 'composer.quote-remove',
    reasoningEffortItem: 'composer.reasoning-effort-item',
    reasoningEffortLevel: 'composer.reasoning-effort-level',
    textarea: 'composer.textarea'
  },
  findInPage: {
    input: 'find-in-page.input',
    previousButton: 'find-in-page.previous-button',
    nextButton: 'find-in-page.next-button',
    closeButton: 'find-in-page.close-button'
  },
  weatherCard: {
    /** The Details / Less toggle at the card's foot. */
    details: 'weather-card.details',
    /** The readings grid, visible only once the card is open. */
    readings: 'weather-card.readings'
  },
  /** The `image_generation` tool's card in a chat. */
  imageGeneration: {
    /** One frame (its `data-state`: generating / complete / error). */
    card: 'image-generation.card'
  },
  /** Settings → Memory. */
  memorySettings: {
    manage: 'memory-settings.manage',
    composer: 'memory-settings.composer',
    new: 'memory-settings.new',
    saveDraft: 'memory-settings.save-draft',
    toggle: 'memory-settings.toggle',
    /** Retry on the stored-memories list after its read failed. */
    retry: 'memory-settings.retry'
  },
  /** Settings → Built-in Tools. Each carries `data-tool="<wire name>"`. */
  tools: {
    /** A tool's on/off switch. */
    toggle: 'tools.toggle',
    /** The Configure disclosure of a tool that has a panel. */
    configure: 'tools.configure',
    /** The panel itself (its `data-open` says whether it is open). */
    panel: 'tools.panel'
  }
} as const

export interface FlatTestId {
  /** Source token, e.g. "TEST_IDS.lock.pinInput". */
  accessor: string
  /** Attribute value, e.g. "lock.pin-input". */
  value: string
}

/** Flatten the nested registry into accessor/value pairs for tooling. */
export function flattenTestIds(
  node: Record<string, unknown> = TEST_IDS,
  prefix = 'TEST_IDS'
): FlatTestId[] {
  const out: FlatTestId[] = []
  for (const [key, val] of Object.entries(node)) {
    const accessor = `${prefix}.${key}`
    if (typeof val === 'string') {
      out.push({ accessor, value: val })
    } else if (val && typeof val === 'object') {
      out.push(...flattenTestIds(val as Record<string, unknown>, accessor))
    }
  }
  return out
}
