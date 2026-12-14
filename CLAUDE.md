# Actovia

Actovia is a local-first Electron app for AI chat, research, and Philharmonic
multi-agent Groups. It uses Electron Forge with Vite, Bun, Hono, React 19,
PGlite/Drizzle, and `@earendil-works/pi-ai` with `@earendil-works/pi-agent-core`.
The desktop app exposes the same versioned API to its renderer, CLI, and paired
clients. Shared schemas, constants, and translations live in `@actovia/shared`.

## Project Constraints (read first)

- **Identity.** Keep `Actovia` as the product name. The app ID, `~/.actovia`,
  Keychain service, Electron single-instance lock and `userData`, protocol
  schemes, and `ACTOVIA_*` variables rely on stable naming. Changing
  `app.setName` or `productName` requires a migration.
- **Commits.** Format changed files with `bun run fmt`, then run lint,
  typecheck, i18n parity, and tests. Husky runs lint-staged, typecheck, i18n,
  and the tests affected by staged files. Run the full suite for cross-cutting
  changes. The only established bypass is verified intermittent PGlite WASM
  teardown after passing assertions. Retry the suite once before using it.
- **UI.** Reuse the shadcn primitives under `src/renderer/components/ui`. Give
  key interactive elements a semantic `TEST_IDS` entry, apply it through
  `data-testid` or the primitive's `testId` prop, and reference it from a
  Playwright spec. Keep IDs stable for controls that remain. The linkage test
  checks the registry, renderer and tests. Release builds strip the markers
  with `STRIP_TEST_IDS=1`. Dev and E2E packages retain them.
- **Copy.** Use the English i18n source catalog, matching localized keys
  across catalogs. Render them with `t()` or `<Trans>` in React and
  `mainT()` in main. In `<Trans>` strings preserve literal
  `<strong>`, `<i>`, `<p>`, and `<br>` and number custom components.
  Translate accessible names, validation, and toasts as well as visible labels.
- **Models.** Resolve configured models through the shared `resolveModel()`
  and the kernel's model collection. Fetch model catalogs through the provider
  adapters. Route one-shot calls through `completeSimple()` in
  `ai/utils/complete.ts` so provider errors reject.
- **Documentation.** Update this map when the architecture, routes, or
  directory structure changes. Put feature-specific contracts and release
  instructions in `docs/`. Use source and tests for details that can drift.

## Development Commands

| Command                                                 | Purpose                                                         |
| ------------------------------------------------------- | --------------------------------------------------------------- |
| `bun install`                                           | Install dependencies and required runtime binaries              |
| `bun run dev`                                           | Run Electron with Vite hot reload                               |
| `bun run fmt` and `bun run lint`                        | Run oxfmt and oxlint                                            |
| `bun run typecheck` and `bun run i18n:check`            | Check all workspaces and catalog parity                         |
| `bun run test`                                          | Run Vitest. Accepts paths for focused runs                      |
| `bun run test:e2e:electron`                             | Package Electron and run the application E2E suite              |
| `bun run test:e2e:api` and `bun run test:e2e:providers` | Exercise a running API or configured providers with `.env.test` |
| `bun run db:generate`                                   | Generate Drizzle migrations after a schema change               |
| `bun run package` and `bun run make`                    | Build a local app or distribution installers                    |
| `bun run publish`                                       | Publish a release with the configured GitHub credentials        |
| `bun run icons`                                         | Regenerate brand, tray, splash and web assets                   |

## Runtime and Data

- Main owns app lifecycle, IPC, native operations, database, model calls, and
  the Hono API. Run privileged operations in main through the routes or the
  narrow preload IPC bridge. Keep renderer sandboxing and context isolation
  enabled. Use `openExternalSafely()` for external navigation.
- Keep `60223` HTTP on loopback for the desktop, CLI, tests and iOS Simulator,
  and `63129` HTTPS for paired devices. LAN access requires a device token and
  pinned certificate. Version endpoints under `/api/v1` and preserve client
  contracts. Put breaking APIs in a new version. The lock gate returns
  `423` for protected endpoints when locked.
- Packaged and dev builds share `~/.actovia` and Electron `userData`.
  PGlite is single-process. Use `ACTOVIA_HOME` for isolated development,
  keep the Electron single-instance lock, and never point two app processes
  at the same database. Package and browser tests use scratch data. Electron
  E2E refuses an existing server on port 60223 to protect real data.
- Use Drizzle and the query modules for database writes. Generate migrations
  and test them against migrated PGlite. The database session uses UTC.
  Media paths must resolve inside their owning chat or Group directory.
- Keep the app identifier, the installer upgrade path, and runtime package
  trust intact when building. macOS and NSIS use electron-updater, with a
  separate upgrade path for existing Squirrel installs. See
  [Windows distribution](docs/windows-distribution.md) and the release
  workflows for platform-specific steps.

## Security Boundaries

Read [Security hardening](docs/security-hardening.md) before changing server
middleware, IPC, window creation, LAN pairing, or artifact isolation.

- A loopback request can come from an agent. Apply `presenceGate` and extend
  `PRESENCE_PATHS` for user-authorized actions such as device management and
  approval replies. Keep browser origin checks and the paired LAN listener
  separate from loopback privileges. Sensitive file and API access checks
  apply to agent tools even inside a Group.
- Keep provider and MCP credentials in main through the query and secret
  modules. At rest they use Electron safe storage. Use `maskSettings()` and
  `maskMcpServer()` on API responses. An exact mask means unchanged, explicit
  empty clears the value, and a change to the credential's destination
  requires re-entry. Register new secret fields in `secrets/registry.ts`.
- Serve model-authored artifacts from `actovia-artifact://sandbox`. Preserve
  the separate origin, network-denying CSP, origin gate and absence of the
  preload bridge. Exchange artifact content over the existing message bridge.
- Desktop automation uses snapshot-scoped refs for a specific running app
  and excludes Actovia. Browser automation uses an isolated session that is
  cleaned up at the end of the run. Keep availability controls, explicit
  stop handling, and target/session boundaries effective at execution time.

## Chat, Tools and Philharmonic

- **Chat.** The chat route drives the pi kernel in `ai/kernel/run.ts`.
  `RunRecorder` saves completed steps even when a run is interrupted. A
  `runId` groups its message, reasoning and tool rows. Keep whole runs and
  regenerate groups together when paging. The context view measures the
  provider's real input. LCM uses stored summaries and a recent tail without
  rewriting the transcript. See [Chat API](docs/chat-api.md) and
  [Message scrolling](docs/message-scrolling.md).
- **Tool definitions.** Register the stable snake_case name in
  `TOOL_NAMES`, define a TypeBox schema and register the implementation in
  `ai/calling-tools/`. Use pi's `StringEnum()` for string enums to avoid
  provider-specific schema errors. Bind the tool through the normal tool
  selection. A disabled tool also needs enforcement in the run-time hook.
  Keep tool results concise and structured. Preserve stored assistant usage
  through `storedUsage()` and strip data URL prefixes from provider image
  parts through the existing image helpers.
- **MCP.** The application loads tool metadata from the enabled or explicitly
  selected servers on demand with a per-server connection cache. Bind
  `list_mcp_tools` and `call_mcp_tool` instead of exposing the catalog as
  callable schemas. Discovery searches compact metadata, with ripgrep for
  regex queries. Fetch the full schema by exact server and tool name.
  Keep OAuth discovery, local callbacks and token storage in main.
  Profile metadata and tool payloads are untrusted data.
- **Groups.** PM and API staff run through pi's `agentLoop`, with the Group's
  bound project folder or a dedicated Group workspace. The revision-checked
  Group brief stores the goal, constraints and decisions across rounds.
  Staff use explicit tool/MCP/skill scope. Coding employees use their CLI
  permissions. The owner can steer or cancel the live round, and queued
  owner input takes priority over staff reports. Background delegates and
  scheduled watches or quota waits resume independently.
- **Execution and stopping.** Complete and verify actionable work without a
  fixed action count. Preserve concurrency limits and manual cancellation.
  The Group progress guard blocks a repeatedly failing operation, prompts
  for a different approach or independent work after sustained stalls, and
  switches to a final report if failures or unchanged observations persist.
  Finish available steps before asking the owner for an actionable decision
  or permission. Preserve unfinished steps and never treat refused actions
  as completed. For terminal failures, report the verified outcome, attempts,
  and blocker. Keep quotas, scheduled waits and pending delegations distinct
  from completion.
- **Plans.** Link delegation to the persisted plan step and mark it done
  after PM review. The PM has a bounded follow-up at a normal end when
  actionable steps remain. Leave scheduled waits and in-flight employees
  to their wake-ups. Preserve run/bubble identity and the phone SSE
  contracts when changing execution events. See
  [Philharmonic phone notifications](docs/philharmonic-phone-notifications.md).

## Renderer and Testing

- Renderer code uses `@/` for renderer imports and `@actovia/shared/*` for
  workspace exports. Main uses relative imports and the shared workspace.
  Vitest additionally resolves `@main/`. The shared package must remain
  independent of main and renderer internals.
- Use React Query for server state via the service and hook layers. Use
  Jotai for app-level UI state. The app shell stays fixed and each page owns
  its scroll region. Preserve scroll anchors as streamed content, images,
  and artifacts resize. Use `LazyLoadImage` for remote images.
- Use semantic tone, spacing, typography and motion tokens in
  `globals.css` and `lib/motion.ts`. Accent the selection and actions while
  keeping structural surfaces neutral across light and dark modes. Prefer
  transform and opacity, name the transitioned properties, and respect
  reduced motion. Use the shared keyboard shortcut hooks and preserve IME
  behavior.
- Unit tests mirror the source tree under `tests/unit/`. Use the per-file
  scratch `ACTOVIA_HOME`. Pure logic runs in Node. DOM tests use happy-dom.
  Model tests use the scripted pi faux provider. Test schema and query
  changes using the migrated in-memory PGlite helper.
- Use browser fixtures in `tests/browser/` for renderer behavior and the
  packaged Electron suite when IPC, native windows or the local API are
  involved. Playwright specs import `TEST_IDS` by a relative path. Keep
  fixture screenshots and any test-generated files outside production code.

## Code Structure

| Path                                                                                             | Responsibility                                    |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| `src/main/main.ts`, `src/preload/preload.ts`                                                     | App lifecycle and preload bridge                  |
| `src/main/lib/server/`, `src/main/lib/lan/`                                                      | Versioned API, middleware, paired devices         |
| `src/main/lib/db/`, `src/main/lib/secrets/`, `src/main/lib/lock/`                                | Database, credentials, lock                       |
| `src/main/lib/ai/kernel/`, `src/main/lib/ai/providers/`                                          | Chat loop and model adapters                      |
| `src/main/lib/ai/calling-tools/`, `src/main/lib/ai/mcp.ts`                                       | Built-ins and MCP                                 |
| `src/main/lib/ai/philharmonic/`, `src/main/lib/agents/`                                          | Group execution, plans and coding runtimes        |
| `src/main/lib/chat/`, `src/main/lib/ai/context-management/`                                      | History, render contracts and context             |
| `src/main/lib/automation/`                                                                       | Native browser and desktop adapters               |
| `src/renderer/`, `src/renderer/sub-apps/`                                                        | Main UI and auxiliary windows                     |
| `packages/shared/`                                                                               | Shared types, settings, constants, translations   |
| `tests/unit/`, `tests/browser/`, `tests/e2e/`, `tests/api/`                                      | Unit, renderer, application and API tests         |
| `docs/`, `docs/superpowers/specs/`                                                               | Engineering references and feature specifications |
| `forge.config.ts`, `vite.main.config.mts`, `vite.preload.config.mts`, `vite.renderer.config.mts` | Build configuration                               |

The detailed prior reference is available in Git at `f0ee3105:CLAUDE.md`.
