# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Actovia is a cross-platform desktop AI chat application built with Electron, React, and Node.js. The toolchain is electron-forge + Vite (via `@electron-forge/plugin-vite`) + bun, with a `packages/shared` workspace package (`@actovia/shared`). It features multi-provider LLM support, a knowledge base (RAG), Deep Research, Philharmonic (multi-agent Groups), MCP (Model Context Protocol) routes, an app lock, lossless context management (LCM), and a memory/personalization layer.

### Naming

The product is **Actovia**. Visible names come from `APP_DISPLAY_NAME`
(`packages/shared/src/constants/brand.ts`) and the i18n catalogs; the repo is
`actovia-ai/actovia`, the site `actovia.yancey.app`, the CLI `@actovia-ai/cli`
(command `actovia`). Every internal identifier is Actovia too: `package.json`
`name: "actovia"` / `productName: "Actovia"`, the bundle ids, `~/.actovia` and
every `ACTOVIA_*` variable, the Windows `Actovia.exe`, the LAN certificate
subject `CN=Actovia` (devices pin its fingerprint), the `actovia://` and
`actovia-artifact://` schemes, the `actovia-*` fences and `x-actovia-presence`,
the DB enum value `'actovia'`, the `actovia-color-tone` localStorage key,
`~/Actovia Projects`, `@actovia/shared`,
`ACTOVIA_REPO` and the assets repository’s `brand/Actovia.icon`. `productName` derives the Keychain
item "Actovia Safe Storage", Electron `userData` and the single-instance lock,
so **never call `app.setName` or change `productName`** without migrating that
data; a unit test guards it.

## Project Constraints (read first)

These rules are mandatory. Some are automated (noted); the rest are conventions
you must uphold.

- **Tests + checkpoints with UI.** When adding a key interactive element, add a
  `TEST_IDS` entry (`packages/shared/src/constants/test-ids.ts`) + `data-testid`, and
  reference it from a Playwright test. Test ids are a durable contract — never
  rename or regenerate an existing id. _Enforced by `test-ids.linkage.test.ts`._
- **Pre-commit gate.** Before committing, `bun run fmt` → `bun run lint` →
  `bun run typecheck` → `bun run i18n:check` → `bun run test` must pass. _The
  husky pre-commit hook runs lint-staged (oxlint + oxfmt on staged files),
  typecheck, i18n:check and `bun run test:staged` — `vitest related` over the
  staged `.ts`/`.tsx`/`.mts` files, so only the tests that import them (with git's hook variables such as `GIT_INDEX_FILE` cleared, or tests that run `git` act on this repo's index); run the
  full `bun run test` yourself before a change that spans many modules._ Do not `--no-verify` except for one known,
  standing cause: a flaky PGlite WASM teardown (`RuntimeError: Aborted()`
  during an `invoke_viiiiii`/wasm abort in `@electric-sql/pglite`) under
  the parallel-worker test isolation — a race in PGlite's WASM teardown,
  not a bug in one specific test file. It has surfaced attributed to a
  context-management test and to
  `tests/unit/main/lib/jobs/worker.test.ts` on different runs of an unrelated,
  passing (785/785) suite — before invoking `--no-verify` for this,
  confirm all tests actually passed and the only failure is this
  unhandled-rejection-during-teardown pattern, then retry `bun run test`
  once (it's intermittent and often passes clean on a second run) before
  reaching for `--no-verify`.
- **Reuse UI primitives.** Prefer existing `@/components/ui` (shadcn) components
  over hand-rolled equivalents (e.g. shadcn `Select`, `InputOTP`).
- **Copy language.** New user-facing strings are keys in
  `packages/shared/src/i18n/locales/en/<namespace>.json`, rendered via `t()` /
  `<Trans>` (renderer) or `mainI18n.t()` (main) — never hardcoded literals.
  English is the source catalog. `bun run i18n:check` gates catalog parity.
- **Keep this file current.** Any change to architecture, routes, or directory
  structure updates CLAUDE.md in the same change. _Partly enforced by
  `claude-md-freshness.test.ts` (paths) and `claude-md-staleness.test.ts`
  (retired claims)._
- **Models & providers.** Use the shared `resolveModel()`
  (`src/main/lib/ai/providers/resolve-model.ts`); model selection is now
  live-fetched per provider from Settings.

## Development Commands

### Running the Application

```bash
bun run dev              # Start the dev build via electron-forge (Vite dev servers, hot reload)
```

### Building

```bash
bun run package          # Package the app for the current platform into out/ (keeps data-testid markers — e2e needs them)
bun run make             # Build installers/archives (Windows NSIS + legacy Squirrel, ZIP, DMG, deb, rpm); strips data-testid (STRIP_TEST_IDS=1)
bun run publish          # Publish a release to GitHub (needs GITHUB_TOKEN)
```

Every build (dev, `package`, `make`) writes hidden source maps beside the
files in `.vite/`, and they ship inside `app.asar`: an error in the log names
`src/…:line:column` instead of a position in a minified chunk. See
`src/main/lib/logger/` and the Vite configs under Code Structure.

Bun's explicit `trustedDependencies` replaces its built-in list. Keep Electron,
`electron-winstaller`, `fs-xattr` and `macos-alias` trusted along with the automation
engines. Electron needs its runtime download; Squirrel needs the install hook
that selects `7z.exe`/`7z.dll`; appdmg needs both host-Node addons. The release
workflow checks the packaging dependencies immediately after installation,
before packaging and signing.

### Code Quality

```bash
bun run typecheck        # Run TypeScript checks for node (main + preload), web (renderer) and the shared package
bun run typecheck:node   # Check main process + preload code only
bun run typecheck:web    # Check renderer process code only
bun run typecheck:shared # Check packages/shared only
bun run lint             # Run oxlint (replaces ESLint, ~50-100x faster)
bun run lint:fix         # Run oxlint with auto-fix
bun run fmt           # Format all files with oxfmt (replaces Prettier, ~30x faster)
bun run fmt:check     # Check formatting without modifying files
```

### Testing

```bash
bun run test             # Run all unit tests with Vitest
bun run test:watch       # Run tests in watch mode
bun run test:coverage    # Run tests with V8 coverage report
bun run test:e2e:electron  # Playwright Electron E2E (packages first: it drives the production build in .vite/; the app boots pi's scripted provider — ACTOVIA_FAUX_PROVIDER=1 from the fixture — so chat specs need no key)
bun run test:e2e:api       # Playwright API integration (needs a running app + .env.test)
bun run test:e2e:providers # Provider compatibility (needs API keys in .env.test)
```

### Database

```bash
bun run db:generate      # Generate Drizzle migrations from schema
```

### Other

```bash
bun run i18n:check       # Verify catalog parity across all locales (also runs in the pre-commit gate)
bun run i18n:status      # Print the translation-review status board per locale
bun run icons            # Regenerate every icon, the tray glyph, web assets and the boot splash from brand/art.mjs
```

## Architecture

### Electron Process Model

Actovia uses a three-process architecture:

1. **Main Process** (`src/main/main.ts`):
   - Manages Electron app lifecycle, window creation, and IPC
   - Runs Hono HTTP server on `localhost:60223` (constant `SERVER_PORT` in `packages/shared/src/constants/systems.ts`)
   - Initializes PGlite database with pgvector extension
   - Connects the active MCP servers on demand — each chat request calls `getMcpTools()` when no server is mentioned, or `getMcpToolsByIds()` for the selected `@` mentions; Philharmonic employee loops retain their scoped lookup. Connections use a 5-minute per-server cache; nothing connects at startup
   - Handles updates (`src/main/lib/auto-updater.ts`, which keeps the state machine the renderer's update panel speaks): electron-updater with blockmap downloads on macOS (a release-page link for an unsigned build), NSIS via electron-updater on Windows (legacy Squirrel installations keep `update-electron-app`) — see "Updates and code signing"

2. **Renderer Process** (`src/renderer/`):
   - React 19 application with React Router v7
   - Communicates with main process via HTTP (localhost:60223)
   - Uses Jotai for global state management
   - @tanstack/react-query for server state fetching
   - Entry points: main app plus the sub-apps searchbar, quick-chat, artifacts

3. **Preload Process** (`src/preload/preload.ts`):
   - Provides secure bridge between renderer and Electron APIs
   - Context isolation + sandbox enabled
   - Exposes `window.electron` (`ipcRenderer.{send,invoke,on,once,removeListener,removeAllListeners}` + `process.{platform,versions}` — deliberately not `process.env` — the same nested shape as `@electron-toolkit/preload`'s `electronAPI`, reimplemented without the dependency) and `window.api` (`os`, `locale`)

### Data directory, ports and isolation

Actovia keeps its data in `~/.actovia`, and a dev build sees the same chats,
settings and memories as the packaged app:

- **Data dir**: `~/.actovia` for packaged _and_ unpackaged runs (`bun run dev`,
  `electron .`) — `getActoviaHome()` in `src/main/lib/paths.ts`; startup logs the
  directory in use (`Data directory`); `~/.actovia/analytics` holds the DuckDB
  chat-audit snapshot; `~/.actovia/media/<chatId>/` holds generated images
  (`getMediaDir()`, and a chat's or Group's own dir only through
  `mediaDirFor()` in `media/store.ts`, which refuses an id that would leave
  it; a Philharmonic Group's go to `media/_groups/<conversationId>/`). **PGlite is single-process: never run two
  Actovia processes (a dev build and the packaged app) against it
  at the same time** — the database can be corrupted (backups live in
  `~/.actovia/backups`). Between Actovia builds this is enforced:
  `src/main/lib/single-instance.ts` takes Electron's single-instance lock from
  `db/db.ts`, before PGlite is constructed (dev and packaged share `userData`,
  so they share the lock); a second launch exits and the running app raises its
  window, or — if the holder is quitting — waits for it. `ACTOVIA_HOME` points a run at another directory.
- **Electron `userData`**: the default `~/Library/Application Support/Actovia`
  for every build — it only holds Chromium state (localStorage, caches) and is
  where the legacy-location migration looks. There is no `-dev` variant of
  anything.
- **Server ports** (`packages/shared/src/constants/systems.ts`): `SERVER_PORT =
  60223` is plaintext HTTP bound to loopback only (`127.0.0.1` and `::1`) — the
  renderer, the Actovia CLI, `tests/api` and the iOS Simulator; nothing on the LAN
  can reach it. `LAN_SERVER_PORT = 63129` is what `actovia-ios` on a device
  connects to. Don't change either without updating the clients.
- **E2E**: `playwright.config.ts` points `$HOME` at a scratch dir
  (`<tmpdir>/actovia-e2e-home`); the electron fixture wipes `~/.actovia` under it
  before every test and throws at import unless `$HOME` is that dir. It also
  refuses to launch while anything answers on `localhost:60223`: the renderer
  always talks to that port, so a running dev build (`bun run dev`) would be
  driven by the suite instead of the app under test — reading and writing the
  real `~/.actovia` through it. To test a
  packaged build by hand, sandbox `$HOME` and pass `--user-data-dir` the same way.

### Paired browser terminals (ISSUE-331)

`src/main/lib/web-access/` serves the browser entry on `127.0.0.1:63130`,
only when enabled in Settings → Devices. The owner configures a private HTTPS
reverse proxy (for example Tailscale Serve) and its exact origin; Actovia
never configures a VPN or publishes the existing `60223` listener. The shared
Hono app receives trusted `{ listener: 'web', webDeviceId, webOrigin }`
bindings after verification. A caller-supplied HTTP header cannot grant this
identity. `desktopOnly` means loopback explicitly, not merely “not LAN”.

Browser profiles and phones are independent rows in `paired_device`:
`kind = ios | web` (migration 0024 preserves existing phones), with a public
WebAuthn credential for Web. Phone Bearers and browser binding tokens are
transport-specific. `hasDevices()` only activates the phone listener for
phones. Revoking a browser leaves other devices paired and aborts that
browser's active SSE connections through `lan/device-events.ts`.

`POST /api/web-terminal/pair/options` exchanges the desktop's one-use,
two-minute invitation for a WebAuthn challenge; `/pair/verify` adds a new
device only after required user verification. `/unlock/options` and
`/unlock/verify` resume the same device. Binding and unlocked-session cookies
are Secure, HttpOnly, SameSite=Strict and `__Host-` scoped. The binding lasts
90 days; server-side sessions expire after 30 minutes without user activity,
or 12 hours absolutely. Polling/SSE does not extend idle time. Verified
WebAuthn and authenticated `/activity` also reset the host's idle watcher.
`/lock` and `/forget` affect only this browser; a native App Lock invalidates
all Web sessions and pending invitations/challenges. Exact Host/Origin and
`x-actovia-web: 1` protect writes, including pairing. No long-lived bearer is
placed in localStorage or a URL. Challenges are one-use and expire after two
minutes; cancelling/replacing an invitation invalidates outstanding ones.

Desktop-only `/api/v1/web-access` GET/PUT and POST/DELETE `/pairing` require
window presence; their non-secret configuration lives in
`~/.actovia/web-access.json`, outside general remotely editable settings.
Browser API access to host/lock/CLI-pass/device management is refused. The native workspace/CLI shell operations also retain
`desktopOnly` guards. Remote Chat, Philharmonic and approvals use the paired
principal; automation executes on the host, recording/uploads in the browser.

`web.html` marks the explicit Web entry. The renderer uses the same-origin
API there and mounts no settings consumers until its pairing/unlock gate
passes. A failed focus or polling status request preserves the last verified
state; an explicit lock or forget takes effect immediately after the server
accepts it. Native menu, update, window, lock and file dialogs are not shimmed.
Unsupported host controls are hidden. Web Artifacts and Library thumbnails execute in an opaque-origin iframe served
from `/api/v1/artifacts/sandbox/*`. This public static runtime contains no user
code or data; code arrives through the parent-checked message bridge. HTTP CSP
forces `sandbox allow-scripts` even on direct navigation, blocks network access,
and allows only compiled assets through the static relay with CORS. The relay
converts the Artifact entry's absolute and Forge-relative asset URLs to absolute
sandbox paths before serving it. Both Web builds include the artifact entry.
WebAuthn stays external in the main build to preserve decorator initialization;
`forge.config.ts` retains its full runtime dependency tree through
`scripts/runtime-package-paths.ts`, including nested package versions.
The production renderer build includes Web assets beside its native entries;
`bun run build:web` writes `.vite/web` for development without a Vite proxy.
`WebEntryPlugin` (`scripts/web-entry-plugin.ts`) runs after VitePlugin in the
preStart plugin sequence: Forge first clears `.vite`, then builds the static
Web entry before Electron launches, so `bun run dev` needs no manual Web build.
Asset roots are resolved per request, allowing a listener to recover after a
development asset rebuild without toggling access.
`web-access/assets.ts` serves only the Web entry and compiled assets, excluding
source maps, native HTML and paths/symlinks leaving that directory.

`bun run test:e2e:web` builds a separate `.vite/web-test` and tests the real
WebAuthn exchange using Chromium virtual authenticators. Its
`tests/browser/fixtures/server.ts` uses memory only on localhost:63131, with
no Electron, user database, tools or credentials. Fixture controls and the
settings harness are never included in the production build.

### Updates and code signing

A macOS build is signed with the owner's **Developer ID** when
`APPLE_SIGNING_IDENTITY` names a keychain identity (ISSUE-82,
`forge.config.ts`: `osxSign` — hardened runtime and
`build/entitlements.mac.plist` on every Mach-O in the bundle, the DuckDB
`.node` / dylib included — and
`osxNotarize` when an App Store Connect API key, `APPLE_API_KEY` (the .p8
file's path) + `APPLE_API_KEY_ID` + `APPLE_API_ISSUER`, or an Apple ID,
`APPLE_ID` + `APPLE_APP_SPECIFIC_PASSWORD` + `APPLE_TEAM_ID`, is in the
environment). Without the identity a build is **ad-hoc** as before:
`bun run package` for e2e, and CI without the secrets. `release.yml` imports
the certificate into a keychain of the job's own from the secrets
`MACOS_CERTIFICATE` (the .p12, base64) and `MACOS_CERTIFICATE_PASSWORD`, and
notarizes with `APPLE_API_KEY_P8` / `APPLE_API_KEY_ID` / `APPLE_API_ISSUER`;
each step is skipped while its secret is missing. The entitlements are JIT
(V8, PGlite's WebAssembly) plus the microphone and the camera — under the
hardened runtime a device without its entitlement is refused before macOS
asks.

Why it matters: an ad-hoc app's designated requirement is its own `cdhash`,
which changes with every version. So every update of an ad-hoc build asks
for the login password to open the Keychain item "Actovia Safe Storage", and
Squirrel.Mac, which only accepts an update that satisfies the _running_ app's
requirement, can never install one. A Developer ID requirement names the
team, the same for every version. The updater has two modes (`UpdateMode`,
in the payload the panel receives):

- **`auto`** — on macOS, **electron-updater** against the release's
  `latest-mac.yml` (ISSUE-290): 10-minute re-checks, downloads by itself with
  real progress, `ready` → "Restart & Install" (or installs on quit), handing
  the zip to Squirrel.Mac. It downloads only the blocks of the zip that
  changed since the zip it downloaded last (the zip's `.blockmap`), so the
  first update after an install by hand is a whole download and the ones
  after it are not. New Windows installations use an NSIS wizard and
  electron-updater, with `latest.yml` (x64) or `latest-arm64.yml` (ARM64).
  Existing Squirrel installations retain `update-electron-app`
  (update.electronjs.org), which reports no progress. See
  [Windows distribution](docs/windows-distribution.md) for architecture-specific
  artifacts, signing and installer compatibility.
- **`manual`** — a mac build with an ad-hoc or missing signature: the same
  electron-updater, checking only (at launch and on a manual check, no
  download); the panel's button opens the GitHub releases page
  (`updaterDownload()`).

The feed is made at `make`: forge writes neither file, so
`forge.config.ts`'s `postMake` calls `writeMacUpdateFeed()`
(`scripts/mac-update-feed.ts`: `<zip>.blockmap` through `app-builder-bin`,
`latest-mac.yml` with the zip's SHA-512) and `release.yml` uploads both with
the zip. electron-updater finds the previous version's blockmap by putting
its version into the new one's URL, so every release must keep its
`.blockmap`. The bundle carries `build/app-update.yml` in
`Contents/Resources` (`extraResource`): electron-updater reads it before
every download for its cache directory (`~/Library/Caches/actovia-updater`,
where the previous zip a differential download starts from is kept), and
without it every download fails with ENOENT. `ACTOVIA_UPDATE_FEED` points a mac build at a local directory
served over http instead (to try an update end to end before a release;
Squirrel still installs only a build with the team's signature). The main
window's hide-on-close yields to `autoUpdater`'s `before-quit-for-update`
(`window.ts`): `quitAndInstall()` closes the windows before `before-quit`.

An update that downloaded by itself waits for a restart, and the window
only hides on close, so the quit that installs it can be weeks away: while
the state is `ready` (in `auto` mode) the sidebars show
`components/app/update-ready.tsx`'s `UpdateReadyCard` above the account menu
(`NavFooter`) — the version and a Restart button, `quitAndInstall()` — and the
header's sidebar toggle, shown while the sidebar is away, carries a dot
(`HeaderSidebarTrigger`). Nothing restarts by itself.

Which one is decided at runtime by `detectUpdateMode()` reading
`codesign -dv` on the running bundle (`Signature=adhoc` → `manual`) — no build
flag, so a Developer ID build is `auto` by itself.

An ad-hoc bundle's signature is made self-consistent by the `postPackage`
hook in `forge.config.ts` (`codesign --force --deep --sign -`, skipped
whenever `osxSign` is set). Without it the bundle fails
`codesign --verify` with "invalid Info.plist (plist or signature have been
modified)": the packager rewrites `Info.plist`, and flipping fuses re-signs only
the executable — that was the exact error every downloaded update failed with.

**Moving from ad-hoc to the Developer ID** (the first signed release):

- It cannot be reached by auto-update from an ad-hoc one (the old requirement
  is a `cdhash`): users install it by hand once.
- The Keychain asks once more for "Actovia Safe Storage" (Always Allow), and
  never again after: `safeStorage` data (`lock.dat`, the LAN certificate's
  private key, every `enc:v1:` secret in `settings` and `mcp_server`) stays
  readable. If it cannot be opened, nothing crashes and no ciphertext is
  sent: each key reads as unset, `GET /api/v1/settings/secrets-status` lists
  it in `needsReentry`, and a lost LAN key means a new fingerprint and every
  paired device re-pairs.
- The Accessibility / Screen Recording grants Computer Use needs are tied to
  the signature: grant them again once.

### Skills (skills.sh)

Agent Skills come from **skills.sh** (the ClawHub marketplace was dropped for
quality reasons). `src/main/lib/ai/skills/`:

- `skills-sh-client.ts` — list / search / detail / audit against the BFF relay
  `SKILLS_SH_BFF_URL` (`https://skills-sh.yancey.app`, the same relay
  the Actovia CLI uses; `ACTOVIA_SKILLS_BFF_URL` overrides it).
- `skills-store.ts` — installs a skill's `files[]` under
  `~/.actovia/skills/<slug>/` and records it in `~/.actovia/skills/.lock.json`
  (files first, lockfile last; paths that escape the slug dir are refused).
  Same directory and lockfile shape as the Actovia CLI, so skills installed by
  either are visible to both.
- `skills-manager.ts` — the seam chat + Philharmonic consume:
  `listInstalledSkills()`; for chat, `getActiveSkillsIndex()` — one line per
  active skill (slug, the SKILL.md frontmatter `description` folded onto one
  line, the absolute path of its SKILL.md) that the system prompt carries in
  `<skills>`, so the model reads a skill's body with `read_file` only when a
  task matches (the Agent Skills spec's own model; constant prompt cost);
  for Philharmonic, `getSkillsContentBySlugs()` / `getActiveSkillsContent()`
  (full bodies, frontmatter stripped, `$SKILL_DIR` baked to the install path,
  wrapped in `<active_skills>`).

Route `/api/v1/skills` (`src/main/lib/server/routes/skills.ts`): `GET
/registry?view&page&per_page`, `GET /search?q`, `GET /curated` (the registry's
publishers, each with every skill it maintains — ~2 MB, no parameters), `GET
/detail?id`, `GET /audit?id` (`null` when unaudited), `GET /installed`, `POST
/install {id}`, `DELETE /:slug`, `PATCH /:slug/toggle`. Skill ids are
`owner/repo/slug`, hence query params. UI: Settings → Skills Market
(`src/renderer/components/skills-market/`), built from the Settings kit like
every other page (one-line list rows — rank, name, source, an "Installed"
badge, installs on the right; no icon tiles, no mono outside commands and file
paths): Discover (search, with the board — All time / Trending / Hot /
Curated — a select on the same row; leaderboards list same-repo
rows collapsed behind "+N more"; Curated — `curated.tsx`, publishers sorted by
installs, each opening to its skills with the registry's featured pick
badged) → detail page (security audit card, the copyable `actovia skills
install <id>` command, README card, bundled files) → install / toggle /
uninstall; an Installed tab. The page header is one short band: the intro on
the left and, on the right, a compact terminal block for the Actovia CLI
(`cli-notice.tsx`: package-manager tabs + two copyable commands, built from the
same `CommandLine` the detail page uses); it stacks in a narrow window. Spec:
`docs/superpowers/specs/2026-09-19-skills-sh-market-design.md`.

### Chat Audit (DuckDB)

Settings → Developer → Chat Audit is a read-only SQL console over a DuckDB
snapshot of the user's data (`src/main/lib/analytics/`, route
`/api/v1/analytics`, page `settings-form/chat-audit.tsx`). `snapshot.ts`
copies `chat` / `message` (and Philharmonic's `conversation_message` and `pm_round_event` as
`group_messages` / `pm_round_events`, scrubbed with the current secrets — empty when they cannot be read; preset `pmDecisions`) out of PGlite via NDJSON into
`~/.actovia/analytics/actovia.duckdb` (usage flattened to `*_tokens`
columns — no cost, ISSUE-235 — `content` kept as JSON) and copies
`~/.actovia/logs/*.jsonl` into a `logs` table; `duckdb.ts` lazy-`import()`s
`@duckdb/node-api` on first use (never at boot), opens the file
`READ_ONLY` for queries and `READ_WRITE` only while rebuilding, serialised
on one promise chain, and caps results at 500 rows. The query instance runs
with `enable_external_access = false` + `lock_configuration = true`, so no
query can read a file (`read_text`, `read_json`, `COPY`, `ATTACH`) — which is
why `logs` is a table built at rebuild, not a view over the files. The copy
masks every current secret value (`secrets/scrub.ts`): an old log line could
quote a key. The editor is Monaco
(`settings-form/chat-audit-editor.tsx`, SQL language, ⌘↩ bound via the editor,
completions from `packages/shared/src/constants/chat-audit-schema.ts`, which
is also what `snapshot.ts` builds the tables from). Presets live in
`packages/shared/src/constants/chat-audit-presets.ts` and every one is
executed against a fixture snapshot in
`tests/unit/main/lib/analytics/snapshot.test.ts`. PGlite stays the only
write path. Packaging: the package is a Vite external and forge keeps
`node_modules/@duckdb/**` + `detect-libc` and unpacks `@duckdb/**` from
asar (the `.node` dlopens `libduckdb` beside itself). Research notes:
`docs/duckdb-research.md`; spec:
`docs/superpowers/specs/2026-09-19-duckdb-chat-audit-design.md`.

### Colour tone

The General appearance picker (`components/settings/appearance-switcher.tsx`)
uses three labeled native radios with hand-drawn Actovia chat previews: System
splits the same scene into light/dark halves. Its CSS keeps preview surfaces
fixed to their represented appearance; selection uses the focus-ring token.
The existing themeMode test ids and next-themes persistence remain unchanged.

Desktop and Web action fills come from [shadcn Create](https://ui.shadcn.com/create)
using Base UI, Nova, a Neutral base and Neutral chart colors. Yellow uses
deeper shades from the same ramp to support white labels. The persisted tone
names are shared with iOS, which has its own native palette.
A tone supplies `--primary` (fill), `--primary-hover`, and
`--primary-foreground` (text and icons on that fill). Buttons, badges, the
composer, and Interactive UI submit use the same pair. Checked controls and
selected calendar dates also use the pair. `--primary-ink` carries links,
focus rings, indicators, progress, sliders and explicitly accented diagrams
on unfilled surfaces. `--selected` is a subtle tint. The user bubble uses a
stronger tint from the action fill in light mode and the accent ink in dark
mode. Quoted and secondary text within the bubble shares a contrast-adjusted
muted foreground. Chromatic action labels are white in both modes and meet
4.5:1.
Pages, cards, popovers,
sidebars, ordinary hovers, secondary surfaces, text, borders and chart series
keep the neutral base theme in every tone. Navigation's `data-active` uses
`bg-selected`; its ordinary hover stays `bg-sidebar-accent`. Every Sidebar
root, including mobile sheets, uses `data-tone-scope="neutral"`, so its
selection, controls and focus rings stay neutral in every colour tone.
`tests/unit/renderer/tone-palette.test.ts` holds the colours and contrast.
A `data-tone-scope="neutral"` region uses the neutral accents and a nested
`data-tone-scope="tone"` restores the chosen tone through `--toned-*`,
computed on `<html>` (globals.css, "Where the tone stops"). Philharmonic's
layout is neutral; its group transcript and composer are toned.

**What leaves the app** (same date): Copy writes an answer's `【N-source】`
markers as `[n]` with a References list under it (`lib/citation-references.ts`,
the rule of the Deep Research PDF and of actovia-ios's copy); a `web_search`
brings back about ten sources from `llm/context` — two per site, 8k
tokens — and deep recall (three phrasings plus a breadth pass, six requests)
is off unless switched on (`SEARCH_LIMITS` in `ai/utils/web-search-util.ts`;
Deep Research keeps its own volume, `DEEP_RESEARCH_LIMITS`). Beside it, every
search runs `web/search` with `enable_rich_callback` for the primary query
(ISSUE-240; owner, 2026-10-28: Brave decides which questions have data, not a
list of question types in the tool), and when the answer carries a `rich`
hint its `callback_key` is sent to `web/rich` — two requests a search, three
when Brave has data (Deep Research's searches too). Brave's structured data leads the list as a source of its own
(`WebSearchResult.rich`, its `content` the data as compact JSON, its link
the query on search.brave.com), outside the ten. The Brave requests and the
mapping of their answers are the `@actovia-ai/brave-search` package
(`packages/brave-search/`, see Code Structure). Sources are
numbered through a chat, not per run: the tools' rank registry is made anew
for every request, so the chat route hands `bindCallingTools` the highest
number the conversation has got to (`highestSourceRank()` in
`chat/sources.ts`, the highest `rank` of the chat's `chat_source` rows) and
the run counts on from it — a `【3-source】` means one source in the whole
chat. A picture or video from `media="images"` hangs on the
source whose page it came from (`attachMedia()`), never on the first
source — the model cites a picture by that page; one from a page the search
did not read is a source of its own ("the page itself was not read"), and
renditions of one picture (`-1140x815` / `-120x86`) count once. The gallery
under an answer and its lightbox show only the thumbnail Brave fetched,
never the site's own file — it may refuse a hotlink, be gone or not answer
(owner, 2026-09-30); an image with no thumbnail is left out
(`collectGalleryImages()`; actovia-ios `SearchGallery`, `SearchViewerImage`).

Settings → General → Color tone (`generals.tsx`) persists `settings.colorTone`
(`ColorToneSchema`: neutral | emerald | blue | violet | rose | orange | yellow;
a `text` column defaulting to `neutral`). The value becomes `data-tone` on
`<html>`, and `globals.css` carries one `[data-tone='…']` /
`.dark[data-tone='…']` token block per tone (neutral is the base
`:root` / `.dark`). `src/renderer/lib/tone.ts` applies the attribute and
mirrors it to localStorage (`actovia-color-tone`) so every entry (`main.tsx`

- the three sub-apps) can call `bootTone()` before React mounts (no flash);
  `components/app/tone-bridge.tsx` follows `useSettings()` in the main window and
  sub-apps follow via the `storage` event. The light/dark/system mode stays in
  next-themes' `vite-ui-theme` key.

### Icons, tray and boot splash

The mascot is **Ody the Traveller**, a marshmallow gumdrop with a polka-dot
bindle over its shoulder, on sunflower yellow; the menu bar glyph is Ody's
head alone, leaning in from the corner (a head reads better than the full
figure at 22 pt). The art is SVG-building functions in `actovia-ai/assets` under `brand/art.mjs`
(shared helpers in `brand/lib.mjs`), and `bun run icons`
(`scripts/render-icons.mjs` delegates to the sibling assets checkout; set
`ACTOVIA_ASSETS_DIR` for another location: Playwright's Chromium or an installed Chrome,
plus `iconutil`) renders everything from it:

- `build/icon.icns` and `build/icon-dock.png` — from the Icon Composer export
  `brand/liquid-glass/light.png`, on Apple's 824-in-1024 grid with a drop
  shadow; `build/icon.ico`, `build/icon.png`, `build/<n>x<n>.png` for the
  other packagers
- `build/icon.icon` — a copy of `brand/Actovia.icon`, the Icon Composer
  document (layer order, glass, shadow; the background swaps to
  `background-dark.svg` in the dark appearance via `hidden-specializations`),
  with its layer SVGs refreshed from `brand/icon-composer/`. @electron/packager
  compiles it with `actool` into `Assets.car` + `CFBundleIconName`, so macOS 26
  follows System Settings → Appearance → Icon & widget style (Default /
  Dark / Clear / Tinted — not the light/dark appearance itself); older macOS
  falls back to `icon.icns`. That needs macOS 26 + Xcode 26 on the packaging machine
  and fails the build otherwise, which is why every macOS job in CI
  (`release.yml`, `pr-check.yml`, `playwright.yml`) runs on `macos-26`, not
  `macos-latest`
- `src/renderer/assets/images/logo-light.png` and `logo-dark.png` — the
  Liquid Glass exports at 256 px for the header of Settings → About (the
  app theme picks one)
- `build/dmg-background{,@2x}.png` — the installer window (`dmgBackground()`;
  window size and icon centres sourced from the assets repository’s `brand/dmg.json`
  and copied to `build/dmg.json`, which `forge.config.ts`'s
  `MakerDMG` reads too). Its paper runs left to right only: Finder on macOS 26
  makes the window taller than the image and tiles it. Build it with the plain
  `make` — `electron-forge make --targets …` builds a fresh maker without this
  config
- `resources/icon.png` (Linux window icon) and
  `resources/trayTemplate{,@2x,@3x}.png` (22 pt, black + alpha: the
  `Template` suffix lets macOS tint it; `tray.ts` loads the 1x name)
- In `actovia-ai/assets`: `brand/svg/` masters, `brand/icon-composer/` layers (Ody without its
  contact shadow — Icon Composer adds its own), `brand/ios/AppIcon.appiconset`
  (light, dark, tinted; no alpha), `brand/web/` (favicons, touch icon, PWA
  icons + manifest, `og-image.png` set in Fredoka from `brand/fonts/`)
- the boot splash in `index.html`, between its `boot-splash:start` /
  `boot-splash:end` markers: Ody walks in, hops with the bindle swinging,
  blinks, and three dots pulse while the module graph loads. It lives inside
  `#root`, so React's first render replaces it (the e2e fixture waits for
  `#boot-splash` to go), has no background of its own (window vibrancy:
  `.app-shell body` is transparent only while `#boot-splash` is in the page,
  then `bg-background` — the app itself is opaque), and
  animates only `transform` / `opacity` on separate HTML layers — those run
  on the compositor, so the motion does not freeze while the main thread is
  busy.

A dev run (`bun run dev`) is node_modules' prebuilt `Electron.app`, so
macOS shows Electron's own icon and name. `setDevDockIcon()`
(`src/main/lib/dock-icon.ts`, first thing on `ready`, dev + macOS only)
points the Dock at `build/icon-dock.png` (`nativeImage` cannot read
`.icns`). The menu bar title stays "Electron":
it is that bundle's `CFBundleName` and cannot change at runtime; patching
its `Info.plist` would also invalidate the signature the Accessibility /
Screen Recording grants are tied to, so it is deliberately left alone.

Never edit a generated file by hand. Brand sources are in the separate
`actovia-ai/assets` repository; this checkout retains only generated build and
runtime images. A fresh clone can build without the assets repository.
`resources/` is copied into the app bundle whole (`extraResource`).
The About name shows a Dev badge only when Vite’s `import.meta.env.DEV` is true;
production bundles omit it.

### Migration status

`docs/migration-plan.md` records how the business code was ported from
universal-client and every place it deliberately diverges (React Compiler left
off, seven oxlint style rules downgraded to warnings, auto-updater state machine
rebuilt on `update-electron-app`, since replaced by electron-updater — see
"Updates and code signing", …). Read it before changing build/packaging code.

### Backend Server Architecture

The main process runs a **Hono HTTP server** that handles all business logic:

**Server Routes** (`src/main/lib/server/routes/`, registered in `src/main/lib/server/app.ts`):

Every business endpoint is mounted on one versioned sub-app (`app.route('/api/v1', v1)`), so the public paths are `/api/v1/<route>`; the lock/trace/settings middlewares still match `/api/*`. A breaking API change ships as a new `/api/v2` sub-app beside v1 rather than mutating v1 in place. Any client of this backend (the renderer, `tests/api`, `actovia-ios`) must address `/api/v1/...`.

`/api/v1/chat`, `/api/v1/lcm`, `/api/v1/history`, `/api/v1/knowledge-base`, `/api/v1/settings`, `/api/v1/skills`, `/api/v1/audio`, `/api/v1/db-io`, `/api/v1/deep-research`, `/api/v1/discover`, `/api/v1/tools`, `/api/v1/philharmonic`, `/api/v1/s3`, `/api/v1/mcp`, `/api/v1/memory`, `/api/v1/usage`, `/api/v1/logs`, `/api/v1/backup`, `/api/v1/library`, `/api/v1/media`, `/api/v1/maps`, `/api/v1/computer-use`, `/api/v1/analytics`, `/api/v1/pair`, `/api/v1/devices`, `/api/v1/workspace`, `/api/v1/projects`, `/api/v1/host` (loopback only, for the CLI: `GET /status` is mounted directly on `app` ahead of the lock gate so a locked app still answers it — version, lock state, LAN, device and re-entry counts, the updater's state; `POST /lock`, `/quit`, `/restart`, `/install-update` (the update the app has downloaded, `409 UPDATE_NOT_READY` otherwise — `actovia app update` hands off to it rather than swapping the bundle under Squirrel) sit in v1 behind the presence gate, which a CLI pass opens), `/api/v1/lock` (mounted directly on `app`, ahead of the lock gate — see App Lock).

The desktop-only `POST /api/v1/projects/conversations/:id/reveal-folder` reveals the Group's bound project folder in the system file manager; it is a write route and requires the window's presence token.

The `/api/v1/settings` route includes `POST /api/v1/settings/models` — dispatches to the appropriate list-models handler based on the provider in the request body, reading the API key from the request (not from saved settings) to fetch live model catalogs; a posted mask stands for the stored key, and only with the stored (or default) base URL — a mask with another base URL is a 400 ("re-enter the API key"; code `SECRET_REENTRY_REQUIRED`, `params.field: 'apiKey'` — the model picker shows it inline under the key), so a stored key is never sent to a caller-chosen host.

The `/api/v1/chat` route serves history a page at a time (spec `docs/superpowers/specs/2026-10-01-chat-history-and-context-design.md` §C3, `src/main/lib/chat/page.ts`): `GET /api/v1/chat/:id/page?runs=10&before=<runId>&through=<runId>` → `{ messages, sources, questions, hasOlder, olderCursor }` — the newest `runs` runs (1–50, default 10) before `before`'s group, reaching back at least to `through`'s (the outline's jump), whole runs and a regenerate group never split; `messages` in `GET /:id`'s row shape without what no client reads (`compactRow`: `searchText`, `chatId`, a successful result's text when `details` carry the payload — computer use keeps it for its screenshot — a search result's `content` extract, an artifact call's `code`), a row still over 64 KB cut to 8 KB per string with `truncated: true` (`limitRow`); `sources` every `chat_source` row of the chat without its text, each with its `runId`; `questions` one per run group (≤ 200 characters); `404 RUN_NOT_FOUND` for a cursor not of the chat. `GET /api/v1/chat/:id/messages/:messageId` is one row whole (`404 MESSAGE_NOT_FOUND`). `GET /api/v1/chat/:id` (every row, whole) is unchanged. Both clients open a chat on its newest page.

The `/api/v1/chat` route includes `POST /api/v1/chat/:chatId/choose` (`{ runId }` → `{ attempts }`) — keeps one answer of a regenerate group (see Chat Flow); `404 RUN_NOT_FOUND` for a run not in a group of that chat, `409 ATTEMPT_LOCKED` once a later run exists (repeating the current choice always answers). Deliberately not in `PRESENCE_PATHS`: it only picks which of the user's own answers the model sees next, and actovia-ios calls it over the LAN.

The `/api/v1/chat` route includes `GET /api/v1/chat/:id/context` (ISSUE-235) — the chat's context as of its last run that answered, part by part (system prompt, skills, MCP, tools, memory, summaries, messages), scaled to the provider's real input, with the model's window and LCM's compaction mark; `404 CONTEXT_NOT_FOUND` before any. Contract: `docs/chat-api.md` §10.

**Secrets leave the main process as masks only** (`src/main/lib/secrets/`): `GET /api/v1/settings` and the `/api/v1/mcp` responses turn every registry field (`registry.ts` — provider keys, Google / Brave / LightRAG keys, S3 credentials, the legacy `mcpServers` blob; `mcp_server.env` / `headers` values, everything under a secret-named `extraConfig` key, and secrets inside an MCP `url` / `args`: userinfo, secret-named query values, capability path segments, `--token` / `--api-key=` / `--header "Authorization: …"` values) into `"•••• " + last4` (`"••••"` under 12 characters). A posted mask means "unchanged": `updateSettings` / `updateSettingField` and the MCP create/update swap it back for the stored value (read through `current.ts`'s plaintext accessors — the seam at-rest encryption plugs into), `null` / `""` clear, anything else sets — so the desktop autosave and actovia-ios, which post whole sections/columns back, need no knowledge of masks. `getSettings()` / `c.get('settings')` stay plaintext inside main. A write that moves a secret's destination (`SECRET_DESTINATIONS`: a provider base URL / Azure endpoint, the LightRAG URL; for MCP the effective `url` / `transportType` for `headers` and the `extraConfig` secrets, `command` / `args` — and any edit to `env` itself (an entry added, removed or changed: `PATH`, `npm_config_registry`, `HOME`, `BASH_ENV`… each can swap the program), which counts as a new command — for `env` — a partial PUT that leaves the secrets out clears them too, `prepareMcpUpdate` in `at-rest.ts`) while the secret comes back as its mask, or is not re-sent, clears it — a stored key is never carried to a new host. Secret `args` go only to the command they were saved with: a new `command` refuses masked args, and a PUT that changes `command` without sending `args` writes `args: []` (none of the stored ones follow). A url / args / env / headers / secret `extraConfig` value (or anything on an MCP create) that holds `••••` without being the exact mask is a 400 "re-enter the secret" (`SECRET_REENTRY_REQUIRED`, `params.field` naming the column: `url` / `args` / `env` / `headers` / `extraConfig`) — a mask is never stored. At rest the values are `enc:v1:…` (see Security Considerations); `GET /api/v1/settings/secrets-status` answers `{ encryption: 'on' | 'unavailable', needsReentry: string[] }` for the Settings notices — `needsReentry` holds both the secrets that do not decrypt and those a destination move cleared (`moved.ts`), as plain names. A new schema field whose name `isSecretName()` flags (`…key`, secret, password, token, auth, bearer, credential, cookie, session, `pat` — word by word, so `path` / `author` / `keyboard` are not, nor the allowlisted `max-tokens` / `token-limit` / `session-name` / `session-timeout` / `signature-version` / `pass-through`; a value after a secret flag or under a secret name is masked whatever its shape — all digits (`-u root -p 98765432`, `DB_PASSWORD=12345678`) included) fails `registry.test.ts` until it is put in the registry or on its commented non-secret list.
**The desktop Settings form and masks** (`components/settings/secret-fields.tsx`, `lib/secrets.ts`): every key input is a `SecretInput` — the mask shows as text with a "Saved" addon (and is named for a screen reader as "Saved key ending in abcd" / "No key saved", never read out as bullets); typing (or pasting) replaces the whole mask and deleting from it clears the key (`replaceMask`); an untouched mask posts back as "unchanged", so the per-field autosave is unaware of it. A field a saved secret is sent to is a `DestinationInput`, which says from focus until its edit is saved that changing it clears the secret: `AddressInput` for the provider base URLs, the Azure endpoint, the LightRAG URL, and in the MCP form the url (clears the headers) and the command (with the args: clears the env and masked args). `buildSettingsSave` applies the same destination rule to the payload (`clearMovedSecrets`, a copy of `SECRET_DESTINATIONS` that `tests/unit/renderer/lib/secrets.test.ts` holds equal to main's, and the one shared `normalizeBaseUrl` from `@actovia/shared/utils/base-url`) and posts that key as `null`. The server records every secret a destination move cleared — settings keys and MCP `env` / `headers` / `extraConfig` values — in `needsReentry` until a new value is saved (`secrets/moved.ts`, names only, in `~/.actovia/secrets-reentry.json`, so the prompt survives a restart and reaches actovia-ios; a data reset clears it); the key input asks for it (`clearedSecretsAtom` only mirrors the move until that read lands), and the MCP server card and its form fields list theirs. The MCP form posts the `env` it shows (masks included — never `null`), and shows a `SECRET_REENTRY_REQUIRED` 400 under the field it names (the create/update hooks list that code in `meta.inlineCodes`, so it is not toasted too). Settings → General opens with the notices from `secrets-status` (`settings-form/secrets-notices.tsx`: keychain unavailable; each key to re-enter, by name, MCP servers included).

**Middleware Pipeline** (order in `app.ts`):

0. Compression (`compressLan`, `middlewares/compress.ts`) — registered first so
   it sees every response, refusals and errors included: on the LAN listener
   only (the phone, at home or over Tailscale; loopback is left alone), a
   JSON/text body of 1 KB or more goes out brotli (quality 5) when the client
   takes it — URLSession does over HTTPS by itself — else gzip; never an
   event stream (each frame must leave at once). A chat's history measured
   2.4 MB raw, 360 KB brotli, 725 KB gzip (2026-10-01). Compression updates
   `Content-Length` and `Vary` after replacing Hono's response, because its
   setter merges the previous headers; retaining a static file's original
   length makes the phone reject its compressed sandbox page.
1. Origin gate (`createOriginGate`) — a request must carry no `Origin` (actovia-ios, the Actovia CLI, `tests/api`, and the packaged renderer: a `file://` page in Electron sends none) or, in a dev build only, exactly the Vite renderer's; anything else — a website, another loopback port, `null`, an extension, the artifact sandbox — gets `403`, as does a request on the loopback listener addressed by a public `Host` (DNS rebinding). Runs before CORS so a refused origin gets no `Access-Control-Allow-Origin`. Which listener took a request is in the bindings (`listenerOf(c)` in `server/types.ts`)
2. CORS middleware (`hono/cors`)
3. Auth gate (`authGate`) — on the LAN listener a request needs `Authorization: Bearer <token>` of a paired device (`401` otherwise), except `POST /api/v1/pair`, which the pairing window guards; `/api/v1/devices*` is refused there outright (`403`). Loopback passes straight through. Ahead of the lock gate so an unauthenticated request learns nothing, not even that the app is locked
4. Lock gate (`lockGate`) — rejects all `/api/*` with `423` while the app is locked. `POST /api/v1/lock/unlock` is mounted just before it (after `authGate`), so a paired device can unlock the app from the phone
5. Presence gate (`presenceGate`) — `POST /api/v1/chat/approval`, every `/api/v1/devices*` route and the host routes that act (`POST /api/v1/host/lock|quit|restart`) stand for "the user said so", and the model can reach loopback (`curl` through `terminal`): on loopback they need the `x-actovia-presence` header, a per-launch token held in main's memory and handed only to the main window's top frame over IPC (`api:presence-token`, `src/main/lib/presence.ts`; the renderer's `lib/presence.ts` attaches it) — `403 PRESENCE_REQUIRED` otherwise, so a model can neither approve its own paused call nor pair itself a device. One more key opens the device and host routes alone (`/api/v1/devices*`, `/api/v1/host*`): a CLI pass (`src/main/lib/cli-pass.ts`), which `actovia pair` / `devices` / `lock` / `app quit|restart` get from `POST /api/v1/lock/cli-pass` (loopback only, mounted with the lock router ahead of `lockGate`) by sending the app-lock PIN — `LockManager.confirmPin()`, the lock screen's own lockout, and a correct PIN unlocks a locked app; on top, a stricter limit of its own (`cliPinGate`: past five misses each doubles the wait, after ten no pass is issued until the PIN is typed on the lock screen or the app restarts); `409 PIN_NOT_SET` / `401 WRONG_PIN` / `429 PIN_LOCKED_OUT` / `423 CLI_PIN_DISABLED`. It lasts ten minutes, lives in memory, and is sent in the same header. The model reaches loopback but does not know the PIN. On the LAN `authGate` already required a paired device's token
6. Trace gate (`traceMiddleware`) — wraps each `/api/*` request in an `AsyncLocalStorage` trace (see `src/main/lib/logger/`), sets the `x-trace-id` response header
7. Settings injection — `getSettings()` set on the Hono context per request (served from a cache in `db/queries.ts` that `updateSettings` / `updateSettingField` invalidate — write the `settings` table only through those two)
8. Error handler (`app.onError`, returns JSON errors)

There is no MCP middleware: the chat route itself fetches the active servers' tools per request (see MCP below).

### Database Layer

**Database**: PGlite (embedded Postgres) with pgvector extension

- Location: `~/.actovia/database` (`getDatabaseDir` in `src/main/lib/paths.ts`)
- ORM: Drizzle ORM with Zod schemas
- Schema: `src/main/lib/db/schema.ts`
- Migrations: `resources/drizzle/`
- **Time zone**: every column is `timestamp` without a zone, which drizzle
  writes and reads as UTC wall clock, so the session runs in UTC:
  `pinSessionUtc()` (`src/main/lib/db/session.ts`) is queued right after
  `new PGlite` in `db/db.ts`, ahead of every other query, and
  `createMigratedPglite()` does the same. Before it the session ran in the
  zone PGlite's initdb wrote into the data dir's `postgresql.conf` (the OS
  zone as a fixed offset, `Etc/GMT-8` in Shanghai), so every `DEFAULT now()`
  stamped local wall clock that read back shifted by the offset; migration
  0020 (`0020_utc_timestamps.sql`) moved those values onto UTC, reading the
  old zone as TimeZone's `reset_val`. PGlite 0.5.13's initdb writes UTC
  whatever the OS zone, so only a data dir made by an earlier version holds
  a local one (the tests stand for it with `createMigratedPglite(…, { zone
  })`, a `-c TimeZone=` start parameter). Read timestamps through drizzle, not
  `db.execute` (which returns the zone-less text), and bucket by day with
  `localDateStr()` (`src/main/lib/local-date.ts`), never
  `toISOString().slice(0, 10)`

**Key Tables**:

- `settings` - Global settings (models, API keys, preferences, `colorTone`)
- `chat.provider` / `chat.model` - the model a chat runs on (migration 0019):
  a new chat is saved with the default of the moment, the header's chip
  changes it for that chat alone, and null (a chat older than the columns)
  follows the default. The chat route applies it with `settingsForChat()`
  (`src/main/lib/chat/chat-model.ts`), the snapshot from `settings.modelCatalog`
- `chat.contextSnapshot` - what filled the chat's context on its last run that
  answered (migration 0021, jsonb `ChatContextSnapshot`; ISSUE-235): written by
  `RunRecorder.persist()`, served by `GET /api/v1/chat/:id/context`, left out
  of the chat lists (`chatListColumns` in `db/queries.ts`)
- `knowledge_doc` - Knowledge base source documents + per-doc LightRAG sync status
- `deep_research` / `deep_research_message` - Deep research jobs and progress updates
- `memory` / `memory_usage_log` - User memory and audit trail
- `mcp_server` - Configured MCP servers
- `paired_device` - Devices allowed onto the LAN listener: a name and the SHA-256 of
  the device's token, never the token. Machine-local — deliberately not part of
  `db-io` export/import or of a data reset
- `chat_source` - a chat's numbered sources (migration 0012): every result of
  its `web_search` calls and every page `web_fetch` read, one row per (chat,
  call, rank) with the text the model was given (`content`: a search result's
  extract, a fetched page whole) and the card fields. Derived from `message`,
  which stays the record: `RunRecorder.persist()` saves a run's sources, and
  `ensureChatSources()` (`src/main/lib/chat/sources.ts`) fills in a chat older
  than the table — or restored by `db-io`, which carries messages only — the
  first time it is read. A rank repeats in a chat numbered before 2026-09-29
  (every run counted from 1); the newest row of a rank is that rank. Serves
  `recall({ source })` and the next run's numbering
- `lcm_summary` - a conversation's own memory: what compaction wrote of its
  older part. The text is `content`, one row per summary, by `chatId` (`kind`
  `leaf` | `condensed`, `depth`, the span it covers in `earliestAt` /
  `latestAt`); `lcm_summary_messages` names the messages a leaf stands for,
  `lcm_summary_parents` the summaries a condensed one was made of, and
  `lcm_context_items` is what the chat's context is made of now, in order (a
  `refId` is a `message.id` or an `lcm_summary.id`). A conversation that never
  outgrew its budget has no summaries: its messages are its memory.
  Philharmonic keeps its own in `philharmonic_session_summary`
- `message.runId` - the run a row belongs to: the id of the run's user message
  (backfilled by migration 0008 by walking each chat in `createdAt` order; a
  row with no user row before it is a run of its own). `runId` is on every
  `ChatMessage` on the wire too
- `message.alternateOf` / `message.attempt` - regenerate groups, meaningful on
  a run's user row only (migration 0011, no backfill): `alternateOf` is the
  group's first run, on every run a Regenerate created; `attempt` is
  `comparing` | `chosen` | `folded` | `hidden` (null for an ordinary run).
  Written only by `src/main/lib/chat/attempts.ts`; on the wire as optional
  fields of `ChatUserMessage` (`GET /api/v1/chat/:id` returns them on every row)
- Philharmonic: `agent`, `agent_memory`, `team`, `task`, `task_execution`, `task_execution_event`, `conversation_plan`, `plan_step`, `pm_round_event` (a PM round's decision trail)

The full chat/message tables and indexes are defined in `src/main/lib/db/schema.ts`.

### AI/LLM Integration

**Multi-Provider Support** (built on `@earendil-works/pi-ai` + `@earendil-works/pi-agent-core` 1.4):
pi (since 0.85) has no global registry: every request is routed by `model.provider`
to a provider registered on a `Models` collection, and the process's one
collection is `getKernelModels()` in `src/main/lib/ai/kernel/models.ts` —
the five built-in providers through pi's factories, plus Ollama as a dynamic
provider `ollama` (empty catalog; `providers/ollama.ts` hand-builds the model
per request with `provider: 'ollama'`). `streamFn` from the same file is what
every `Agent` / `agentLoop` streams through; the API key from Settings is
passed explicitly per request and wins over anything a provider would
resolve from the environment. The `/compat` entrypoint is not used.

Model resolution lives in `src/main/lib/ai/providers/`. The catalog-backed
providers (OpenAI GPT, Azure OpenAI, Anthropic Claude, Google Gemini, xAI Grok)
are one `SPECS` table + a `fromSpec` factory in `index.ts` — a row only supplies
the base-URL setting, its fallback, the default model ids, and the pi-ai
`provider` / `api` strings (xAI is `openai-responses`: pi 0.85's xai provider
serves the Responses API only). Every path resolves through the shared
`resolveModel()` in `resolve-model.ts` (do not duplicate model-resolution
logic); it looks the id up in the collection's catalog and accepts an
optional live-fetched `snapshot` parameter (from `POST /api/v1/settings/models`)
to override it. Per-provider fallback defaults (contextWindow, maxTokens; every model is priced at zero — `ZERO_MODEL_COST`, ISSUE-235) and
`MODEL_METADATA_FALLBACK` (narrower scope: only what a provider's own list API
omits) live there. Live model lists are fetched per-provider from
`src/main/lib/ai/providers/list-models/`.

**Chat kernel** (`src/main/lib/ai/kernel/`, spec
`docs/superpowers/specs/2026-09-22-chat-kernel-design.md`):

A **run** is one user message through the final answer, with every model
step and tool result in between; `message.runId` (the user message's own id,
on every row of the run) is the unit that context assembly, compaction and
rendering work in.

- `models.ts` — the `Models` collection and `streamFn` (above)
- `run.ts` — `runAgent(input): AsyncIterable<KernelEvent>` wraps pi's `Agent`
  (`convertToLlm` asserts the run invariant, `beforeToolCall` blocks tools
  disabled in settings and holds a call that touches a secret outside Actovia
  for approval) and yields the kernel's own events, each stamped with
  `runId`: `message_update` · `message_end` · `tool_start` · `tool_update` ·
  `tool_end` · `approval_required` / `approval_resolved` (between a paused
  call's `tool_start` and `tool_end`) · `run_end` (always, with the messages
  that completed) · `error` (after `run_end`, when a provider failed). Stop
  aborts the agent; a partial answer is kept, marked `aborted`
- `approval.ts` — the approval gate's matcher: Actovia's configuration
  (`~/.actovia`'s refused entries, the two API ports, the tool names, grep's
  skipped directories) of `@actovia-ai/agent-guard`'s `createGuard()`
  (`packages/agent-guard/`, ISSUE-270, which holds the rules below; spec
  `docs/superpowers/specs/2026-09-25-secrets-and-exfiltration-hardening-design.md`
  §2.5): `sensitiveTarget(toolName, args, workspaceDir)` → `ask` (the file
  tools on `~/.ssh`, `~/.aws`, `~/.gnupg`, `~/.kube`, `~/.docker/config.json`,
  `~/.netrc`, `~/.npmrc`, `~/.yarnrc.yml`, `~/.pypirc`, `~/.git-credentials`,
  `~/.vault-token`, `~/.azure`, `~/.config/{gh,gcloud,op}`,
  `~/.password-store`, `~/.pgpass`, `~/.my.cnf`, `~/.s3cfg`, `~/.boto`,
  `~/.gem/credentials`, `~/.m2/settings.xml`, `~/.config/{hub,rclone}`,
  `~/.local/share/keyrings`, the browser profiles (Chrome and its channels,
  Chromium, Brave, Edge, Firefox, Arc, Vivaldi, Opera; `~/Library/Cookies`), a `*credentials*` under `~/.config`,
  `~/.cargo` or `~/.terraform.d`, the keychains, or a `.env*` / `*.pem` /
  `*.key` / `id_*` (and their `.bak` / `.old` / `~` … copies) outside the
  chat workspace — resolved through `~`, the cwd and symlinks (async, 250 ms per path
  and 3 s per call: a path not resolved in time is asked about, a
  network root is never resolved); a `terminal`
  command naming one of those, running `security find-*-password` or a CLI's
  print-token command (`gh auth token`, …), or listing other processes'
  arguments (`ps` with options, `pgrep -a` / `-lf`, `/proc/<pid>/environ`), a
  documented heuristic; a `grep` root outside the workspace whose tree holds
  a secret-named file; a `call_mcp_tool` whose argument strings match any of
  those), `refuse` (`~/.actovia/lock.dat`, `~/.actovia/tls/`, and the raw data
  `~/.actovia/database`, `~/.actovia/backups`, `~/.actovia/analytics` — plaintext
  in a pre-encryption backup or while encryption is unavailable, and a glob
  that can expand into them; a `call_mcp_tool` URL or bare port number at
  Actovia's own API ports — blocked, never asked) or
  null.
  Paths compare case-folded on macOS / Windows and without the
  `/System/Volumes/Data` firmlink prefix; a command's summary leads with what
  triggered it. Philharmonic's loops use the same matcher through
  `philharmonic/sensitive-guard.ts` but refuse instead of asking (no window
  to ask in).
  `pending-approvals.ts` holds each paused call until `allowed` / `denied`
  (`POST /api/v1/chat/approval`), `timed_out` (10 minutes) or `stopped` (the
  run's abort — Stop, or the window's request closing); anything but
  `allowed` gives the model "The user declined access to <summary>." Allow
  once is per call, never remembered. The card's Allow button is disabled
  for its first 600 ms and ignores untrusted (script-dispatched) clicks
- `record.ts` — `RunRecorder`: fed every event, `persist()` from the route's
  `finally` saves the run's rows with its duration, puts them into LCM's
  context items **then and there** (`trackContextMessages()` — needs no model
  or key, skips what is tracked, seeds a chat that has rows and no items; it
  used to be the queued job's work, which a quick follow-up did not wait for
  and which a missing key skipped for good), and enqueues the post-run jobs
  with ids only: `lcm-post-turn` compacts, `memory-consolidate` reads the
  conversation when it runs (no conversation travels through the queue)
- `invariant.ts` — `dropBrokenRuns()`: a provider request starts with a user
  message and every tool result follows its tool call; a violating run is
  dropped and logged, never sent (the 2026-09-21 `unexpected tool_use_id` 400)
- `events.ts` — the `KernelEvent` union; `faux.ts` / `faux-boot.ts` — pi's
  scripted provider for tests (see Testing)

**The chat API's contract is `docs/chat-api.md`** — every endpoint, the SSE events and their order, what the model
is sent of earlier runs, regenerate, sources, pages, approvals, compatibility, the invariants and the tests that hold
them, and the checklist for changing it. Read it before changing the chat route, the kernel, context assembly or
either client's chat code, and keep it true in the same change.

**Chat Flow** (`src/main/lib/server/routes/chat.ts`):

1. Retrieve user settings (model selection, API keys); settle regenerate
   groups (`src/main/lib/chat/attempts.ts`, spec
   `docs/superpowers/specs/2026-09-26-regenerate-compare-design.md`) before
   any context is assembled: a user message with `alternateOf` is a
   Regenerate — its row is saved, it and the group's newest other visible run
   become `comparing`, older attempts `hidden`
   (`recordRegenerate`); an ordinary message first closes an open comparison
   (`settleOpenComparison`: the newest answer that did not fail or stop is
   `chosen`, else the older; the other `folded`). A client-sent `attempt` is
   ignored. **The server owns the conversation** (spec
   `docs/superpowers/specs/2026-10-01-chat-history-and-context-design.md`
   §C1–C2): a send is `{ id, message, protocol: 2, advancedTools, … }` — the
   new question only — and the history is read from the database
   (`chat/history.ts`: `loadChatHistory()`, `rowToChatMessage()`, every field
   kept), never from what a client posts (an older client's `messages` is
   accepted; only its last message is used). The question is stamped with the
   server's clock. Reads first order rows by `createdAt`, then
   `orderMessagesByRun()` (`packages/shared/src/utils/run-order.ts`) keeps
   each run together with its question first, ordered by the user rows, so
   a clock correction cannot place an answer above its question. The
   recorder also stamps answers strictly after the saved question and one
   another, before `done` and persistence. With `protocol: 2`,
   `done` is `{ messages: <the run: its question as stored, then its
   answer>, attempts: <every group's stored state> }` and the client merges
   (`mergeRun()` in `packages/shared/src/utils/run-merge.ts`; actovia-ios
   `RunMerge`, same vectors); without it, `done` echoes the whole
   conversation (read from the database) as before
2. Assemble the context (LCM, in whole runs) and bind built-in tools based on
   the `AdvancedTools` selection and `settings.tools.disabledTools`. An
   optional `mcpServerIds` list from the Chat composer’s `@` picker scopes
   connected MCP tools and the prompt directory to those active servers for
   that run; when absent, all active servers remain available. The
   context leaves out the runs a regenerate group keeps from the model
   (`excludedRuns` in `packages/shared/src/utils/attempts.ts`): `folded` and
   `hidden` attempts and, for a Regenerate, every other run of its group —
   the new answer sees neither the answer it stands beside nor the question
   twice. One filter for both paths: the LCM assembler and compaction start
   from `contextRuns()` (so the fresh tail counts runs the model sees, and a
   folded answer never reaches a summary — the span a summary replaces takes
   its context items with it), and with LCM off the stored history goes
   through `runsForContext()`
3. `for await` over `runAgent()`, mapping each kernel event onto one SSE
   event through `createSseWriter` (`routes/chat-sse.ts`): streaming
   `message_update` snapshots of the same message are coalesced on a
   monotonic `STREAM_FLUSH_INTERVAL_MS` clock. A different message or event
   flushes pending output first. Each assistant step sends its final snapshot
   before its tools start. Every message carries `runId`, and writes become
   no-ops once the client has gone.
   A paused call adds `approval_required` (`runId`, `toolCallId`, `toolName`,
   `summary`, `expiresAt`; the summary is the path or command, never
   contents, and is sanitized once at the source — `sanitizeSummary()` in
   `kernel/approval.ts` strips bidi/format controls, shows a line break as
   `⏎` and a tab as `⇥` — then bounded once, centrally, by `capSummary()`:
   `EVENT_SUMMARY_MAX` (8000 chars) for this event, cut from the end so the
   matched trigger survives, with `truncated` / `hiddenChars` set when it
   was; a shorter `MODEL_SUMMARY_MAX` (300) applies only to the separate copy
   the model reads back on decline/refuse (`declinedReason` /
   `refusedReason` / `groupRefusedReason`), never to what the card shows —
   cutting the event summary itself at 300 previously hid a long command's
   dangerous tail from the person approving it (I1 re-review). The desktop
   card renders the event's copy in full, wrapped (`break-all`), never
   CSS-truncated, in a scrolling max-height region, with a "N more
   characters not shown" note when `truncated`; a future actovia-ios client
   mirrors the same rules) and later `approval_resolved` (`outcome`); the
   answer is
   `POST /api/v1/chat/approval` with `runId`, `toolCallId` and a `decision`
   of `allow` or `deny`
   (behind the presence gate; `{ outcome }`, idempotent — the first answer
   stands; `404 APPROVAL_NOT_FOUND` once nothing waits). The renderer keeps
   them in the React Query cache `['approvals', chatId]` (`hooks/use-approvals.ts`,
   written by `stream-manager.ts`) and shows the card at the run's foot
   (`components/chat/run-approvals.tsx`: Allow once / Deny, then the settled
   state), beside the memory lines. Pending requests always show the full
   summary and both buttons outside the folded timeline; the timeline says
   "Waiting for your approval" and pauses its running indicator. Settled
   requests are one quiet native disclosure; their full summary stays
   available in a keyboard-accessible scrolling code region.
4. However the run ends — done, a provider error midway, or Stop (which
   cancels the response stream) — `RunRecorder.persist()` saves the messages
   that completed and enqueues background jobs (LCM compaction, memory
   consolidation) onto the pgmq-backed job queue (`src/main/lib/jobs/`) rather than running
   them inline

**Tool Architecture** (`src/main/lib/ai/calling-tools/`):
Each tool has a description for LLM understanding, a TypeBox parameter schema, and an execute function.

Built-in tools (files in `src/main/lib/ai/calling-tools/`), named in
snake_case on the wire — the names are `TOOL_NAMES` in
`packages/shared/src/constants/tool-names.ts`, the single source of truth for
the tool definitions, the binder, the system prompt, the renderer's dispatch
and the settings registry (migration 0007 rewrote stored rows from the old
camelCase; `toToolName()` maps a pre-rename `disabledTools` key):

`browser_use`, `computer_use`, `create_artifact`, `deep_research`, `edit_file`, `find_files`, `grep`, `image_generation`, `lcm_describe`, `lcm_expand`, `lcm_grep`, `list_directory`, `map_itinerary`, `read_file`, `recall`, `search_knowledge_base`, `terminal`, `update_memory`, `weather`, `web_fetch`, `web_search`, `write_file`.

`map_itinerary` enriches places through Google Places from main with
`googleCloud.googleApiKey`. That key is masked by the API like every other
secret; the card (`components/calling-tools/map-itinerary/`) gets it for
Maps JS over IPC (`maps:js-key`, answered for the main window's top frame
only — `hooks/use-maps-key.ts`, `lib/maps-key.ts`), and loads Places photos
through `GET /api/v1/maps/photo?name=places/…/photos/…&maxWidth=<1–4800>`
(`routes/maps.ts`: the name is validated, the key added in main, fetched with
`fetchPublicHttps()` from the fixed Places host, `Cache-Control: private,
max-age=86400`) — the same route actovia-ios uses over the LAN. The
card's place panel floats over the map's right side on the popover surface,
clear of the map's foot (Google's attribution must stay visible); its
full-screen button opens `itinerary-fullscreen.tsx` (ISSUE-295, after
ChatGPT's map view; Mapbox was looked at and dropped — no photos or reviews,
and a second key): a map of its own with Google's zoom buttons beside a
column listing the day's places, which opens on one (`PlaceDetail`'s
`panel` layout). The map is `map-surface.tsx`, shared by both.

`weather` is Open-Meteo (no key: a geocoding call, then seven days with 24
hourly points, WMO codes, all in the place's local time). The card reads
`details` (everything); the model reads the text block, which is
`summarizeForModel()` — now, a line per day, hours at three-hour steps for
today and tomorrow — because the full week is ~18 k characters and a tool
result stays in the context for the rest of the chat. The result type
(`packages/shared/src/types/weather.ts`) has not changed shape since the
wttr.in years, so rows saved then still render: `conditionNameOf()` reads
WMO and WWO codes alike and `weatherClockHours()` reads ISO, "06:52 AM" and
"300". The card (`components/calling-tools/weather/`) is compact in the
transcript — a line of now, the day's temperature curve on the colour tone's
accent, three segmented days — and opens in place on Details to the
headline, the readings and the week as range-bar rows.

`image_generation` saves every image the moment it has it — a GPT image
model's base64 decoded, a DALL·E link fetched at once (it expires in an hour)
through `fetchPublicHttps()` (`src/main/lib/net/safe-fetch.ts`: https only,
no loopback / private / link-local / metadata address, redirects re-checked,
the connection pinned to the vetted address) — as `~/.actovia/media/<chatId>/<uuid>.<png|jpg|webp>` (`src/main/lib/media/
store.ts`; typed by magic bytes; one failed image fails the call and removes
the files it already wrote). `ImageGenerationDetails` (`types/chat.ts`)
carries per image `{ mediaId, chatId?, mimeType, width?, height?,
revisedPrompt? }` and never bytes; the model's text block gets only the count
and revised prompts. `GET /api/v1/media/:chatId/:file` (`routes/media.ts`)
serves the file — no index, the path is the storage layout; both segments
must match what `saveMedia` writes and resolve inside the media dir, else
400 — with `Cache-Control: private, max-age=31536000, immutable`. Deleting a
chat or a Group removes its media dir (best-effort,
logged); "reset all data" removes `~/.actovia/media`; `db-io` export does not
carry media. Rows written before this (`url`: a `data:` URL or an expired
DALL·E link) still render through `imageSrcOf()`'s legacy branch (a `data:` URL only
when it is a raster image, the chat's remote-image rule). The card
(`components/calling-tools/image-generation/`, built on the beui.dev
`image-generation-loading.tsx`) is a block of the turn of its own kind
(`TurnBlock` `image`, keyed by the call's id and placed where the call was
made), not something `MessageCallingTools` draws, so the frame that shows
the dither field while the call runs is the same element the image resolves
in (with its zoom); a call left without a result by Stop shows nothing.
A `create_artifact` call holds its place the same way: while its arguments
stream (pi keeps a partial call's arguments parsed, and every
`message_update` carries them) the block's `draft` — the title and the code
so far — is drawn as `ArtifactDraft` (`calling-tools/artifact/artifact-card.tsx`:
the card's frame and 400 px height, the newest lines of the code at its
foot), and the result swaps the real card in at the same place. Gemini sends
a call's arguments whole, so there the draft stays empty until the end.

**Interactive UI** (ISSUE-302). `packages/interactive-ui` owns the versioned
`actovia-ui` fence, component registry, streaming compiler and model prompts.
Settings → Personality → Interactive UI controls how often new replies use the
format. Auto adapts to the request, More looks for useful visuals across the
reply, Less uses them selectively, and Off leaves the format out of the prompt.
Explicit format requests guide the three enabled modes. A reply can place
separate fences alongside the relevant Markdown sections.
Desktop, Web, and iOS advertise `interactiveUI: 3` with `interactiveUIIcons: true`.
Hosts that support icons use v4 with the bounded set of semantic icon names.
Older hosts use v3. The markup compiler maps a bounded
HTML-like grammar into a platform-neutral tree. Layout nodes compose with
metrics, sliders, charts, diagram primitives, and current-run search media.
The host attaches opaque media references to tool results, then resolves
those references to search thumbnails and source or watch links.
Search results with a media reference are displayed through the reply's
`Media` nodes. Clients keep the old galleries for early records
without those references. Sources and citation resolution use the full
search results in either case.
Drawn visuals use native SVG or the existing Artifact sandbox. Numeric bindings belong to
one fence and expressions support arithmetic over those values. The React
renderer uses the app's shadcn/Base UI cards, fields, buttons, sliders and
radio groups with the current Color tone. The slider exposes its formatted
value and units to the same input that handles keyboard and pointer events.
Charts and diagrams draw lightweight SVG or CSS, and search media uses the
app's image and video views.
On iOS, SwiftUI renders the same tree from the copy of the compiler bundled
with the app. The compiler runs on a separate actor and receives model text
as data. Refresh the bundle using the command in the package README after
changing the markup protocol.
Pi carries the markup in assistant text, so message storage and ordering also
cover streaming and reload. Completed tags render as they arrive. A malformed
settled fence or render error shows the original source as code. The host can
still prompt v1 or v2 clients with their compatible format. Complex applications
use `create_artifact` and its sandbox.

**MCP toolbox** (`calling-tools/mcp-toolbox.ts`): MCP servers are not bound
tool by tool (providers cap the tools array — OpenAI at 128 — and one server
can exceed it alone). `list_mcp_tools` returns paginated names and short
descriptions, filtered by server, literal query or ripgrep regex. An exact
server and tool lookup returns its full parameter schema. `call_mcp_tool`
forwards the call and returns the result unchanged. Chat's
`<mcp_servers>` prompt block carries a compact directory of connected servers.

**Prompt cache** (spec
`docs/superpowers/specs/2026-10-01-chat-history-and-context-design.md` §A):
providers cache a request by its prefix — tools, then system, then messages —
so nothing in the tools or the system prompt may change between two requests
of a chat unless something real changed. No time in a tool description (the
system prompt has the date, day granularity); the skills index and the MCP
directory are sorted (by slug, by server name); the memory block is per run
(above); the kernel passes the chat id as pi's `sessionId` (OpenAI's
`prompt_cache_key`). Chat Audit's **Prompt cache by run** preset reads each
run's first call (`hit_pct`: read, written and uncached tokens); before this, the first call of every run read 0 % from cache.

**Tool output ages** (same spec, §B; `ai/context-management/aging.ts`): a
tool's output is for the step that called it, so the runs before this one
carry a **digest** of it — a line per numbered source for a search, a
command and its last ten lines for `terminal`, a path and a size for
`read_file`, the first 1 000 characters for most others — past the age
`TOOL_POLICIES` sets per tool (a run's age: how many runs came after it).
`web_search` / `web_fetch` stay whole through the next run (follow-ups dig
into the same results); everything else is whole only in the run that called
it; `image_generation`, `update_memory` and every failed call are never
digested, and a result under 600 characters is left as it is. A past call's
string arguments over 300 characters (a file's content, an artifact's code)
become a note of their length. Every digest names its way back:
`recall({ source: N })` / `recall({ call: "<id>" })`
(`calling-tools/recall.ts`) returns the stored text byte for byte, no
network — except the weather, whose digest says it is stale and to call
`weather` again. Nothing is deleted, calls are never removed and every result
keeps its call (`dropBrokenRuns` holds after aging), and a digest is a pure
function of the stored row, so a past run is the same bytes on every request
and stays cached; changing a digest is a `DIGEST_VERSION` bump. The chat route
ages only while `recall` is bound (it can be switched off in Built-in Tools —
then the context is sent whole), on both paths (LCM on and off); LCM's leaf
compaction summarises from the digests too (`digestAll()`), so a search dump
is not paid for twice and a summary cites sources by number. A new built-in
needs a `TOOL_POLICIES` row (`satisfies Record<ToolName, ToolPolicy>`).

**System prompt** (`src/main/lib/ai/prompts.ts`, `getSystemPrompt({
mcpDirectory, workspaceDir, skillsIndex })`): the policy is autonomy — use
tools without asking or announcing, chain calls until the task is done, stop
only for a real ambiguity or a `<hard_stops>` item (deleting/overwriting
outside the workspace, `sudo`, system-wide installs, `git push`, anything sent
or paid on the user's behalf). Every built-in is explained by its wire name
(`tests/unit/main/lib/ai/prompts.test.ts` holds that — a new tool must be
added there), grouped research / files & shell / output / memory / computer;
HTML and complex visuals go through `create_artifact`. Lightweight presentation
can use Interactive UI when the client advertises support. `<workspace>`,
`<skills>` and `<mcp_servers>` render only when given; citations live under
`<citation_rules>`.

**Chat workspace**: `getChatWorkspaceDir(chatId)` = `~/.actovia/workspace/<chatId>`
(`paths.ts`; not created until used). `terminal(defaultCwd)` and
`findFiles(defaultRoot)` are factories, bound to the workspace when
`bindCallingTools` gets a `chatId` and to the user's home otherwise
(Philharmonic keeps `~/.actovia/groups/<id>` as its own).

**Workspace files, opened from the chat** (`src/main/lib/workspace-files.ts`,
shared contract `packages/shared/src/types/workspace-files.ts`): a write_file /
edit_file call draws a compact file card (`calling-tools/workspace-file/`,
one per file a turn touched — `createBlocks` in `messages.tsx` keeps the first
call's card; write_file's `details.created` says Created / Edited) with Open
(the system's app), Reveal in Finder and Quick look (an in-app read-only
preview: Markdown through `Markdown`, anything else monospaced; past
`WORKSPACE_FILE_MAX_BYTES` (1 MB) or binary it says so and offers Open). An
inline code span in an answer that is an absolute or `~/` path to an existing
file under `~/.actovia/workspace` becomes a link (`components/markdown/workspace-path-code.tsx`:
click opens, right-click is the native Open / Reveal / Quick Look menu); the
lexical rule is `workspacePathCandidate`, then main's cached stat
(`hooks/use-workspace-files.ts`). Every action goes over IPC
(`WORKSPACE_FILE_CHANNELS`, `src/main/lib/workspace-file-actions.ts`, top
frames only) and through `statWorkspaceFile` first: a regular file whose real
path — every symlink resolved — is inside the root, else refused. Open never
runs a file (`opensSafely`: an app, a script, an installer, an executable bit
→ revealed instead). The phone reads one through `GET
/api/v1/workspace/:chatId/file?path=…` (`routes/workspace.ts`; path absolute,
`~/` or relative to that chat's workspace, confined to it; `{ path, name, size,
modifiedAt, kind, content }`; `400 INVALID_PATH`, `403 OUTSIDE_WORKSPACE`,
`404 FILE_NOT_FOUND`, `413 FILE_TOO_LARGE`, `415 FILE_NOT_TEXT`).

### Knowledge Base (LightRAG)

The knowledge base is backed by an **optional, self-hosted LightRAG server** the user runs (Actovia is a client only — see `docs/lightrag-setup.md`). `knowledge_doc` rows are the editable source-of-truth (Settings → Knowledge Base); the `kb-sync` job (`src/main/lib/jobs/handlers.ts`) pushes them into LightRAG via `src/main/lib/knowledge-base/lightrag-client.ts` (delete + re-insert on edit), and `reconcile.ts` on the jobs cron settles each row's `indexStatus` via LightRAG's `track_status`. `resolveKnowledgeBase(settings)` (never throws) gates the `searchKnowledgeBase` tool, bound by `bindCallingTools` for the main chat and every Philharmonic employee loop. Retrieval is context-only (`only_need_context: true`) — Actovia's own model writes the answer. No scoping: one shared KB.

### Deep Research

**Architecture** (`src/main/lib/ai/deep-research/`):

Multi-level recursive research with real-time progress streaming:

1. **Query Generation** (`generate-queries.ts`):
   - AI generates search queries based on topic
   - Configurable breadth (default: 4 queries per level)

2. **Search Execution** (`deep-research.ts`):
   - Executes Brave Search API searches recursively (`braveApiKey`,
     `web-search.ts`)
   - Depth parameter controls recursion levels (default: 2)
   - Processes results and extracts learnings

3. **Result Processing** (`process-search-results.ts`):
   - Extracts key insights from search results
   - Identifies web sources with titles and URLs
   - Determines next research directions

4. **Report Generation** (`final-report.ts`):
   - Compiles all findings into structured Markdown report
   - Includes source citations
   - Stored in database for later retrieval

5. **Progress Streaming** (`src/main/lib/server/routes/deep-research.ts`):
   - SSE connection for real-time updates
   - `jobStatus`: `streaming` → `archived` on success, or `failed` (with an
     `errorMessage`) for any thrown error — search, an LLM call, a dropped
     connection, or the run being stopped — so a job never stays `streaming`
     forever (the desktop card and actovia-ios's 15-minute stall check both
     key off it)
   - Frontend polls for progress messages

6. **The report goes back into the chat** (`ai/deep-research/chat-result.ts`):
   the `deep_research` call returns only the job's id and the research runs
   on, so when the job ends (archived or failed) its outcome replaces the
   text of that tool result row (`settleDeepResearchResult()`, also run after
   the run's rows are saved — a job that fails at once ends first — and once
   at launch for older chats). A follow-up, `recall`, `lcm_grep` and another
   conversation's `lcm_describe` (which lists reports as `research`) read it
   there; before 2026-10-22 none of them could, and the model said the
   research had never run. The card still follows the job by `details.id`

### MCP (Model Context Protocol)

**Integration** (`src/main/lib/ai/mcp.ts`):

MCP is live: servers are rows of the `mcp_server` table (Settings →
Integrations → MCP, route `/api/v1/mcp`; secrets masked and encrypted like
the settings registry). The page shows installed servers and an official MCP
directory, with quick setup for supported endpoints, a GitHub read-only token
setup, and documentation links for providers with extra client requirements.
The configuration JSON preview uses the same masked values as the settings API.

1. **Connection** (`getMcpTools()`, called by the chat route on every request,
   and `getMcpToolsByNames()` for a Philharmonic employee): each active server
   whose settings decrypt is connected over stdio (`command` / `args` /
   `env`), or Streamable HTTP (`url` / `headers`) with
   `@modelcontextprotocol/sdk`, and its tools are cached for five minutes. No
   server is connected at startup. Remote servers do not all require OAuth:
   Settings marks one as unauthorized only after its connection receives an
   MCP OAuth challenge; `/api/v1/mcp/tools` returns the resulting per-server
   `authStatusById` alongside the tools. On desktop, adding a recommended server
   or enabling a remote server opens the browser if it challenges for login.
   Background tool discovery can refresh a saved session.
2. **Tool execution**: through the MCP toolbox (`list_mcp_tools` /
   `call_mcp_tool`, see Tool Architecture). `call_mcp_tool` goes through the
   approval gate like the file tools: every string leaf of its `arguments` is
   checked as a path and with the terminal heuristic, and a URL at Actovia's own
   API ports is refused (`kernel/approval.ts`). The prompt carries a bounded
   server directory. `list_mcp_tools` pages through summaries and returns a
   full schema when given the exact `server` and `tool` names.
3. **stdio args are visible to other programs** while the server runs (`ps`
   shows a process's arguments), so the MCP form warns when an argument holds a
   recognised secret and suggests an environment variable instead; `ps`-style
   commands in `terminal` are asked about.
4. **Authorization** (`ai/mcp-oauth/`): the HTTP flow follows the MCP
   2026-07-28 authorization requirements. It validates Protected Resource
   Metadata, the issuer, HTTPS and PKCE S256, then checks `state` and `iss` on
   the loopback callback before exchanging the code. Tokens are bound to the
   issuer and resource. Configure `extraConfig.oauth.clientInformation` with
   the issuer and client credentials for pre-registration, or set
   `clientMetadataUrl` to a hosted HTTPS Client ID Metadata Document. Set
   `redirectUri` to the registered `http://127.0.0.1:<port>/oauth/callback` for
   either configuration. Dynamic registration remains available for compatible
   providers. The callback times out and closes on cancellation.

### Memory & Personalization Layer

**Memory System** (`src/main/lib/ai/memory/manager.ts`):

A durable, topic-consolidated memory of the user. Key functions:
`runMemoryConsolidation()`, `loadRelevantMemories()`, `formatMemoriesForSystem()`,
`runMemoryInstruction()`.

**Memory entries** (one row per topic/person in the `memory` table):

- `section` - `profile` (durable identity / setup / hard constraints / stable
  preferences) | `topic` (an interest, project, recurring subject) | `person`
- `key` - short stable title (e.g. "Classical Music")
- `summary` - one sentence; `details` - `string[]` of bullets

**Memory Operations** (all in `src/main/lib/ai/memory/manager.ts`):

1. **Consolidation** (`runMemoryConsolidation()`) — `memory-consolidate` job
   after each turn when `memory.autoCapture`. One LLM call sees the
   conversation + the existing memory index and returns `create`/`update`/
   `delete` operations. Prefers updating an existing entry (returning its full revised
   summary + details) over inserting a duplicate. The bar for a new subject
   is high (five tests in `CONSOLIDATE_SYSTEM`), but an entry already held is
   kept true: a fact the conversation shows has changed is updated, one that
   no longer holds is deleted, and two entries that are one subject are
   merged (update one, delete the other) — the owner's aim of 2026-09-30, the
   more you talk to Actovia the better it knows you. Nobody watches this job,
   so its `delete` only switches the entry off (`softDeleteMemory`) and
   Settings → Memory can restore it.

2. **Read filter** (`loadRelevantMemories()`) — pre-turn when
   `memory.useInChat`. One LLM call picks the relevant entries; selected
   entries are recorded in `memory_usage_log` (with the run's id and the
   entry's key/section at the time, so a later delete still has a name to
   show) and get `lastUsedAt` bumped. **The block goes with its run, never
   in the system prompt** (`memory/run-memory.ts`, 2026-10-01): each run's
   user message is preceded by a `<user_memory>` block of the entries chosen
   for that run (`loadRunMemoryBlocks()`, from `memory_usage_log`), rendered
   with their _current_ values in a fixed order (section, then key). Chosen
   afresh every message, the block used to change the system prompt on every
   turn, and with it the provider's whole cached prefix; now a past run's
   block is the same bytes on every request, an edited entry changes the
   runs that used it once, and a deleted or switched-off one drops out of
   every run. The assemblers say which message opens which run
   (`AssembledContext.runHeads`; the LCM-off path the same) and the route
   applies `withRunMemory()`; the kernel gets a copy of the prompt with its
   block — the saved row and the `done` echo are the question alone

3. **User correction** (`runMemoryInstruction()`, the same engine Settings →
   Memory's instruction box uses) — one LLM call turns a free-text
   instruction into `create`/`update`/`delete` operations and returns
   `{ applied, changes: MemoryChange[] }` (`MemoryChange`/`MemorySnapshot` in
   `packages/shared/src/types/memory.ts`): `before`/`after` snapshots per
   change, `null` for a create's `before` or a delete's `after`. The
   `update_memory` tool (`calling-tools/update-memory.ts`, bound for a chat
   with a model and key, except in Deep Research or when switched off in
   Built-in Tools) calls it directly and synchronously, with no
   scope — the model corrects, adds or forgets something without asking
   first (the system prompt's autonomy policy), and not only when told: a
   lasting fact the user states about themselves, or a change to one it
   holds, goes in as it is said (never a one-off detail or the task's own
   specifics); what it did is already in the index the post-run
   consolidation reads, which leaves it alone; "no change needed" is a
   normal result, not an error, and draws no UI. `POST /api/v1/memory/undo`
   (body `{ changes }`, `memory/undo.ts`) reverses a run's changes
   newest-first, each only while the entry's current state still equals that
   change's
   `after` (a missing row counts as `after === null`) — an entry edited
   since elsewhere (Settings, another chat) is skipped and reported, never
   overwritten; running the same `changes` twice is a no-op the second time.

**Which memories a run used**: the chat route sends `{ type: 'memories_used',
runId, memories: [{ id, key, section }] }` over SSE before the first frame,
whenever the read filter selected something (Deep Research runs no read
filter — its prompt carries no memories); `GET /api/v1/memory/usage?chatId=`
(`getMemoryUsageByChat()`) replays the same shape per run for a chat reopened
from history, grouped by `runId` (a pre-migration row with a null `runId` is
skipped, not shown). Renderer: `hooks/use-memory.ts` (`useMemories`,
`useRunMemoryUsage`, `useUndoMemoryChanges`) backs
`components/chat/used-memories.tsx` (the "Used N memories · keys" line and its
popover at the run's foot — a deleted entry still shows its logged key,
greyed; the card opens with a line saying what the memories were for, and each entry's "Fix in chat" — beside its title, owner 2026-09-30, after "This is wrong" read as a verdict — prefills the composer through `chatInputFocusAtom`)
and `components/chat/memory-change-strip.tsx` (the run-foot strip for
`update_memory`: running → done, with per-change before/after and Undo;
`lib/run-memory-changes.ts` derives its state from the run's own messages,
never a separate fetch).

### Philharmonic (multi-agent Groups)

Philharmonic runs multi-agent "Groups" (teams of agents collaborating on tasks).

- Main process: `src/main/lib/ai/philharmonic/` (employee loop, execution engine, agent memory/tools, knowledge-base tools)
- Renderer: `src/renderer/components/philharmonic/`
- Route: `/api/v1/philharmonic`
- **PM execution** (`pm-coordinator.ts`): When a working round is about to stop, the PM can make one more pass over unfinished plan steps. A pending quota or file watch task owns its wake-up, and a staff task still running or queued is left with the employee. New owner messages take priority. `escalateToUser` requires a specific blocker and the evidence checked. The repeat-failure limit blocks a failing operation and gives the agent a chance to continue using its other tools.
- **What a phone needs of it** (actovia-ios's Philharmonic, spec
  `../ios/docs/superpowers/specs/2026-10-23-ios-philharmonic-design.md`): every
  Philharmonic SSE stream (`/conversations/:id/sse`, `/sse`, `/tasks/:id/sse`)
  sends a `: ping` comment line every 15 s (`startHeartbeat()` in
  `server/utils/sse-manager.ts`), so a client tells a quiet round from a
  dropped connection, and deleting a group ends its streams
  (`SseManager.closeTopic()`, ISSUE-249), so a phone watching it reconnects
  and finds it gone; `GET /conversations/:id/messages?after=<messageId>`
  answers only the rows saved after that one (ordered by `createdAt`, then
  `id`; `404` for an id not of the group — `getMessagesAfter()` in
  `db/conversation-queries.ts`). Saved rows are edited later (an agent card's
  parts) with no record of when; `after` remains available for incremental
  reads, while the desktop reads the full list on open and
  after each `message_end` (`GroupChat` does, through `useGroupHistory()` in
  `chat/group-history.ts`) to retain database ordering and edits, and drops a
  response for a group no longer on show; a failed refresh keeps the last
  successfully read transcript and retries on the next revision. A group's
  photos are data URLs, as in Chat — `POST …/messages` refuses an image
  attachment that is a link (400) and fits each one before the row is saved
  (`fitImageDataUrl()` in `ai/utils/image-fit.ts`)
  An employee's face is `GET /api/v1/philharmonic/avatar?seed=&style=&size=`
  (`routes/philharmonic-avatar.ts`, ISSUE-296): the agent's `avatarSeed` /
  `avatarStyle` drawn by DiceBear exactly as the renderer's `EmployeeAvatar`
  draws it (same fallbacks: no seed → `'default'`, an unknown style → the
  default), rasterised to a transparent PNG of `size` px (16–512, default 128) by resvg's WebAssembly build (`ai/philharmonic/avatar-image.ts`; the
  package is a Vite external that forge ships, its `.wasm` read at first
  use), `Cache-Control: private, max-age=31536000, immutable`. The hue disc
  and ring behind it (`lib/hue.ts`'s `pickHue`, FNV-1a over the seed) are
  the client's to draw, as the renderer's wrapper draws them
- **No money** (ISSUE-235, 2026-10-27): the Costs page and `GET /costs` are
  gone. The Dashboard monitors active and recently resolved Group execution
  plans (`GET /api/v1/philharmonic/plans/monitor`); Schedule remains a
  separate view for timed tasks. Employees' `task_execution.tokenUsage`
  and the PM's round `usage` events carry tokens only — a CLI employee's step
  records its turn's tokens (Claude Code's `result` event; Codex reports none
  yet). Older rows may still hold a `cost` / `costUsd`; nothing reads it
- **Its look is Grok's bots** (owner, ISSUE-272, 2026-10-28): the group list
  is roomy rows under 40 px round avatars, the group on show in the
  sidebar's active fill, no outline; the group's bar is its avatar and name, with the members as a small
  avatar stack at the right; the transcript draws the group's voices on
  full-width assistant responses, with a conductor glyph for the PM and an
  avatar/name header above the Markdown. Owner messages use `--bubble` and
  `--foreground` in both themes. Activity and reasoning share a folded disclosure;
  a waiting CLI permission remains visible. The compact plan is collapsed by
  default and pinned above the transcript. The right panel contains Monitor
  (colored Context + Members) and Archive (only explicit `archive_output`
  deliveries). Archive validates existing files/folders within the bound workspace;
  downloads folders as ZIP and offers Reveal. Artifacts are absent from this panel.
  The Dashboard charts actual plan updates over seven local calendar days and
  the current step distribution; empty data stays empty.
- A Group uses its selected project's workDir, falling back to
  `~/.actovia/groups/<id>`. PM and employees receive that same directory in their
  prompts, tool bindings and guards. The PM can perform operational tools itself.
  Owner messages steer a busy PM at the next tool boundary; queued owner rounds
  precede employee reports. `choose_model` switches among configured provider/model
  candidates (including Ollama), while respecting observed context size. Repeated
  identical failed tool calls stop before a fourth attempt, and per-run call budgets
  bound other loops. Every employee runtime shares Settings' maxRunning pool;
  interruption cancels active and waiting tasks. Photos can answer owner questions.
- **Employee experience** (ISSUE-346): ordinary `agent_memory` rows stay
  Group-scoped. Only after the PM accepts a completed plan step,
  `reflectOnReviewedTask()` may store up to five redacted, reusable lessons
  with a null `conversationId`; employee loops read these beside their current
  Group memories. Raw task output is never shared across Groups, and reflection
  failures cannot change the completed task's status
- **Recruitment models** (ISSUE-350): the PM's `recruitEmployee` tool receives
  a bounded list of configured provider/model candidates from the live model
  catalogs and selects one for the employee based on task difficulty. The
  chosen model is validated and persisted; an employee's run resolves it with
  the matching settings snapshot
- A Group created with the localized default title is named from its first
  user instruction after the PM answers. The database update is conditional
  on the title still being the default, and the saved title lands before the
  existing `message_end` refresh so both the sidebar and active header update.
- **Workforce and task access** (ISSUE-430): employees can be created in
  Workforce or recruited by the PM. `inspectWorkforce` returns their current
  roles, capabilities and available resources on demand. A PM delegation
  records its `scope` on the task and an Actovia worker receives the intersection
  of the requested tools, servers and skills and its configured access.
  An empty scope grants no task resources. Scoped workers receive the
  task briefing and retain `ask_pm` for blockers. Coding-agent employees
  execute with their CLI configuration and permission mode.
- **MCP discovery and cache**: the PM can use the owner's active MCP servers.
  `list_mcp_tools` searches compact metadata by literal query or a regex
  backed by `@vscode/ripgrep`. Exact server and tool lookup returns that
  tool's full schema. `call_mcp_tool` runs it. The PM gets live quota and plan
  state with the current turn. Employee and MCP inventories are loaded by
  discovery tools so their changing contents stay out of the system prefix.
- **Questions and blocked employees** (ISSUE-309): `ask-user-registry.ts`
  holds a FIFO per Group with a UUID for each question. Only the head emits
  `ask_user`; reconnect replays that head including its optional `questionId`.
  The desktop sends the id back to `POST /conversations/:id/respond`; older
  phone clients may omit it. The question is part of the group's record
  (`ai/philharmonic/group-questions.ts`, `askOwner()`): saved before it is
  shown as a `pm` row with a `{ kind: 'question', questionId, options,
  status }` part (`GroupQuestionPart`), announced by `message_start` /
  `message_end` and then `ask_user` (with `messageId`); the answer is a
  `user` row with `{ kind: 'answer', questionId }`. The registry's
  `onSettled` moves it `pending` → `answered` | `cancelled` (Stop) |
  `expired` (30 min) through `settleQuestionMessage()` — one conditional
  UPDATE, so of two answers one wins — and emits `question_settled`. A
  question still `pending` with no round waiting on it (the app restarted)
  stays answerable: `/respond` settles it, saves the answer and starts a new
  PM round from it; anything not pending is `409 QUESTION_NOT_WAITING`. The
  desktop draws a saved question as `chat/question-card.tsx` (options, reply,
  then how it ended); the floating panel remains only for a question that
  could not be saved. Answer persistence reserves the head so concurrent
  replies cannot consume its successor; stale ids return 409. A visible question
  times out after 30 minutes with an explicit non-approval result, and aborting
  the round or stopping/deleting the Group cleans up pending waits and timers.
  API employees always have `ask_pm`: a sequential tool that yields a blocked
  report and ends the employee loop using pi's `finishTurn`, with subsequent
  tools refused. Both awaited and background delegation park that plan step
  in `pending` with the question; the PM answers or escalates, then redelegates
  with the answer. The completed task execution records the handoff, while
  `task.output.blockedQuestion` distinguishes it from a completed goal; blocked
  reports are not stored as successful employee experience.
- **CLI follow-ups** (ISSUE-308): after its delegated turn returns, a CLI's
  later turn updates the same employee message's card and text before calling
  the coordinator's `onFollowUp` callback. Reports enter `pmRunRegistry`'s
  per-group FIFO as `report` rounds, use the group's live SSE emitter, and
  skip aborted rounds and deleted groups. Claude Code's
  `system/background_tasks_changed` snapshots (CLI 2.1.203+) keep non-ambient
  background work alive outside a turn; the idle countdown resumes when the
  set drains. Quota readings alone do not mark a new turn or cancel the idle
  countdown. An unprompted text/tool/permission event marks the CLI busy so
  the next delegation waits for its turn to settle. Codex's workspace sandbox
  deliberately still disables network access (its existing permission contract).
- Scheduled tasks (`task.cronExpression` for recurring, `task.runAt` for
  one-off) run via `src/main/lib/ai/philharmonic/scheduler.ts`
  (per-task `node-cron` jobs + a once-a-minute sweep for one-off tasks);
  managed from the chat sidebar's `/scheduled` page
  (`containers/scheduled.tsx`, shared
  `components/philharmonic/schedule/`). The global page aggregates normal
  Chat and Group schedules: `POST /api/v1/philharmonic/tasks` accepts exactly
  one of `chatId` / `conversationId`; normal-chat tasks store
  `input: { kind: 'chat-schedule', chatId }` without a schema migration.
  `scheduled-chat.ts` feeds an internal request through the existing chat
  route with fresh settings, drains SSE through persistence, and treats a
  stream error as a failed run. The internal `scheduled` context flag makes
  tool approvals expire immediately rather than silently authorizing them.
  Scheduled sends to the same chat serialize via `pmRunRegistry`'s `chat:`
  key; deleted target chats are not recreated. These schedules require the
  local app to remain open and use the computer's time zone. Task lists
  refresh on focus and every 30 seconds, with loading/error/retry states.
  Standalone Scheduled is a management list with the shared Chat composer
  fixed below its scrollable content (no New task button). Enter hands a
  request to a fresh Home Chat through the one-shot `pendingChatSendAtom`,
  sending it exactly once with attachments and scheduling context. Its draft
  has a separate atom; when both lists are empty, hide the Upcoming/Recurring
  tabs and center three emoji-led example rows under a Recommended label in
  the area above the composer. Examples fill and focus the composer without
  sending. With existing tasks, the tabs remain available; on initial
  display prefer Recurring when only that list has tasks. Editing opens the original Chat, or a new one if
  the origin was deleted. Task cards link to their Chat/Group; deleted Chat
  origins are marked explicitly. Philharmonic schedules are read-only in this
  manager (including the cancellation API), while Chat schedules can be
  deleted without the origin.
  Chat's `manage_schedule` tool supports list/get/create/update/delete via
  `ai/chat-schedules.ts`. It binds only to interactive ordinary Chat (not a
  Group, Deep Research or a scheduled firing), follows the built-in tool
  toggle, and clarifies missing details before saving. Editing updates the
  same task id; saving an orphan edit adopts it into the new Chat. A conditional
  DB update refuses a concurrent execution/adoption. Missing Chat targets
  become failed, visible tasks; they are never recreated or automatically
  re-armed on restart. Failed one-off tasks remain visible for recovery.
- **CLI discovery:** `agents/login-shell.ts` reads the owner's interactive
  login-shell environment. Its PATH stays first; standard user install paths
  and installed nvm Node versions are appended (newest first, honoring
  `NVM_DIR`). Switching nvm's default does not hide a Codex npm installation
  in another Node version. Both successful shell discovery and its failure
  fallback use this augmentation; Settings → Check refreshes the environment.
- **Quota-aware dealing** (spec `docs/superpowers/specs/2026-10-16-pm-quota-aware-dealing-design.md`):
  what each CLI reports of the owner's quota — Claude Code's `rate_limit_event` on every turn,
  Codex's `account/rateLimits/read` (free; `refreshQuotas()` in `quota-refresh.ts`, at most once a
  minute, and not again for a minute after a failed or empty read) and its rolling updates (merged:
  they keep the stored verdict unless they report a reached limit) — becomes a `quota` agent event and one `CliQuota` per CLI in
  `src/main/lib/agents/quota.ts` (`~/.actovia/agent-quota.json`; a data reset removes it; `toMs` lives
  in the pure `agents/epoch.ts`). The PM's roster names each CLI employee's model and its CLI's quota,
  and its system message carries the active plan (`Active plan:`, a line per step: status, id, title,
  assignee, note); it deals by difficulty, downgrades or calls `waitForQuota({ stepId, employeeId,
  reason })` — which refuses a step outside the active plan and schedules or moves a one-off task
  (`input.kind: 'quota-wait'`) at the reset + 2 min before it parks the step — and applies those
  rules flexibly. Plan-first rule 1 has an exception: a round that continues the active plan (a
  [Scheduled] quota-reset round, or the owner answering about it) does not call `createPlan`. Windows
  are named for people by `quotaWindowLabel()` (5-hour / week / "<model> only: week"; a Codex window
  by its `durationMins`). The PM waits only on LIMIT REACHED; at 90 % or a warning it downgrades or
  runs the step. A step that leaves `pending` (`updatePlanStep`, or delegated) cancels its
  quota-wait task. The window a CLI rejected on is marked `rejected: true`, and a full reading keeps
  a model's own window it does not mention until that window resets — Claude Code reports only the
  running model's windows, so a sonnet reading never erases opus's rejection.
  `delegateTask` refuses only an employee its CLI has rejected without overage
  (`blockedUntil(q, model, now)`: a live `rejected` window that applies to the model, else the
  record's `rejected` state; windows whose reset has passed are ignored; a rejection with no
  window detail blocks for an hour after it was reported); a high or stale reading never blocks. A
  window past its reset reads "reset at … (not re-read since)" to the PM and is never red in the
  members panel, which shows the line (`GET /api/v1/agents/quota`, `hooks/use-agent-quota.ts`,
  `quotaParts(q, now)` in `lib/agent-quota.ts`)
- **Decision trail** (spec `docs/superpowers/specs/2026-10-17-pm-decision-trail-design.md`): every PM
  round records, through `ai/philharmonic/round-recorder.ts`, its trigger, the employee reports it
  read (ids and names), thinking, text, each tool call with its arguments and result, usage and any
  error, masked (`maskLogText`), in `pm_round_event` (migration `0018_pm_round_event`, storage
  `db/pm-round-queries.ts`). A token-only context snapshot is also stored per round and served by
  `GET /api/v1/philharmonic/conversations/:id/context`; it includes the PM prompt, tools, rolling
  summary, recent group messages, provider input usage when reported, and the LCM mark. The recorder never throws into a round: a capture or append failure is
  logged, and a cycle in a call's arguments is stored as `[circular]`. The PM's message — and its
  error or interrupted system row — carries `roundId` and a `{ kind: 'decision', delegations, waits }`
  part; the collapsed "Decision process" line takes its counts from that part, so nothing is fetched
  until it is opened. `GET /api/v1/philharmonic/conversations/:id/rounds/:roundId` serves a round;
  `components/philharmonic/chat/decision-process.tsx` draws it under the message (pure model
  `lib/pm-round.ts`, hook `hooks/use-pm-round.ts`, service `services/philharmonic-rounds.ts`). A
  report whose author is gone shows the current agent's name, or a translated "former employee". The
  PM's context labels each employee report with its author (`ai/philharmonic/lcm/labels.ts`). Chat
  Audit reads it as `group_messages` / `pm_round_events` and the `pmDecisions` preset

### App Lock

A local PIN lock protects the app and gates all API access.

- Main process: `src/main/lib/lock/` (`lock-manager` state machine, `pin-store` using scrypt + Electron `safeStorage`, `idle-watcher`, `lock-config`, IPC handlers)
- The `lockGate` middleware rejects every `/api/*` request with `423` while locked (`/api/v1/lock/unlock` excepted, below)
- Unlock is IPC (the lock screen: PIN, or the Mac's Touch ID) or `POST
  /api/v1/lock/unlock` (`routes/lock.ts`), the one API route mounted ahead of
  `lockGate`. It reads no PIN: a paired device's own biometric (Face ID on
  the phone) stands in for it, the way Touch ID does locally — the trust is
  in holding a device token. `authGate` still runs first, so on the LAN only
  a paired device reaches it; on loopback any local process can, which the
  threat model already trusts (it can read `~/.actovia`)
- The encrypted PIN secret lives at `~/.actovia/lock.dat`
- Renderer: `src/renderer/components/lock/`

### LCM (lossless context management)

Compacts long conversations without losing information, surfacing summaries the agent can expand or grep.

- Main process: `src/main/lib/ai/context-management/` (compaction, context assembler, token counter, status bus)
- Route: `/api/v1/lcm`
- **When it compacts**: once a chat's context items (messages + summaries)
  pass the chat model's `contextWindow × memory.contextWindowPercent`
  (default 75 %) — the route and the `lcm-post-turn` job both hand
  `LcmManager` the model's window (ISSUE-235; before it every chat compacted
  against a fixed 128k, which stays the fallback for a model that reports
  none, or whose window is only `resolveModel()`'s provider default —
  `trustedContextWindow()` in `resolve-model.ts` reads that mark,
  `contextWindowGuessed`)
- Related built-in tools: `lcm_describe`, `lcm_expand`, `lcm_grep`; and `recall`,
  which reads back the full form of an aged tool output (see "Tool output
  ages"), and whose digests leaf compaction summarises from
- **The recall tools read a conversation: this one, or one the user names.**
  `lcm_grep(chatId)` and `lcm_expand(model, apiKey, chatId)` are bound to the
  chat (`bindCallingTools`) and read it when the model passes no `chatId` —
  the model is not handed its chat's id and does not need it (until
  2026-09-29 `chatId` was a required argument nothing supplied; the id does
  show in the workspace path). A `chatId`
  the model does pass is another conversation's, handed over by the user: the
  sidebar's menu of a chat has **Copy conversation ID**
  (`layouts/chat-layout/nav-histories.tsx`), and the system prompt says what
  to do with one — `lcm_describe` with the id first, then `lcm_grep` /
  `lcm_expand` with `chatId`. `lcm_describe` takes a summary id or a
  conversation id; for the latter `describeConversation()`
  (`context-management/conversation-overview.ts`) returns the title, the
  summaries in the chat's context and the text of what was said and not
  compacted, with its Deep Research reports — all of it for a conversation that never was — bounded
  (`OVERVIEW_LIMITS`), newest kept, with the ids of what did not fit. It is
  read-only (another chat's context tracking is never bootstrapped from a
  read), leaves out tool results and the runs a regenerate group keeps out of
  sight, and `calling-tools/lcm-conversation.ts` answers — never throws — for
  an id that is not a uuid or names no chat. This is how one conversation's
  memory reaches another without becoming long-term memory
- **The run is the atom.** `assembleContext(chatId, budget, freshTailRuns)`
  groups context items by `message.runId` (`groupItemsIntoRuns`): the fresh
  tail is the most recent N runs, whole; back-fill adds whole older runs,
  newest first, and stops at the first that does not fit; leaf compaction
  chunks on run boundaries. The current prompt is excluded by `runId` before
  the fresh tail is chosen. Compaction replaces each range transactionally
  and keeps the ordinals of other items stable, so all ranges in one condensed
  pass refer to the same sequence. A request starts with a user message and every
  tool result follows its tool call — a 40-seed property test on a real PGlite
  (`context-assembler.property.test.ts`) holds it. `memory.freshTailSize`
  counts runs (default 6, range 2–24; `freshTailRuns()` clamps a value saved
  when it counted messages). Philharmonic's own LCM keeps a fixed 16-message
  tail

### Sidebar, Library and the account menu

The chat sidebar (`layouts/chat-layout/app-sidebar.tsx`, `SIDEBAR_WIDTH` in
`layouts/shared/resizable-sidebar.tsx`), Philharmonic's and Settings' are
shadcn's `Sidebar` as the base-nova style draws it, with no overrides
beyond the window's drag regions. Under its
title row is `components/app/workspace-switcher.tsx`, the sidebar's title:
the surface on show (Chat / Philharmonic) and a chevron, a shadcn
`DropdownMenu` listing both with a line on what each is for and a check on
the one on show — ChatGPT's ChatGPT / Codex menu (owner, 2026-10-28, back
from ISSUE-237/266's icon tabs). Under it: New, Search, and **Library**
(`/library`, `containers/library.tsx`): interactive artifacts, the latest
successful Markdown write/edit per chat and path, and completed Deep Research
reports, newest first, from `GET /api/v1/library` (`listLibraryItems()`
in `db/queries.ts`, no code; `LibraryItem` in
`@actovia/shared/types/library`; optional `kind` distinguishes file and
research reports from older interactive items). Report cards use
`components/library/report-preview.tsx` and open the actual Markdown or
research report directly; workspace reads retain main's file guard. An
IPC file action accepts a path under either the chat workspace root or the
Group workspace root, resolving symlinks against the selected root before
reading, revealing or opening; other Actovia data stays outside the roots. An
interactive card opens its chat at the card
that drew it, through the same `SearchReveal` state Search chats uses (its
`toolCallId`; the chat's card carries `data-artifact-call`, and
`revealTarget()` lands on it — after a long answer the run's top is a window
or more above it, ISSUE-265). A card draws its page
(`components/library/library-preview.tsx`): the chat card's sandbox
(`calling-tools/artifact/sandbox-frame.ts`) laid out at 1280 × 720 and scaled
down, with the code from `GET /api/v1/library/:chatId/:artifactId/code`
(`getLibraryItemCode()`, the row the chat's card renders), mounted only while the
card is within 400 px of the screen (`hooks/use-in-view.ts`) and out of reach —
no pointer, no focus, `aria-hidden`; the card's title button covers the card
(a frame may not sit inside a button). The account
menu (`layouts/chat-layout/nav-footer.tsx`) has Settings, Get the apps (opens
`components/app/apps-dialog.tsx`, "Actovia everywhere": the iPhone app — Pair
an iPhone goes to Settings → Devices — Health and the CLI, each linking its
docs page), Help & docs, What's new (the GitHub releases), and Lock Actovia
while a PIN is set. The site's URLs are in `external-urls.ts`
(`ACTOVIA_DOCS`, `ACTOVIA_IPHONE_DOCS`, `ACTOVIA_HEALTH_DOCS`,
`ACTOVIA_CLI_DOCS`, `ACTOVIA_RELEASES`); a link opens through the window-open
handler (`openExternalSafely`).

### Sub-apps

Separate renderer entry points under `src/renderer/sub-apps/`: `searchbar`, `quick-chat`, `artifacts`.
Their windows live in `src/main/lib/window.ts`.

- **`searchbar` (the Cmd+F find bar) must stay a view of its own — do not turn
  it into a portal in the main page.** `webContents.findInPage` searches the
  page it runs on, including form-control values, so a bar rendered there finds
  its own input (and its own "1/3" counter) and Enter cycles onto itself
  (measured in a standalone Electron probe, 2026-09-23). It is a
  `WebContentsView` docked under the header, created on first Cmd+F and then
  only shown/hidden (`openSearchBar()` / `closeSearchBar()`), so re-opening is
  instant and no renderer process is left behind per open. Three things are
  load-bearing: `setBackgroundColor('#00000000')` (without it the view paints an
  opaque backdrop — a dark rectangle behind the bar in dark mode), the
  `resize` / `found-in-page` listeners registered once in `createWindow()`, and
  `closeSearchBar()` handing key focus back to the main page. The bar also
  closes itself on a route change (`did-navigate-in-page`, since routes are
  hashes): the page it was searching is gone.
- **`quick-chat`** is a real transparent `BrowserWindow` because the tray summons
  it whether or not the main window exists. It opens on the display under the
  cursor, and the window is deliberately larger than the pill (transparent
  margin) so the pill's own shadow is not clipped.
  What is typed there is handed to the main window: main's
  `transfer-quick-chat` raises it and sends `quick-chat-input`, and
  `installQuickChatBridge()` (`src/renderer/lib/quick-chat-bridge.ts`,
  installed once at boot like the menu bridge — not from a layout, so it
  works from Settings and Philharmonic too) leaves the text for the next new
  chat and navigates to `/`. `Home` gives every visit — every navigation to
  `/`, from `/` itself too — a chat id and a fresh `<Chat>` of its own
  (keyed by the location key), and `Chat` sends the text it finds on mount.
  Before 2026-09-29 `Home` made a new id on every render and never
  remounted `<Chat>`, so with the window already on the landing page the
  text waited in localStorage until a reload.
- Sub-app roots are not `#root`, so `h-full` collapses there — centre with
  `h-screen`.
- **Each sub-app entry builds its own provider tree.** `quick-chat` and
  `searchbar` wrap theirs in a `QueryClientProvider` of their own
  (`createAppQueryClient()`): `I18nProvider` follows `settings.language`
  through `useSettings()`, a React Query hook, and without a client the window
  is blank. The `artifacts` sandbox has no `I18nProvider` and no query client
  at all — nothing there is translated, and its CSP allows no network.
  `tests/unit/renderer/sub-apps/entries.test.ts` mounts the three real entry
  files.

### Frontend Structure

**Stack**:

- React 19 with TypeScript
- React Router v7 for navigation
- Jotai for global state management (atoms in `src/renderer/stores/`)
- @tanstack/react-query for server state fetching
- Tailwind CSS + Radix UI components
- @tiptap for rich text editing (Immersive Editor)
- Monaco Editor for code display
- Three.js for 3D visualizations

**Key Directories**:

- `components/` - Reusable UI components (including shadcn/ui)
- `services/` - API call wrappers (chat, RAG, settings, etc.)
- `stores/` - Jotai atoms for global state
- `hooks/` - Custom React hooks
- `layouts/` - Page layouts (workspace, chat)
- `routes/` - Route definitions
- `containers/` - Page-level components
- `sub-apps/` - Special entry points (searchbar, quick-chat)

**API Communication**:

- All API calls via `fetcher()` utility to `http://localhost:60223/api/*`
- Streaming responses are consumed from the server's `runAgent()`-driven SSE stream (`lib/stream-manager.ts`)
- @tanstack/react-query for caching and revalidation (see "Server state (React Query)" below)

### Server state (React Query)

- `services/*.ts` are pure `fetcher()` wrappers (no React/toast/i18n); each domain has
  `hooks/use-<domain>.ts` with a query-key factory plus `useQuery`/`useMutation` — components never
  import `useQuery`/`useMutation`/`useQueryClient` directly.
- The one client is `lib/query-client.ts` (`createAppQueryClient()`): a failed query is reported
  (`reportRendererError`) never toasted; a failed mutation is reported, then toasted once, globally,
  titled from `meta.errorTitle` (falling back to a localized generic message) unless `meta.silent` is
  set, which skips the toast but not the report (`meta.inlineCodes` does the same for an `HttpError`
  whose code the caller shows in place — the MCP form's `SECRET_REENTRY_REQUIRED`) — hooks never
  catch-and-toast themselves; success
  toasts live in the hook's own `onSuccess`. The one deliberate exception is `use-settings.ts`: its
  save must land in the cache without a revalidating GET (a GET's freshly-bumped `updatedAt` would
  echo through `useForm({ values: settings })` and loop the autosave), so it `try`/`catch`es the write
  itself and toasts both outcomes directly, instead of going through a `useMutation`.
- Defaults suit a LOCAL API: `retry: 1` at 500 ms, no focus/reconnect refetch, `networkMode:
  'always'`; `refetchOnWindowFocus: true` is opted in per query whose data an outside writer
  (actovia-ios, the Actovia CLI, the phone) can change: chat history,
  devices, installed skills, the three logs reads, the Discover feed, and the Ollama probe
  (`use-chat-history.ts`, `use-devices.ts`, `use-installed-skills.ts`,
  `use-logs.ts`, `use-discover-feed.ts`, `use-ollama-status.ts`, `use-chat-context.ts`, and the secrets status —
  `use-secrets-status.ts`, its own `['secrets-status']` root, never under `['settings']`) — plus the memory list
  (`use-memory.ts`'s `useMemories()`), which the chat's own `update_memory` tool and background
  consolidation can both write with the Memory page not open. The remote skills.sh relay uses
  `lib/relay-retry.ts`'s `RELAY_RETRY` instead. `installWindowFocusListener()` (`main.tsx`, at boot)
  follows the window's own focus/blur, not just `visibilitychange`, and feeds every one of those
  opted-in queries.
- The chat list and a chat's messages are what a run changes without a mutation. The list is
  refreshed by the stream manager (`lib/stream-manager.ts`: on the `title` event and however a run
  ends) rather than by the chat page, which is gone when the user has opened another chat. A chat's
  newest page seeds `<Chat>` once, on mount, so `ChatDetail` waits for the fetch of this visit
  (`useChatPage().isFresh`) instead of seeding it with the copy an earlier visit cached —
  without the runs sent since, with a regenerate group's state as it was — and shows
  `chat/transcript-skeleton.tsx` meanwhile (after 300 ms, `hooks/use-delayed.ts`). Older pages are
  `hooks/use-older-pages.ts` (`useOlderPages`: a `useMutation` per page, put in front of the
  messages with `setMessages`; `olderSources` / `olderQuestions` are what the page says of the runs
  not loaded; `historyIds` keeps them from animating in as fresh; a `truncated` row is replaced by
  `GET …/messages/:messageId`), and `hooks/use-older-history-scroll.ts` is the transcript's side:
  a scroll within 600 px of the top — or a first page shorter than the window — loads the page
  before, and the scroll position moves down by what was added (the container is
  `overflow-anchor: none`). `buildCitationSources(segments, cache, olderSources)` starts every
  turn's sources from the unloaded runs', and `ChatToc` lists `older` questions first; picking one
  loads back `through` it, then scrolls there.
- Hook tests: some wrap `renderWithQueryClient` from `tests/unit/helpers/query-test-utils.ts` for the
  mount scaffolding (isolated client, retries off); others still roll their own — not yet a single
  convention across every hook test. `@tanstack/react-query-devtools` is dev-only in `main.tsx`.

### Path Aliases

**Main Process** (`tsconfig.node.json`): no aliases — relative imports, plus the
`@actovia/shared/*` workspace package. Main-process code imports DB row types
straight from `src/main/lib/db/schema.ts` (the shared package must not import the app).

**Renderer Process** (`tsconfig.web.json`):

- `@` → `src/renderer`
- `@actovia/shared/*` → the `packages/shared` workspace package (subpath exports, see its `package.json`)
- DB row types come from `@/types/db` (a renderer-side passthrough of `src/main/lib/db/schema.ts`)

**Brave Search** (`packages/brave-search/src/`, imported as `@actovia-ai/brave-search`):
a workspace package of plain TypeScript over `fetch` — no Electron, no
Actovia import, no dependency — so another project can take it whole:
`createBraveClient()` (gzip, one retry of a 429, `BraveSearchError` with a
`failure` and no key in its message), one function per endpoint
(`llmContext`, `webSearch`, `richSearch`, `imageSearch`, `videoSearch`,
`newsSearch`), the mapping of their answers (`webResultsToSources`,
`imageResultsToMedia`, `videoResultsToMedia`, `newsArticles` / `freshest`,
`richHint` / `richToSource`, `plainTitle`, which `@actovia/shared`
re-exports). What is Actovia's stays in `ai/utils/web-search-util.ts` (the
limits, the merge into numbered sources, `WebSearchError`'s model-facing
messages) and `discover/brave-news-client.ts`. Its tests are
`tests/unit/packages/brave-search/`; `bun run typecheck` checks it
(`typecheck:brave-search`). Every `packages/*` package is `private` and
stays so: they are for the owner's own projects, never published to npm
(owner, 2026-10-28).

**Web Reader** (`packages/web-reader/src/`, imported as `@actovia-ai/web-reader`,
ISSUE-270): reading a page for a model, and fetching a URL someone else
chose, for Node — no Electron, no Actovia import; its dependencies are
`cheerio` and `turndown`. `safe-fetch.ts` (`fetchPublicHttps()` — public
`https:` only, every redirect re-checked, the connection pinned —
`isPublicAddress()`, `resolveAddresses()`, `UnsafeUrlError`),
`pinned-fetch.ts` (`fetchPinned()`: one GET pinned to the addresses its
`checkAddresses` hook judged, never following a redirect, the body decoded
and capped), `local-port-guard.ts` (`createLocalPortGuard({ ports })`: refuse
those ports on this machine, nothing else) and `reader.ts` (`readPage()`:
Jina Reader, then `readDirect()` — redirects followed with a `guard` before
every hop, the main content to Markdown, a PDF through the caller's
`parsePdf`). Actovia's side keeps its paths as thin wrappers:
`net/safe-fetch.ts` re-exports, `net/pinned-fetch.ts` binds the guard and
the user agent, `net/local-api-guard.ts` is the guard on `SERVER_PORT` /
`LAN_SERVER_PORT` with `LocalApiTargetError`, and `ai/utils/web-search-util.ts`'s
`loadDocument*` add LangChain's PDF loader. Jina has a 10-second deadline;
the direct loader retries one connection reset or temporary DNS error per
hop. Both paths log HTTP statuses and transport codes. Tests in
`tests/unit/packages/web-reader/` (the Actovia wrappers keep theirs under
`tests/unit/main/lib/net/`); `typecheck:web-reader`; `private` like
brave-search.

**Shared Code** (`packages/shared/src/`, imported as `@actovia/shared/...`):

- `types/` - Shared TypeScript types
- `constants/` - Constants used across processes
- `utils/` - Utility functions
- `schemas/` - Zod schemas
- `errors/` - Custom error classes

## Important Implementation Notes

### When Working with AI Providers

- Providers resolve a `Model` (from `@earendil-works/pi-ai`) via the shared `resolveModel()` in `src/main/lib/ai/providers/resolve-model.ts` — do NOT duplicate model resolution logic
- `resolveModel()` accepts an optional `snapshot` parameter (live-fetched from `POST /api/v1/settings/models`) to override the pi-ai registry
- Per-provider fallback defaults (contextWindow, maxTokens; every model is priced at zero — `ZERO_MODEL_COST`, ISSUE-235) and `MODEL_METADATA_FALLBACK` are centralized in `resolve-model.ts`
- Model lists are now live-fetched per provider from Settings via `src/main/lib/ai/providers/list-models/`
- Model names/API keys are retrieved from settings (never hardcode)
- One-shot completions go through `completeSimple` from `src/main/lib/ai/utils/complete.ts` (see Shared Utilities) — pi-ai does not throw on a failed request
- `@earendil-works/pi-ai` / `pi-agent-core` 1.4 (the API since 0.85): there is no global `stream`/`complete`/`getModel` — everything goes through `getKernelModels()` (`src/main/lib/ai/kernel/models.ts`); `completeSimple` still comes from `src/main/lib/ai/utils/complete.ts`; the `/compat` entrypoint is not used. `ThinkingLevel` has `max` and no `off` (the app's `off` means no reasoning option). History: `docs/pi-ai-review.md`

### When Working with Database

- Always use Drizzle ORM queries (`src/main/lib/db/queries.ts`)
- Schema changes require running `bun run db:generate` to create migrations
- Vector searches use `cosineDistance()` from pgvector
- All timestamps use `timestamp('created_at').notNull().defaultNow()` — UTC,
  since the session is pinned to it (see Database Layer)

### When Working with Tools

- Tool definitions go in `src/main/lib/ai/calling-tools/`; the `name` is a
  `TOOL_NAMES` entry (`packages/shared/src/constants/tool-names.ts`), added
  there first — snake_case, and never renamed once rows carry it
- Tools are bound conditionally based on the `AdvancedTools` selection and
  `settings.tools.disabledTools`; a call to a disabled tool is also blocked in
  the kernel's `beforeToolCall`
- Parameters are TypeBox schemas (`Type` from `@earendil-works/pi-ai`)
- Enum parameters use pi-ai's `StringEnum([...] as const)`, never
  `Type.Union([Type.Literal(...)])` — that emits `anyOf`/`const`, which
  Google's function-calling schema rejects
- Tool descriptions are critical for LLM understanding
- Return structured data that the LLM can interpret

### When Working with Chat

- The chat route drives `runAgent()` (`src/main/lib/ai/kernel/run.ts`); pi's
  `Agent` handles multi-step tool calling, parallel tools and cancellation
- Persistence is `RunRecorder.persist()` from the route's `finally` — however
  the run ended, the steps that completed are saved with the run's `runId`
- Message content is stored as JSONB in `message.content`; `message.runId`
  groups a run's rows (index `message_chat_run_idx`)

### When Working with the Chat Render Path

- Desktop and Web opt into Interactive UI v7 through `interactiveUILayers`. A `Toggle` defines a binary binding, `showIf` controls the visibility of content and diagram nodes, and `Layer` groups annotations on one diagram. In v6 a `Select` defines a numeric binding alongside sliders, and `Details` renders an inline disclosure. Inputs share state within their fence. Use the Artifact sandbox for custom HTML or executable logic. A focused Artifact iframe forwards Escape over its existing parent bridge.
- Desktop and Web advertise `interactiveUIIllustrations` for static `actovia-svg` fences. This lets the model draw paths, shapes, labels and styles with SVG independently of the control catalog. The Markdown renderer waits for fence closure, validates the XML through `lib/svg-illustration.ts`, and displays it as a bounded image with the SVG title as alt text. Invalid fences keep their source rendering.
- Desktop and Web opt into follow-up suggestions with `followUps`. `messages.tsx` removes the optional final `actovia-follow-ups` fence from the rendered and copied answer. The latest complete answer can offer a visible request in chat or a request to create a Scheduled task. Questionnaire, confirmation and pending approval take priority over suggestions.
- The chat outline reads visible positions on animation frames and binary-searches the cached question nodes. The transcript and viewport resize observers account for late layout. The [scrolling guide](docs/message-scrolling.md) covers this behavior and the corresponding SwiftUI design.

A reply streams at up to ~25 frames a second and every frame gives `<Chat>` a
new `messages` array, so anything that re-renders per frame is paid for
hundreds of times per answer. What keeps it cheap — all of it guarded by
`tests/unit/renderer/components/messages-rerender.test.ts`,
`tests/unit/renderer/hooks/use-chat.test.ts` and
`tests/unit/renderer/lib/markdown-blocks.test.ts`:

- **`useChat` hands out stable callbacks.** `sendMessage`, `regenerate`, `stop`
  and `setMessages` must not depend on `messages` — they read the live list
  from a ref that `setMessages` keeps in sync, and `prepareBody` / the `on*`
  callbacks from refs synced in an effect. `regenerate` is a prop of every
  assistant turn: when it changed per frame, the whole transcript re-rendered
  per frame, straight through its `memo`.
- **One run, one assistant message — in the run's own order.**
  `groupIntoSegments` groups by `runId` (segment key `run:<runId>`);
  `buildAssistantTurn` lays the answer out as `blocks` (`TurnBlock`): the
  model's text and the cards of the tools it called, each card where its
  call was made — text, a card, text — under one `ThinkingTimeline`, with
  one action bar. Text joins the text before it unless a card stands
  between them, so a run that called nothing with a card (a web search, a
  file read — `hasToolCard()` in `calling-tools/tool-cards.ts`) is one
  `Markdown`, as it always was; a tool that failed is a line of the
  timeline, not a card. A `web_search` that brought back pictures or
  videos adds a `media` block at the tool call, even when parallel searches
  finish out of order, less what an earlier call in the run showed
  (`web-search/search-media.ts`); it does not split the text around it
  unless it has media to show. Text in a message whose calls only fetch
  something (web search, web fetch, file reads, grep, the lcm tools — the
  built-ins `keepsTextInAnswer()` is false for) is the model at work
  ("I'll pull the photos."): it is a `narration` step of the timeline,
  drawn as a plain row, and not part of `blocks` or `body`; beside a tool
  with a card, `image_generation` or `update_memory` it stays in the
  answer, since that is often the answer itself (owner, 2026-09-30;
  actovia-ios: `RunGrouper.narratingTools`, `ThinkingStep.isNarration`). Streaming
  text grows in place, which lets settled text above a card sit out the
  frames of the text streaming below it. `body` — every text block joined —
  is what Copy, read-aloud and the panel's Sources section take as the answer. A
  provider error is pinned to the run it ended (`useChat().runError`) and
  shown at that message's foot.
- **The chat header** (`components/chat/header/`, spec
  `docs/superpowers/specs/2026-10-08-chat-header-redesign-design.md`): the
  browser-like tab strip is gone (2026-10-08). `history-arrows.tsx` draws `←`
  `→` beside the sidebar toggle — in the sidebar's top row while it is open,
  in the 44 px header (a fading shadow under it, no rule) once it is away —
  over the app's own page history — a pure stack in `lib/route-history.ts`
  (`historyAtom`, capped at 50, a deleted chat's entries removed), recorded
  once by `useRouteHistoryRecorder` in `layouts/chat-layout/index.tsx`, walked
  by the arrows and by `Mod+[` / `Mod+]` (`Mod+W` closes the chat on screen:
  home, nothing deleted); on a chat page the title (the history list's, live)
  with a dot while replying, `model-chip.tsx` (the chat's own model — `chat.provider` /
  `chat.model`, read through `hooks/use-chat-model.ts`, else the default in
  `providerConfig`; a pick from the cached `modelCatalog` of the providers
  with a key is saved on that chat alone through `PUT /api/v1/chat`
  (`useSetChatModel`), never on the default), `context-ring.tsx` (ISSUE-235:
  how full the chat's context is, from `GET /api/v1/chat/:id/context`
  through `hooks/use-chat-context.ts` and `lib/context-meter.ts` — a ring in
  `text-primary`, `text-warning` once summaries + messages reach LCM's
  mark, the numbers in its tooltip, hidden before a run; a click opens the
  panel on Context) and `chat-menu.tsx` (rename, favourite, export as Markdown / PDF
  through `lib/chat-export.ts` and the `md-to-pdf` route's print sheet
  `main/lib/pdf/print-document.ts`, delete); and the toggle of
  `components/chat/panel/chat-panel.tsx` — Context first (`panel/context-section.tsx`:
  the share used, one stacked bar with LCM's mark, a row per part and the
  free space, "as of" and where compaction starts; the stream manager
  invalidates `['chat', id, 'context']` when a run ends), then Files and
  Activity (Tools + Sources). The three tab labels have no growing counts;
  counts live in the content. Resources derive from the open chat's messages (`chatMessagesAtom`, set by `<Chat>` when a
  message is added or the stream settles) by `lib/chat-panel-items.ts`, each
  workspace-file row opening its guarded preview directly, other rows
  scrolling to their run (`lib/scroll-to-run.ts`, the rail's rule), and an
  artifact row opening its card (`revealArtifactAtom`). It replaced the
  Sources panel: a message's Sources button opens the panel on that run.
  Philharmonic's `chat/group-resources-panel.tsx` leads with Context / Members
  in the same fixed-width panel; Files / Activity sit under More.
  `chat/group-context-section.tsx` draws the PM context snapshot using Chat's
  context meter; `chat/group-context-ring.tsx` opens that section from the
  header. The plan summary in the header opens the full `PlanCard` popover,
  rather than occupying the transcript. `lib/group-panel-items.ts` combines
  live bubbles and persisted tool results from
  `GET /api/v1/philharmonic/conversations/:id/tool-results` (the latest 2,000
  employee tool-end events, joined to their message), so files and sources
  remain accessible after reopening a Group.
- **A regenerate group is one segment** (`type: 'compare'`, key
  `group:<firstRunId>`; spec
  `docs/superpowers/specs/2026-09-26-regenerate-compare-design.md`): the
  question once and the answers on show — two while they are compared, the
  chosen one after, with the folded one behind "1 other version" (that
  link is hidden for now, `SHOWS_OTHER_VERSION` in `compare-turns.tsx` and
  `TurnFoot.showsOtherVersions` on iOS — owner, 2026-09-30; the dialog and
  the choose route still work); `hidden`
  attempts are drawn nowhere. `components/chat/compare-turns.tsx` draws it
  with an `AssistantTurnSegment` (`chat/assistant-turn-segment.tsx`) per
  answer: side by side where the group is at least 880 px wide — the
  answers take the chat's width then, not the reading column's
  (`COMPARE_FRAME`, `cqw` of the scroll area; the question stays in the
  column with every other question) — and behind shadcn `Tabs` below that; which one is
  measured (`hooks/use-min-width.ts`), since it changes what is mounted.
  The states are the server's: `useChat().regenerate` sends the last
  question with `alternateOf` and applies the same rules locally until
  `done` answers (`attemptsAfterRegenerate`, and `attemptsAfterSettling`
  for an ordinary send mid-comparison), and `useChooseAttempt`
  (`hooks/use-attempts.ts`) applies a choice on the click, takes the stored
  states from `POST /api/v1/chat/:chatId/choose` and puts the old ones back
  on a refusal. `CompareTurns` is memoized on the segment and on what it
  reads from the sources map, so a settled group sits out the frames of a
  run streaming below it; each answer of a group cites what came before the
  group and its own sources, never the other's.
- **Unchanged segments keep their identity.** `groupIntoSegments` and
  `buildCitationSources` (`messages.tsx`) take a cache and return the same
  segment objects / source arrays for turns a frame did not touch.
  `AssistantTurnSegment` and `Markdown` are memoized on exactly those
  identities — never build a fresh array or object per render for a prop of
  either.
- **Markdown renders block by block while it streams.** `useMarkdownBlocks`
  (`@actovia-ai/streaming-markdown/react`; the splitter, the healer,
  `remarkHtmlBreaks` and `remarkCjkEmphasis` are that package,
  `packages/streaming-markdown/`, ISSUE-270) splits a changing document into
  top-level blocks (`lib/markdown-blocks.ts` binds it to the renderer's own
  remark config, `lib/markdown-plugins.ts`), each a memoized `MarkdownBlock`, so a frame
  re-parses the last block or two instead of the whole answer. Text that never
  changes (history) is rendered whole. A plugin added to the renderer must be
  added to `markdown-plugins.ts`, not to `markdown.tsx` — that file also holds
  the two "prose is not markup" settings: `singleDollarTextMath: false`
  (`$200 - $300` is money) and GFM's `singleTilde: false` (`19~32°C` is a
  range; only `~~` strikes through) — and `remarkHtmlBreaks`
  (`packages/streaming-markdown/src/remark-html-breaks.ts`): raw HTML is shown as the text it is, except
  `<br>`, which models write and which becomes the line break it asks for
  (on a line of its own it leaves nothing). The last block is
  passed through `healStreamingTail` (`remend` closes an open `**`, `*`,
  `~~`, `` ` `` or `$$` and neutralises a half-typed link; a half-streamed
  `【N-source】` marker is dropped) so nothing flashes as literal markup. The
  `【N-source】` citation chips live in `markdown-citations.tsx`. The
  markers are made nodes of the syntax tree by `remarkCitations`
  (`lib/remark-citations.ts`, in `markdown-plugins.ts`), so a marker is a
  citation wherever the model wrote it — bold, a heading, a link's text, a
  table cell — and stays text only in code; `citationComponents` draws the
  node, looking its numbers up at render from `WebSearchRankMapContext`
  (never through `components`). One chip per place cited (`splitMarkers()`
  in `lib/citation-chips.ts` — a marker naming several sources, or markers
  side by side, are one chip, "Reuters +2", whose hover card shows one
  source at a time under a pager, ← → and "2/3"), drawn as small print so
  the sources
  do not outweigh the sentence — 9px muted text, an 11px round icon, a faint
  pill 16px high on the baseline, its middle on the middle of a Han glyph
  (owner's call 2026-09-29; the 2px raise it had sat 2px high, ISSUE-294;
  actovia-ios draws the same chip). The punctuation that closes
  the sentence stays on the chip's line (`tail`): a chip is a box, and no
  line starts with "。". (A 2026-09-22
  spike compared streamdown, markdown-to-jsx and md4x: the splitter already
  parses in ~1 ms a frame, the same as streamdown's own; markdown-to-jsx has
  no math; md4x emits HTML, not a React tree. streamdown was tried behind a
  switch and dropped — its styling did not drop in over ours.)
- **A remote image loads on tap, not by itself.** The `img` override
  (`remote-image.tsx`'s `RemoteImage`) auto-loads only a `data:` URL, the
  app's own media route, or an `https:` image URL the run's own
  `webSearchResults` carried, exactly (`allowedImageUrls()`: thumbnails,
  favicons, image results — never a result's host, since the injecting page
  is itself a result; threaded through its own context, the same reason
  `WebSearchRankMapContext` exists, so streaming results in never invalidates
  the memoized `components` map); anything else — including `http:` —
  shows a placeholder until tapped. "Loaded" is a module-level
  `Set` keyed by `src`, not React state, so the same URL stays loaded across
  a remount. Shared by every `<Markdown>` caller (chat, Philharmonic, deep
  research, skill READMEs). See docs/security-hardening.md, "Remote images in
  chat" — the CSP stays `img-src *`, so the gate lives here, not there.
- **A render failure stays inside its piece.** Every tool card and every
  answer body is wrapped in `ErrorBoundary` (`card-error-boundary.tsx`): a
  card reading a field its result did not carry shows `RenderFailed` in its
  place (a quiet notice, `border-border/50 bg-background/70` — never the
  tool-failure box's destructive red, since it's our bug, not the tool's), a
  body that will not parse falls back to its plain text, and the error goes
  to the main-process log (`reportRendererError`, `POST /api/v1/logs`) — it
  used to take the whole chat page down to the route's "Something went
  wrong", which also reports now. React boundaries only see errors thrown
  during render, so `installGlobalErrorReporting()` (same file) catches what
  they can't — an event handler, a timer, an unawaited promise — via
  `window.onerror` / `unhandledrejection`; called once at boot in `main.tsx`
  and the searchbar/quick-chat sub-apps, never the artifact sandbox (a
  distinct origin whose CSP allows no network at all — the call would just
  be dead weight there).
- **Asking about selected text** (2026-09-29): text selected inside an
  element marked `data-askable` (an answer's section, a user bubble) gets an
  "Ask Actovia" button (`chat/selection-ask.tsx`, mounted once per chat, it
  listens to the document and holds no messages). The selection goes to
  `chatQuoteAtom` (keyed by chat), is shown over the composer, and is sent
  as plain markdown — `composeQuoted()` in
  `packages/shared/src/utils/quoted-text.ts`: `> ` lines, a blank line, the
  question — so no message shape changes and every provider reads it;
  `chat/user-bubble.tsx` draws it back as a quote via `splitQuoted()`.
  actovia-ios implements the same three functions to the same vectors.
- **Questions from the phone's Health workspace** arrive opening with a
  fenced `actovia-health` block of JSON (the day's snapshot, or a detail
  page's week), then the question. `splitHealth()`
  (`packages/shared/src/utils/health-context.ts`, actovia-ios's
  `HealthContext.split`) takes it off before `splitQuoted()`; the bubble
  draws it as chips (`chat/health/health-context-card.tsx`, rules in
  `chat/health/health-context.ts`) that open into a labelled list. Display only —
  the message sent to the model is unchanged.
- **Memoized leaves take only what they render.** The composer
  (`multimodel-input.tsx`) and `ChatToc` are `memo`'d; don't pass them
  `messages` or anything else that changes per frame unless they show it
  (`ChatToc` compares user messages only).
- **The memory foot subscribes to its own run only.** `UsedMemories` and
  `MemoryChangeStrip` (`chat/used-memories.tsx`, `chat/memory-change-strip.tsx`)
  render under `AssistantTurnSegment`, after the body. `MemoryChangeStrip` is
  memoized on the turn's `messages` array — unchanged for a settled run, per
  the identity guarantee above — and `UsedMemories` reads only its own
  `runId`'s slice of the chat's usage record (`useRunMemoryUsage`'s `select`);
  another run streaming touches neither.

### When Working with Frontend

- Use Jotai atoms for global state (avoid prop drilling)
- **Type scale** (globals.css): `text-2xs` 11 (the
  floor — badges, counters, uppercase labels) · `text-xs` 12 (captions,
  meta) · `text-ui` 13 (sidebar rows, dense UI) · `text-sm` 14 (controls)
  · `text-chat` 14, rising to 16 at a viewport width of 90rem (Chat and Group
  messages and composers) · `text-base`+ for titles. No `text-[Npx]`; the only
  sizes under 11 are the citation chip and a map pin's numeral. `cn()` knows `2xs` / `ui` / `chat`
  as sizes (`lib/cn.ts`: shadcn's `cn` from npm, `createCn` from
  `cn/config`; the bare `'cn'` that `components/ui/*` import is aliased to
  it in `vite.renderer.config.mts` and `vitest.config.ts`) — it would otherwise drop `text-ui`
  beside a text colour. The body is the system face at its regular weight (ISSUE-294: the old
  `* { font-light }` set Chinese in PingFang Light beside Semibold bold); an answer's
  `.markdown` uses `text-chat` with 1.8 line height at either size.
- React Query hooks (`hooks/use-<domain>.ts`) for server data fetching with automatic revalidation
- Always use path alias `@` for renderer imports
- Tailwind + Radix UI for consistent styling
- Keyboard shortcuts go through TanStack Hotkeys (`@tanstack/react-hotkeys`,
  pre-1.0 — pinned exact): `useHotkeys` in `hooks/use-keyboard-shortcuts.ts`
  for the app shortcuts, `useHotkey` for a component's own Escape/arrows. Three
  things the library defaults differently from a hand-written `keydown`
  listener, which every call site here sets on purpose: `stopPropagation`
  (defaults true — set false so `use-lock.ts`'s window-level idle tracker still
  sees the key), `preventDefault` (true — false for Escape/arrows), and
  `ignoreInputs` (false for Ctrl/Meta combos and Escape, true otherwise —
  `Enter` inside an input needs `ignoreInputs: false`). A key that several
  mounted components register (Escape) needs `conflictBehavior: 'allow'`, or
  every duplicate `console.warn`s — disabled registrations included. A key that
  commits an IME composition arrives with `event.isComposing`: guard it.
- **Images load through `LazyLoadImage`** (`components/markdown/lazy-load-image.tsx`,
  the owner's rule of 2026-09-30): a skeleton while it loads, a fade in, an
  icon — or the caller's `fallback` — when it fails; never a bare `<img>` for
  anything fetched from the network. Props: `imgClassName` for the image's
  own fit (`object-contain` for a whole picture, as the search lightbox;
  `object-cover`, the default, for a tile), `referrerPolicy` for hosts that
  refuse an app's Referer (Google avatars, news sites), `loadingClassName`
  for room while a picture of no set size loads (a Markdown image). Used by
  the search gallery and lightbox, the video cards, the citation cards, the
  Discover feed, the map's pins, photos and review avatars, and
  `RemoteImage` for a network Markdown image. Drawn directly, on purpose:
  tiny glyphs (`SourceFavicon`, `<Flag>`, favicon dots), images already here
  (`data:` attachments, avatars, computer-use frames, bundled logos), and
  the image-generation card, whose dither field is its own loading state and
  whose `Zoom` needs the `<img>` itself
- **The window never scrolls, a page's region does.** The main window's
  `<html class="app-shell">` and its body are `overflow: hidden`
  (`globals.css`; not the artifact sandbox, whose pages scroll), and a
  scroll region is `relative`, so an absolutely positioned element inside it
  (an `sr-only` label) is contained by it. Before 2026-09-30 a
  `SecretInput`'s `sr-only` span on a long Settings page, with no positioned
  ancestor, grew the document, and the whole window — sidebar and traffic
  lights included — scrolled up
- Toast notifications are shadcn's base toast (`components/ui/toast.tsx`,
  Base UI's toast manager): `toast.add({ type: 'success' | 'error' | 'info' |
  'warning', title, description, actionProps? })`, mounted once as
  `<Toaster />` per layout — chat/settings/philharmonic

### Motion preference and app discovery

Settings → General → Reduce motion stores `settings.reduceMotion` (migration `0022_reduced_motion.sql`).
Off follows the OS; on always reduces motion. `renderer/lib/reduced-motion.ts` combines both, mirrors the app
preference in localStorage / `data-reduce-motion`, and publishes live changes across windows. `MotionProvider`
wraps the main, quick-chat and searchbar trees through ThemeProvider; the artifact frame uses only the cache,
without querying the API. `public/boot-motion.js` applies the preference before the cold boot splash. CSS
`motion-reduce:` and the global reduced-motion rules honor either source; JS canvases, the composer beam,
carousel and smooth scrolling use the same preference. Loading spinners remain meaningful.

The account menu's Get the apps dialog has original device/Health/terminal vector previews, iOS download and
pairing actions, and documentation/CLI links. App Store URLs use `ACTOVIA_APP_STORE`, without a country prefix.

Group sidebar context menu → Change icon opens `GroupEmojiPicker`: a bundled Emojibase catalogue with bilingual
search and local recents. Save uses the existing conversation PUT; local state changes only after success.
The same menu offers Copy conversation ID, reusing Chat's clipboard hook, translated labels and success/error feedback.
The shared catalogue is at `renderer/lib/emoji-catalog.json`; upstream notices are in `resources/licenses/`.

Background Philharmonic notifications cover watch ready/deadline, blocked employees, PM round completion and
plan completion; completion sends once per round. Mobile push is still a proposal in
`docs/philharmonic-phone-notifications.md`. Remote Web access is research only in
`docs/remote-web-client-proposal.md`; no listener is enabled by that document.

### Motion (read before animating anything)

The bar is Emil Kowalski's design-engineering philosophy (the
`emil-design-eng` / `animate` / `review-animations` skills); the 2026-09-23
audit that applied it is in the commit history (`style(motion): …`).

- **Tokens.** `globals.css` `@theme` redefines the `ease-*` utilities:
  `ease-out` = `cubic-bezier(0.23,1,0.32,1)` (everything entering or
  leaving), `ease-in-out` = `cubic-bezier(0.77,0,0.175,1)` (on-screen
  movement), `ease-drawer` = `cubic-bezier(0.32,0.72,0,1)` (a drawer, the
  side sheet). Never hand-type a curve, never `ease-in` on UI, never
  `ease-linear` except constant motion. Durations: press 100–160, tooltip
  125–200, popover 150–250, modal 200 in / 150 out, nothing on UI over 300.
- **Entrances** are the class strings in `src/renderer/lib/motion.ts`:
  `ENTER` (fade), `ENTER_UP` (fade + 6px rise), `ROW_ENTER` (a row in a list
  still growing — a timeline step, a fresh message), `PAGE_ENTER` (a tab
  swap), `staggerDelay(i)` for a few items together. They are
  `@starting-style` transitions, so no mount effect and no restart. Only for
  what appears occasionally; never on a switch, a select, typing, or the
  result of a keyboard shortcut. Overlays are tw-animate `animate-in` /
  `animate-out` **with `ease-out` beside them** (tw-animate reads the
  token); popovers keep `origin-(--transform-origin)`, modals stay centered.
- **What is deliberate:** the sidebar toggle transitions `flex-grow` for
  200 ms (`layouts/shared/resizable-sidebar.tsx`, only while toggling, never
  during a drag — the one layout-property animation); a fresh run's user
  bubble and reply enter, what the chat opened with does not; tooltips wait
  500 ms for the first and are instant (`data-instant`, no animation) for
  the neighbours; the compaction card lingers 150 ms to fade out; the
  thinking timeline's icon is `thinking-orbs`' `ThinkingOrb` (`working`
  while the run streams, `solving` once it has thought), and waiting for
  the first step is the same orb in the same place (`MessageSpinner`), so
  the two are one figure that stays put; the composer
  is wrapped in `border-beam`'s `BorderBeam` (`pulse-outside` in light,
  `pulse-inner` in dark) — the owner's choice of 2026-09-27, from
  libraries.dev; the find bar has no focus ring: the panel is the field, and
  it only exists while it has focus.
- **Never `transition-all`** — name the properties. Animate `transform` and
  `opacity`; a `width`/`padding`/`grid-template-rows` transition needs a
  reason in a comment. `prefers-reduced-motion` in `globals.css` removes
  movement and keeps opacity/colour at 150 ms — do not add a second rule
  that zeroes everything.
- **Colour:** every tone inherits shadcn's neutral light/dark structural
  surfaces. Tone only functional accents, explicit selection and the user's
  message (`tone-palette.test.ts`). Keep ordinary hover neutral and use
  `bg-selected` for active navigation within the sidebar’s neutral tone scope.
  `text-primary-ink` is readable ink;
  `bg-primary` is the fill, paired with `text-primary-foreground`.
  No raw Tailwind palette colours (`bg-blue-400`) on chat surfaces; use
  semantic tokens (`text-warning` for a heads-up). No `bg-black`/`bg-white`
  except an overlay scrim. A chip on a muted card is `bg-background` with
  `ring-1 ring-border`.
- **Ody in the UI:** `components/app/ody-mark.tsx` (`OdyMark`, the app
  icon's Liquid Glass export, still) on the landing and the lock screen,
  small; the boot splash is the only place he moves.

### Security Considerations

- `docs/security-hardening.md` is the reference: the threat model, what is in
  place and the smaller items still open — read it before touching the server
  middleware, preload, window creation, the LAN listener or the artifact sandbox
- Windows run with `sandbox: true` + `contextIsolation: true`; `hardenRenderers()`
  (`src/main/lib/security.ts`) cancels navigation away from the app, denies new
  windows, opens only `http(s)` / `mailto` links externally, and grants
  permissions only to Actovia's own pages. Never call `shell.openExternal`
  directly — use `openExternalSafely`
- **The artifact sandbox has an origin of its own** (`actovia-artifact://sandbox`,
  `src/main/lib/artifact-protocol.ts`), which is the whole of its isolation:
  model-written code there cannot reach `window.parent`, the preload bridge or
  the API (its CSP allows no network at all, and the origin gate refuses that
  origin). Never serve it from the app's origin again, and never add anything to
  it that needs the API — it gets its code by `postMessage`
- **The API has two faces** (see Middleware Pipeline and `src/main/lib/lan/`):
  plaintext on loopback, with no token — a local process can read `~/.actovia`
  anyway, and browsers are stopped by the origin gate; and HTTPS on the LAN,
  where every request needs a paired device's token and the certificate is
  pinned by the device. A paired device gets the whole API (actovia-ios edits
  provider keys), which is why that path is TLS-only
- **Loopback is not the user.** The model reaches loopback through
  `terminal`, so a route that acts on the user's say-so (answering a tool
  approval, managing devices) goes behind `presenceGate` — see Middleware
  Pipeline. A new such route is added to `PRESENCE_PATHS`
- API keys stored locally in PGlite database, encrypted with `safeStorage`
  (`enc:v1:…`; decrypted only into the in-process settings cache and the MCP
  query results); the API hands them out masked only (see
  `src/main/lib/secrets/` under Backend Server Architecture) — never add a
  route or response that serializes the settings row or an `mcp_server` row
  without `maskSettings()` / `maskMcpServer()`, and never read either table
  except through `db/queries.ts` / `db/mcp-queries.ts`

## Testing

### Framework

Vitest v5 with the following configuration (`vitest.config.ts`):

- Path aliases: `@main` → `src/main`, `@` → `src/renderer` (shared code is imported as `@actovia/shared/...` through the workspace package)
- Test files: `tests/unit/**/*.test.ts`
- Data dir: every test file gets its own scratch `ACTOVIA_HOME`
  (`tests/unit/setup/isolated-home.ts`, a `setupFiles` entry, under the config's
  scratch default) — files run in parallel and must never read each other's
  `~/.actovia` state (logs, `secrets-reentry.json`)
- Coverage: V8 provider targeting `packages/shared/src/` and `src/main/lib/`

### Writing Tests

- Tests live under `tests/unit/`, mirroring the source tree: `src/main/lib/paths.ts` → `tests/unit/main/lib/paths.test.ts`. Test files are never co-located with the module they test — this keeps `src/` free of test files. A dedicated `tsconfig.test.json` (referenced from the root `tsconfig.json`) covers `tests/unit/**/*` for editor support; it is intentionally not part of the `bun run typecheck` gate.
- The default environment is `node`. A test that needs a DOM (rendering a
  component or a hook) starts with `// @vitest-environment happy-dom` and drives
  React with `createRoot` + `act` — still a `.test.ts` file, using
  `createElement` rather than JSX (see
  `tests/unit/renderer/hooks/use-chat.test.ts`). Use it for render-count and
  identity guarantees; pure logic stays in `node`.
- Import the module under test via the matching alias (`@main/...`, `@/...`, or `@actovia/shared/...`), not a relative path — relative paths would need to reach back out of `tests/unit/` into `src/`.
- Tests for main-process code that transitively imports Electron/PGlite must mock those modules:

```typescript
vi.mock('@main/lib/db/db', () => ({ pglite: {} }))
vi.mock('electron', () => ({ app: { getPath: () => '/tmp' } }))
```

- Use `await import('@main/lib/paths')` (alias, not a relative path) after mocks for dynamic import when needed
- **Anything that talks to a model is tested on pi's faux provider**, never
  a key: `registerFauxProvider()` (`src/main/lib/ai/kernel/faux.ts`) puts it
  on the kernel collection, `setResponses([...])` scripts the replies
  (`fauxAssistantMessage`, `fauxText`, `fauxToolCall` from
  `@earendil-works/pi-ai`; a response factory answers from the context). Each
  registration replaces the one before it, so register last and pass
  `handle.getModel()` in. Modules that one-shot through `completeSimple` are
  mocked at `@main/lib/ai/kernel/models` (`getKernelModels: () => ({
  completeSimple })`). See `tests/unit/main/lib/ai/kernel/run.test.ts` and
  `tests/unit/main/lib/server/routes/chat.faux.test.ts`
- **A migration or a query is tested on a real in-memory PGlite** with the
  shipped migrations applied: `createMigratedPglite('0008')` in
  `tests/unit/helpers/migrated-pglite.ts` (plus `migrationFile()` /
  `migrationSql()` to apply the one under test), mocked in as `@main/lib/db/db`
  with `drizzle(pglite)` where the module under test imports `db`

### Shared Utilities

Reusable AI utilities that should be used (and tested) instead of inline implementations:

- `src/main/lib/ai/utils/complete.ts` — `completeSimple()`: the kernel collection's, except a failed request rejects (`LlmRequestError`). pi-ai itself **resolves** on a 429 / bad key / dropped connection, to an empty message with `stopReason: 'error'`, which reads as "the model said nothing". Always import `completeSimple` from here, and make sure the caller's `catch` does something sensible
- `src/main/lib/ai/utils/llm-response-util.ts` — `extractTextFromCompletion()` and `parseJsonFromLlmResponse()` for parsing LLM outputs
- `src/main/lib/ai/utils/conversation-util.ts` — `extractConversationText()` for converting messages to text
- `src/main/lib/ai/providers/resolve-model.ts` — Shared `resolveModel()` with per-provider fallback defaults
- `src/main/lib/ai/utils/image-data.ts` — `bareImageData()` / `withBareImages()`: a chat saves an image attachment as the data URL the renderer shows (`data:image/png;base64,…`), and pi hands an image part's `data` to the provider as it is — Anthropic answered 400 "invalid base64 data", OpenAI got the prefix twice. The kernel's `convertToLlm` strips it from every message it sends (so old chats need no migration), and Philharmonic builds its image parts through `bareImageData()`
- `src/main/lib/ai/utils/image-fit.ts` — `withFittedImages()`: the chat route fits a user message's pictures to the shared limits (`@actovia/shared/utils/image-fit`: 2048 px, JPEG 0.85, PNG when transparent, 3 MB) with `nativeImage` before the row is saved — once, so a past run stays the same bytes for the prompt cache. The clients prepare their own first (the renderer's `lib/prepare-image.ts` in both composers, exodus-ios's `ComposerPicture`); this catches the rest
- `src/main/lib/ai/utils/usage.ts` — `storedUsage()`: the `usage` of an assistant message rebuilt from a stored row. pi reads `usage` off **every** assistant message of a request (each provider clamps its max tokens through `estimateContextTokens`), so a message without one fails the request before it is sent — every request after a chat's first did, 2026-09-23 to 09-29 (`Cannot read properties of undefined (reading 'totalTokens')`). Anything that hands pi an assistant message it did not produce goes through it (chat LCM, Philharmonic LCM); the kernel's `convertToLlm` applies it once more (`withUsage` in `kernel/invariant.ts`) for any history it is handed

## Testing Locally

1. Install dependencies: `bun install`
2. Start dev server: `bun run dev`
3. The app will launch with hot reload enabled
4. Database automatically initialized on first run
5. Configure at least one AI provider in settings before chatting
6. The dev window opens DevTools automatically. A console error whose stack is
   only `VMnnn` / `<anonymous>` frames — e.g. `Cannot read properties of
   undefined (reading 'startTime') at …reportAllChanges` — is not app code (app
   frames show `localhost:5173/src/...`, and nothing here depends on
   `web-vitals`): it is the script DevTools injects for the Performance panel's
   Live metrics, and is noise.

## Common Development Patterns

### Adding a New Tool

1. Create tool file in `src/main/lib/ai/calling-tools/my-tool.ts`
2. Add the name to `TOOL_NAMES` first, then define the parameters as a TypeBox schema (`Type` / `StringEnum` from `@earendil-works/pi-ai`)
3. Implement the execute function
4. Register it in `src/main/lib/ai/calling-tools/index.ts`
5. Wire it into the chat tool-binding logic
6. Add UI toggle if needed in settings

### Adding a New Route

1. Create route file in `src/main/lib/server/routes/my-route.ts`
2. Define Hono route handlers
3. Import and register in main server setup
4. Create corresponding service in `src/renderer/services/my-service.ts`
5. Add a `hooks/use-my-domain.ts` wrapping it in `useQuery`/`useMutation` (see "Server state (React Query)") and use that hook for data fetching in components

### Adding a New Provider

1. Add the `AiProviders` enum member in `packages/shared/src/types/ai.ts`
2. Add a `SPECS` row in `src/main/lib/ai/providers/index.ts` (base-URL
   getter + fallback, default model ids, pi-ai `provider` / `api`). A provider
   that can't go through `resolveModel()` (like Ollama) gets its own module +
   a hand-written `ProviderFn` instead
3. Add a list-models handler in `src/main/lib/ai/providers/list-models/` (e.g., `my-provider.ts`) that normalizes the provider's API response
4. Register the handler in `src/main/lib/ai/providers/list-models/index.ts`
5. Add any per-provider fallback defaults to `MODEL_METADATA_FALLBACK` in `resolve-model.ts` (only what the provider's list API omits)
6. Add its key/base-URL fields to `ProvidersSchema` in `packages/shared/src/schemas/settings-schema.ts` and a tab in `settings-form/providers-tabs.tsx`

### Adding a User-Facing String

1. Add the key to the right namespace in `packages/shared/src/i18n/locales/en/<ns>.json`
   (dot-nested, component-scoped: `chat.composer.placeholder`).
2. Renderer, inside a component or hook:
   `const { t } = useTranslation('<ns>')` → `t('composer.placeholder')`;
   rich text (embedded link/bold) → `<Trans ns="<ns>" i18nKey="…">`. In the
   catalog key, a `<strong>`/`<i>`/`<p>`/`<br>` child MUST be written
   as that literal tag (`<strong>text</strong>`), never a numbered
   placeholder (`<1>text</1>`) — react-i18next's default
   `transKeepBasicHtmlNodesFor` renders exactly those 4 tags literally
   (notably, `<b>` is NOT in the default allowlist — write it as a numbered
   placeholder like any other non-allowlisted element), and a numbered
   placeholder for one of the 4 silently drops the child's content at
   render time. Numbered placeholders (`<1>`, `<2>`, …) are only
   correct for elements outside that allowlist (a custom component, `<a>`,
   `<span>`, etc.). `bun run i18n:check`/typecheck/lint do not catch a wrong
   choice here — a real render test does (see
   `tests/unit/i18n/chat-namespace.test.ts`'s
   `composerTools.mcpDialog.description` test for the pattern). If the
   file already has `useTranslation('<otherNs>')`, switch to the array form
   `useTranslation(['<otherNs>', '<ns>'])` — keep the existing namespace
   first so already-written bare `t('key')` calls keep resolving unchanged —
   and prefix every new lookup with `<ns>:`.

   A numbered placeholder's `<N>` is the child's raw 0-indexed position in
   the FULL `<Trans>` children array — text nodes and an explicit `{' '}`
   each occupy their own index too, not just element children. A block
   with two `<code>` children separated by plain text (`[text, <code>,
   text, <code>, text]`) numbers them `<1>` and `<3>`; adding a `{' '}`
   anywhere before the second one shifts it to `<4>`. This makes such a
   block fragile against `bun run fmt`/oxfmt reflowing the JSX (a
   line-wrap can insert or remove an explicit `{' '}` with no visible
   change to non-`<Trans>` rendering, but it renumbers everything after
   it) — a real incident shipped with a fully green test suite because
   the test hand-copied the children into a `createElement()` call
   instead of rendering the real component, so the reflow-induced
   renumbering had nothing to fail against. For any `<Trans>` block with
   two or more non-allowlisted (numbered) children, extract it into its
   own exported component and have the test `await
   import('@/path/to/the/file')` and render that component directly —
   never hand-copy its children into the test (see `s3.tsx`'s
   `PublicReadAccessNotice` and its render test in
   `tests/unit/i18n/settings-namespace.test.ts` for the pattern). Don't
   trust a manual count of the children either — dump the actual
   compiled array (`React.Children.forEach` over the component's own
   `props.children`, or an `esbuild --jsx=transform` compile) before
   writing the catalog's placeholder numbers.

3. Renderer, outside a component/hook (a plain exported function, a
   module-level helper, a `src/renderer/services/*.ts` function) —
   `useTranslation()` isn't callable there. Import the shared instance
   directly: `import { i18n } from '@/lib/i18n'` → `i18n.t('<ns>:key')`
   (always the explicit `ns:key` form — the raw instance has no namespace
   bound beyond the global `defaultNS: 'common'`).
4. Main process: `mainI18n.t('<ns>:key')` (or the `mainT()` helper in
   `src/main/lib/i18n.ts`, which additionally tolerates `mainI18n` being
   unassigned during a failed boot).
5. Dates/numbers: `useFormat()` (renderer). Never build a sentence by
   splicing a hand-formatted date/number into raw English word order — pass
   it as an interpolation param to a translated key instead.
6. Non-English catalogs are filled by the machine-translation pass — do not
   hand-edit them.
7. `src/renderer/components/ui/**` (shadcn primitives) is permanently out of
   scope for extraction — the generator (`bun run shadcn:generate`) overwrites
   these files and drops any `t()` calls added by hand.
8. Before extracting a string into an existing function scope, check whether
   that scope already binds a local `t` (a loop variable, a destructured
   field, anything) — a shadowed `t` compiles fine today but breaks the next
   namespace pass that adds a real `t()` call in the same scope.
9. **This is enforced, not just convention.** `tests/unit/i18n/no-hardcoded-strings.test.ts`
   (part of `bun run test`, so gated on every commit) scans every
   `src/renderer/**/*.{ts,tsx}` (excluding `components/ui/**` and
   `sub-apps/artifacts/sandbox.tsx`) for JSX text nodes (`.tsx` only),
   literal multi-word `placeholder` / `aria-label` / `title` / `alt`
   attributes (an example in a placeholder is `examplePlaceholder`, "e.g.
   {{example}}" in `settings.json`), `toast.add({ title | description })` values (including template literals
   and ternaries, in both `.ts` hooks/services and `.tsx` components), and
   `label:` properties in `src/main/lib/menu.ts`/`tray.ts` that aren't
   routed through `t()`/`<Trans>`/`mainT()`. A new hardcoded string fails
   the suite immediately — add a catalog key instead. The only escape
   hatch is `tests/unit/i18n/allowlist.ts`, reserved for genuine proper
   nouns/brand names/technical identifiers (a GitHub org slug, a license
   name, a URI scheme prefix) — never for deferred i18n debt; every entry
   needs a real reason.

### Test-ID Checkpoints (traceability)

When adding or generating an interactive element that warrants test coverage:

1. Add a semantic id to `packages/shared/src/constants/test-ids.ts` (the value mirrors the
   object path, camelCase → kebab-case), e.g. `TEST_IDS.lock.unlockButton` →
   `'lock.unlock-button'`.
2. Apply it on the element: `data-testid={TEST_IDS.lock.unlockButton}`. For the
   `PinInput` (and similar wrapped components), pass the `testId` prop instead.
3. Reference the same constant from a Playwright test in `tests/` via
   `getByTestId(TEST_IDS.lock.unlockButton)`. (Playwright does not resolve the
   workspace package specifier — import `TEST_IDS` via a relative path,
   `../../packages/shared/src/constants/test-ids`, in specs.)

Rules enforced by the Vitest linkage test `test-ids.linkage.test.ts` (runs in
`bun run test` and the pre-commit hook):

- every registry id must be applied in `src/renderer` (no orphan ids),
- every registry id must be referenced by at least one test (no uncovered ids),
- never use a raw string `data-testid="..."` — always go through the registry.

Ids are a durable contract: never rename or regenerate an existing id; only add
new ones. Dangling references to non-existent ids are caught by TypeScript (the
registry is typed). `data-testid` attributes are stripped from packaged release
builds by a small Vite `transform` plugin in `vite.renderer.config.mts` gated on
`STRIP_TEST_IDS=1` (set by `bun run make` / `bun run publish`); dev, `bun run package`
and E2E builds keep the markers.

## Code Structure

Main process:

- `src/main/main.ts` — app bootstrap, lifecycle, IPC + server startup
- `src/main/lib/server/app.ts` — Hono server + route registration
- `src/main/lib/server/routes/` — API route handlers
- `src/main/lib/server/middlewares/` — LAN compression, origin gate, auth gate, lock gate, presence gate, trace, error handler
- `src/main/lib/ai/providers/` — LLM provider resolution (`resolve-model.ts`)
- `src/main/lib/ai/providers/list-models/` — Live model catalog handlers per provider (`anthropic.ts`, `openai.ts`, `google.ts`, `xai.ts`, `ollama.ts`); each normalizes that provider's list-models API response into `{ id, displayName, snapshot: ModelSnapshot }`, dispatched by `index.ts` and called from `POST /api/v1/settings/models`
- `src/main/lib/ai/kernel/` — the chat kernel: `models.ts` (the `Models` collection, `streamFn`), `run.ts` (`runAgent()`), `record.ts` (`RunRecorder`), `invariant.ts` (`dropBrokenRuns()`), `approval.ts` + `pending-approvals.ts` (the approval gate for secrets outside Actovia), `events.ts`, `log-throws.ts` (`loggingThrows()`: pi keeps only the message of what is thrown into it, so `streamFn`, `convertToLlm`, `beforeToolCall` and the listener log the Error — scope `kernel`, once, with the chat and the run — and throw it on), `faux.ts` + `faux-boot.ts` (pi's scripted provider; `ACTOVIA_FAUX_PROVIDER=1`)
- `src/main/lib/chat/history.ts` — the conversation as the server reads it (`loadChatHistory()`, `rowToChatMessage()`); the chat route's history, never a client's. `findToolCall()`: an earlier call's arguments and stored result, for `recall`
- `src/main/lib/chat/page.ts` — history a page at a time (`loadChatPage()`, `compactRow()`, `limitRow()`, `loadChatRow()`); wire types in `packages/shared/src/types/chat-page.ts`
- `src/main/lib/chat/context-snapshot.ts` — the Context view's data (ISSUE-235): `measureContext()` (a request's parts, a picture at `IMAGE_TOKEN_ALLOWANCE`) and `scaleSnapshot()` (to the provider's input for the run's first call)
- `src/main/lib/chat/sources.ts` — the `chat_source` table: `sourcesOfRows()` (a run's sources from its rows), `saveChatSources()`, `ensureChatSources()` (fill in an older or imported chat), `highestSourceRank()`, `getChatSource()`, `listChatSources()`
- `src/main/lib/ai/context-management/aging.ts` — tool output aging (`TOOL_POLICIES`, `ageToolOutput()`, `digestAll()`, `DIGEST_VERSION`); see "Tool output ages"
- `src/main/lib/chat/attempts.ts` — regenerate-group transitions (`recordRegenerate`, `chooseAttempt`, `settleOpenComparison`, `pickAutoChoice`); the only writer of `message.alternateOf` / `message.attempt`
- `src/main/lib/presence.ts` — the per-launch user-presence token (see Middleware Pipeline, presence gate)
- `src/main/lib/cli-pass.ts` — the PIN-bought pass that opens the device and host routes for the CLI (see Middleware Pipeline, presence gate)
- `src/main/lib/remote-debugging-guard.ts` — `main.ts`'s first import: a packaged build exits when started with a Chromium remote-debugging switch (`remote-debugging.ts`), which would expose the main frame and its presence token
- `src/main/lib/ai/calling-tools/` — built-in agent tools (snake_case names from `packages/shared/src/constants/tool-names.ts`) and the MCP toolbox (`mcp-toolbox.ts`)
- `src/main/lib/ai/skills/` — skills.sh client, install store, and the prompt seam (see Skills)
- `src/main/lib/analytics/` — DuckDB chat-audit snapshot + read-only query wrapper (see Chat Audit)
- `src/main/lib/media/` — generated images on disk (`store.ts`: `mediaDirFor` — the one way to name a chat's / Group's media dir, refusing a bad id — `saveMedia`, the `resolveMediaFile` path guard the media route uses, per-chat / per-Group / all removal); see the `image_generation` note
- `src/main/lib/net/` — Actovia's paths over `@actovia-ai/web-reader` (see Path Aliases): `safe-fetch.ts`: `fetchPublicHttps()` / `isPublicAddress()`, the SSRF guard for a URL someone else chose (see `docs/security-hardening.md`); `local-api-guard.ts`: web_fetch cannot reach 60223 / 63129; `pinned-fetch.ts`: `fetchPinned()`, web_fetch's built-in loader's GET, pinned to the addresses it judged and never following a redirect itself
- `src/main/lib/ai/philharmonic/` — multi-agent Groups
- `src/main/lib/ai/context-management/` — LCM
- `src/main/lib/ai/memory/` — personalization memory (consolidation + recall)
- `src/main/lib/lock/` — app lock (PIN, gate, idle)
- `src/main/lib/db/` — Drizzle schema + queries (PGlite)
- `src/main/lib/search/` — chat search, PGlite only (`searchChats()` in
  `db/queries.ts`; there is no other backend — migration 0016 drops the
  retired one's `settings.fullTextSearch` column and launch drops its
  `index-message` queue). `GET
  /api/v1/chat/search?query=` answers one row per chat
  (`@actovia/shared/types/chat-search`, actovia-ios decodes the same): title
  or message holding every word, newest match first, 30 chats, ≤ 3 plain-text
  snippets each (`snippet.ts`; `chat-search-results.ts` folds the hits).
  Each snippet names its message and its `runId`. The desktop's Search
  chats dialog is cmdk over it; a hit opens the chat at that run
  (`lib/reveal-search-hit.ts`, `hooks/use-reveal-search-hit.ts`: the run is
  loaded back `through` if it is on an older page, the query's words in it
  are marked with the CSS Custom Highlight API — `::highlight(actovia-search-hit)`
  — and the first is scrolled a third of the way down, looked at again once
  late layout settles); a title-only hit opens at the newest
- `src/main/lib/knowledge-base/` — optional LightRAG knowledge base: HTTP
  client, `resolveKnowledgeBase()` (never-throws), and the `kb-sync`
  index-status `reconcile.ts`
- `src/main/lib/discover/` — Home Discover feed: Brave News client, memory-driven
  query generation, `runDiscoverRefresh` (see docs/superpowers/specs/2026-09-05-home-discover-feed-design.md)
- `src/main/lib/jobs/` — durable job queue (pgmq-backed): `queries.ts`
  (enqueue/read/delete/archive/purge), `handlers.ts` (per-queue job logic),
  `worker.ts` (`enqueueAndProcess()` + periodic sweep). A finished job is
  deleted; only a job given up on is archived, and archives are truncated at
  launch — payloads carry whole conversations. No payload carries an API key:
  the handler reads it from settings when it runs (`job-api-key.ts`), and
  launch strips one an earlier build queued. Decouples chat.ts's post-turn
  side effects (LCM compaction, memory consolidation,
  `kb-sync`, `discover-refresh`) from the request/response cycle.
  `queries.ts`'s `enqueueJob` stamps the ambient `traceId` onto the payload
  (`__originTraceId`); `worker.ts` runs each handler in a `withTrace` linked
  to it
- `src/main/lib/logger/` — OpenTelemetry-shaped structured logging (no
  `@opentelemetry/*` dep), Actovia's configuration of `@actovia-ai/logger`
  (`packages/logger/`, ISSUE-270: the writer, the record, the trace context
  and the source mapper live there): `record.ts` (LogRecord shape +
  severity/exception mapping, stacks mapped through `source-map.ts`),
  `resource.ts` (service/process identity), `trace-context.ts`
  (`AsyncLocalStorage` per-unit-of-work trace ids — `withTrace` /
  `currentTrace` / `bindTraceAttributes`, the package's one instance),
  `index.ts` (the `logger` API, call signature unchanged), `secret-mask.ts` (every secret value decrypted
  so far — fed by the settings cache fill and each MCP row read — masked in
  each line before it is written). `withTrace` wraps the `/api/*` middleware, the
  job worker, and the scheduler. JSONL at `~/.actovia/logs/`; read via
  `/api/v1/logs` (filters incl. `traceId`; `q` — the search box's words,
  `-word`, `scope:` and `trace:`, parsed by `parseLogQuery()` in
  `packages/shared/src/utils/log-query.ts`; `levels=error,warn`; a
  `from`/`to` window; the response carries a per-level `histogram` drawn
  without the levels and the window, which the chart sets) +
  `/api/v1/logs/scopes` and the Settings → Logger tab; `POST /api/v1/logs` is the renderer reporting an
  error it caught (`lib/report-error.ts`), written under a
  `renderer/<scope>` surface — or, with `source: 'ios'` in the body, a
  paired actovia-ios device reporting its own local errors over the LAN
  listener, written under `ios/<scope>` instead; either accepts a single
  report or `{ reports: [...] }` (capped at 50). See
  `docs/superpowers/specs/2026-09-06-standardized-logging-design.md`.
  **Errors and stacks:** whatever is caught is logged under `error` as it
  was caught — `{ error: err }`, never `String(err)` or `err.message`, which
  is where a stack is lost. `toAttributes` (`record.ts`) turns an Error into
  `exception.type` / `exception.message` / `exception.stacktrace`: the stack
  with every frame that points into a built file rewritten to its source
  position (`at e (src/main/lib/ai/utils/usage.ts:7:27)`, not
  `chat-Cw3ZonVn.js:1:91`; the function name stays the built one — the maps
  carry no names), and `exception.stacktrace_raw`, the stack as thrown, only
  when mapping changed it. `source-map.ts` (the package's `createSourceMapper`,
  rooted at the running build's `.vite`) does the rewriting from the hidden
  source maps the build writes (see the Vite configs under Tests & config):
  it reads a `.map` only when an error is being logged, only for a file under
  the running build's own `.vite/` (a client names the paths in what it
  reports), holds the parsed map until five minutes pass without an error,
  and never throws — a frame it cannot map stays as it was. A site that logs
  an error's name alone because its message can quote a conversation or a
  key (a failed drizzle write: the chat route's persist, the job queue's
  enqueue) adds `'exception.stacktrace': stackFramesOf(error)`: the frames,
  no message. `POST /api/v1/logs` maps a renderer report's `stack` /
  `componentStack` the same way, before clipping them (what was sent stays
  under `stack_raw` / `componentStack_raw`); an `ios/` report is written as
  sent. Stacks pass through `secret-mask.ts` like every other line. What is
  thrown inside pi's own code (a provider's request builder) never reaches
  the logger as an Error — pi catches it and keeps its message; what the
  kernel's own functions throw is logged first (`kernel/log-throws.ts`)
- Chat, Philharmonic PM and Actovia employee runs record executed tool
  failures in Logger under `tools`. The record carries the tool call ID and
  the chat, message or execution ID. The post-execution hook excludes approval
  blocks and cancellations. MCP request errors and Web Fetch's Jina and
  direct reader errors share the tool call ID. MCP's protocol `isError`
  reaches the agent as a tool error.
  Tool arguments, results and upstream error messages stay out of the
  common failure record.
- `src/main/lib/automation/runtime.ts` — thin native CLI adapters for upstream
  `agent-desktop` (1.1.0) and `agent-browser` (0.41.2), shipped via asarUnpack.
  `calling-tools/computer-use.ts` limits desktop actions to allowlisted running
  apps and refs from that app's snapshots; it excludes Actovia and retains the
  ⌥⇧⎋ stop switch. `calling-tools/browser-use.ts` owns an isolated browser session
  and closes it when a run ends. Neither adapter accepts caller overrides of
  sessions, executable paths or connection targets. Desktop availability remains
  gated by `settings.computerUse.enabled`; `/computer-use/apps` lists upstream
  running apps. No in-house screenshot loop or Swift input helper is shipped.
  Settings → Computer & Browser Use also persists `computerUse.browser`:
  availability, visible windows for new sessions, and the per-run action budget.
  Disabling browser use blocks subsequent actions but still permits cleanup.
- Settings → Philharmonic (`?tab=philharmonic`) persists Group controls under
  `agents.philharmonic` in the existing JSON settings column. Shared defaults
  and `resolvePhilharmonicSettings` drive Staff concurrency (separate from the
  coding CLI limit), PM/API employee tool budgets, repeated-failure limits,
  and optional model routing. New rounds/tasks pick up the settings; coding
  CLIs retain their own internal tool limits. The Philharmonic page also
  contains coding CLI installation, worktrees, and session keep-alive. Legacy
  `?tab=agents` links resolve to Philharmonic; Agents is no longer a separate
  sidebar entry. Group Markdown uses the responsive Chat body size and the
  shared 1.8 line height and block spacing. Trace text is 13px.
- `src/main/lib/i18n.ts` — the main-process i18next instance (`mainI18n`),
  `resolveEffectiveLocale`, and the `get-app-locale` / `set-app-locale` IPC
- `src/main/lib/ipc.ts` — main-process IPC handlers
- `src/main/lib/attachment-actions.ts` — Save / Copy for a chat attachment
  (`ATTACHMENT_CHANNELS`, `packages/shared/src/types/attachment-actions.ts`):
  the renderer names the attachment (its `data:` / media-route / `https:` URL
  and file name), main shows the native save dialog and writes only where the
  user chose, pops the native right-click menu (Save Image As… / Copy Image,
  or Save As…) and puts a copied image on the clipboard as a PNG. A media URL
  is read off disk through `resolveMediaFile`; any other loopback URL is
  refused; 64 MB cap; a window's top frame only. Renderer side:
  `src/renderer/lib/attachment-actions.ts` and
  `src/renderer/components/chat/attachment-frame.tsx` (the hover/focus download
  button, the zoomed view's toolbar button)
- `src/main/lib/lan/` — access from the LAN (actovia-ios on a device). The app is
  served twice (`server/app.ts`): plaintext on loopback, and over HTTPS on
  `LAN_SERVER_PORT` behind `authGate` — but only while a device is paired, a
  pairing window is open, or a revoked device has yet to be told (see
  `revoked.ts`); otherwise nothing listens on the LAN at all.
  `pairing.ts` (the pairing window: a one-time code, two minutes, single use,
  five wrong guesses close it; pure, clock injected; also the
  `actovia://pair?h=&p=&c=&f=&n=` link and LAN host discovery), `devices.ts`
  (256-bit tokens stored as SHA-256 in `paired_device`; constant-time match
  through a cache every write drops, so a revocation bites on the next
  request), `certificate.ts` (self-signed P-256, ten years, key under
  `safeStorage` in `~/.actovia/tls/`; its fingerprint is what devices pin — never
  rotated except by "Reset all"; a key that does not decrypt on
  this Mac — a new signing identity, a copied data dir — throws
  `CertificateUnreadableError`, logged once per run of failed syncs, and
  `certificateStatus()` reports `unreadable`: `GET /api/v1/devices` carries it
  as `certificate`, `POST /api/v1/devices/pairing` answers `409
  LAN_CERTIFICATE_UNREADABLE`, and Settings → Devices shows a notice whose
  Reset all is the way back — nothing is replaced until then, ISSUE-135), `listener.ts` (`sync()` makes the HTTPS
  listener match "wanted"; resolves once listening), `index.ts` (the process's
  `pairing`, `syncLan()`, `openPairingWindow()`), `revoked.ts` (a device
  revoked here learns it only from a 401 on its next request, and the
  listener used to stop with the last device, so the phone found nothing and
  stayed "paired": each revocation keeps a token-hash record (and the device's
  name: `GET /api/v1/devices` lists them as `revoked`, Settings → Devices and
  `actovia devices` show them as "not told yet") in
  `~/.actovia/lan-revoked.json` that keeps the listener wanted until
  `authGate` answers that token once, or 30 days pass; a reset replaces the
  certificate, so it keeps none and drops the rest). Routes: `POST
  /api/v1/pair` (code → token), `GET /api/v1/pair` (a paired device asking
  whether it still is — `{ deviceId, name }`; a revoked token gets authGate's
  401; the iOS app asks each computer when Settings → Computer opens), `DELETE /api/v1/pair` (a paired device
  unpairing itself — authenticated by its own token, it leaves the Devices
  list too), `/api/v1/devices` (list, open/close a window, revoke, reset —
  loopback only). Spec:
  `docs/superpowers/specs/2026-09-20-lan-pairing-sandbox-isolation-design.md`
- `src/main/lib/artifact-protocol.ts` — the `actovia-artifact://sandbox` scheme
  the artifact sandbox is served from, so model-written code has an origin of
  its own and cannot reach `window.parent` (path-guarded static files when
  packaged; a proxy to the Vite dev server in dev)
- `src/main/lib/single-instance.ts` — the single-instance lock, taken by
  `db/db.ts` before it opens PGlite (see Data directory, ports and isolation)
- `src/main/lib/secrets/` — the secret registry (`registry.ts`, incl.
  `SECRET_DESTINATIONS`), the mask (`mask.ts`), `maskSettings` /
  `restoreSettingsSecrets` / `maskMcpServer` / `restoreMcpSecrets`
  (`index.ts`), the stored-plaintext accessors (`current.ts`), and encryption
  at rest: `crypto.ts` (`enc:v1:` over `safeStorage`; only a well-formed
  envelope counts as encrypted), `at-rest.ts` (decrypt a row on read,
  `prepareSettingsWrite` / `prepareMcpUpdate` on write; MCP `url` and `args`
  are encrypted whole), `migrate.ts` (`secretsAtRestStartup()`, the idempotent
  pass `main.ts` runs after the schema migrations: encrypt, strip job keys,
  then — once, or whenever it changed something — `purge.ts`: `VACUUM FULL`
  and three `pg_switch_wal()` / `CHECKPOINT` rounds so no plaintext survives in
  the heap, the WAL or a `dumpDataDir()` backup, and the raw log files are
  rewritten with secrets masked; each step fails on its own; marker
  `~/.actovia/secrets-purge.json` — once that marker's `purgedAt` is on record
  and encryption reads `'on'`, `removeOldBackupsOnce()` also deletes every
  `~/.actovia/backups` auto-backup older than it (the pre-encryption ones,
  which held every key in the clear — owner's call 2026-09-26), once,
  recording `oldBackupsRemovedAt` in the same marker so it never repeats and
  never touches a backup made since), `status.ts` (what
  `GET /api/v1/settings/secrets-status` reports), `moved.ts` (the secrets a
  destination move cleared, by name, in `~/.actovia/secrets-reentry.json`,
  listed until re-entered), `url.ts` (re-exports the shared
  `normalizeBaseUrl`), `known.ts` + `scrub.ts`
  (every current secret value, and masking them out of copied text). The pure
  detectors — `isSecretName`, `maskSecret`, `maskMcpUrl` / `maskMcpArgs`,
  `argsHoldSecret` (the MCP form's "secrets in arguments are visible to
  `ps`" notice) — are the `@actovia-ai/secret-detect` package
  (`packages/secret-detect/`, ISSUE-270), re-exported as
  `packages/shared/src/utils/secret-detect.ts`, so the renderer judges a
  value by the same rules; `registry.ts`, `mask.ts` and
  `locators.ts` re-export them. A
  startup self-check turns encryption off if `safeStorage` output is not a
  recognizable envelope. An MCP row that did not fully decrypt carries
  `mcpDecryptFailures()` and is never connected (`ai/mcp.ts`); a save keeps
  what did not decrypt, and writes what it leaves unchanged as stored, never
  as the plaintext it opened to (`keepStoredMcpForms`, fail closed while
  encryption is unavailable)
- `src/main/lib/security.ts` — renderer hardening (`hardenRenderers()`:
  navigation guard, window-open handler, permission handler) and
  `openExternalSafely` / `isSafeExternalUrl`
- `src/main/lib/paths.ts` — `~/.actovia` path helpers

Preload:

- `src/preload/preload.ts` — context-isolated bridge (`preload.d.ts` types `window.electron` / `window.api`)

Renderer:

- `src/renderer/components/` — UI components
- `src/renderer/components/ui/` — shadcn primitives (reuse these)
- `src/renderer/components/lock/` — lock screen
- `src/renderer/components/chat/run-approvals.tsx` — the approval card at a run's foot (see Chat Flow)
- `src/renderer/components/chat/assistant-turn-segment.tsx` — `AssistantTurnSegment`: one run's answer (timeline, blocks in run order, action bar, foot); `chat/compare-turns.tsx` + `chat/other-version-dialog.tsx` — a regenerate group's answers (see the render-path notes)
- `src/renderer/components/calling-tools/tool-cards.ts` — which tools draw a card (`hasToolCard()`), shared by the card dispatch and the turn builder
- `src/renderer/components/philharmonic/` — Philharmonic UI
- `src/renderer/components/philharmonic/dashboard/` — Group execution-plan monitor (active and recent plans, step progress, linked Groups)
- `src/renderer/components/philharmonic/schedule/` — standalone Scheduled manager (upcoming one-off + recurring tasks)
- `src/renderer/components/settings/` — settings. Every page is put together
  from `settings-row.tsx` (`SettingsSection` — a titled card of hairline rows —
  and `SettingsRow`) plus `settings-kit.tsx`: `SettingsIntro` at the top (what the
  page is for, as muted prose — explanation gets no box; `SettingsNotice`, an
  `Alert`, is only for a caveat that must be heeded for the thing in front of
  the user to work, e.g. "same network" in the pairing steps), `SettingsItem` (icon tile + name + one line of meta +
  actions) for anything in a list and for a page's primary action,
  `SettingsEmpty` for an empty list, `SwapLabel` for a button whose label
  changes with state (stable width, blurred crossfade), and the motion tokens
  `ENTER` / `ENTER_UP` / `PAGE_ENTER` / `staggerDelay()` (re-exported from
  `src/renderer/lib/motion.ts` — see Motion above). A page reads top to
  bottom: intro, primary action, content
  sections, and anything destructive last in a section of its own, behind an
  `AlertDialog`. `settings-form.tsx` keys the page wrapper by tab so each page
  arrives with `PAGE_ENTER`. The sidebar searches page titles and the translated
  headings and rows indexed in `settings-search.ts`. Search links use `?tab=`
  with an optional `&setting=` translation key. The selected page scrolls to
  the matching row or heading and moves keyboard focus there.
- `src/renderer/components/settings/settings-form/devices.tsx` — Settings →
  Integrations → Devices: pair a device by QR code, revoke, reset (the UI of
  `src/main/lib/lan/`). The pairing card is `devices-pairing.tsx`: an invitation,
  or — while a window is open — numbered steps beside the QR code and a
  countdown drawn from the shared `PAIRING_TTL_MS`
  (`packages/shared/src/constants/systems.ts`, enforced by the main process)
- `src/renderer/components/settings/settings-form/logger.tsx` — Settings →
  Logger: day + scope pickers, Live (polls today's file every 2 s, paused
  while a line is open), a search box (`/` focuses it; the query syntax of
  `log-query.ts`), the level chart (`log-chart.tsx`: stacked bars by level —
  a bar is a time window, the legend is the level filter), the list, and a
  line opened in a side sheet (`log-detail.tsx`: ↑/↓ or k/j walk the list
  across pages — handled on the sheet in the capture phase, since the dialog
  swallows arrow keys before a global hotkey sees them; Lines around, Copy
  for AI (`log-copy.ts`), Same trace). `log-levels.ts` holds the four level
  colours. `log-attributes.tsx` draws the sheet's body: the stack
  (`exception.stacktrace`, or a client report's `stack`) and the
  `componentStack` as blocks of their own — text with real line breaks,
  mono, scrolling both ways — then the other attributes as a key/value
  table (the `…_raw` stacks stay in there; a `*_ms` value notes its seconds)
- `src/renderer/components/settings/settings-form/tools.tsx` — Settings →
  Built-in Tools: one hairline row per `TOOL_REGISTRY` entry (name, what it
  does, its switch). A tool with something to set up carries its panel under
  the row, open by default, with a Configure disclosure that folds it (a
  `Reveal`); `tool-config.tsx` is that map — **keyed by the tool's wire name
  (`TOOL_NAMES.*`), the same key as the registry** — with, per tool, the one
  field it cannot work without and the red hint shown while the tool is on
  and that field is empty. (The snake_case rename once left this map on the
  old camelCase keys and the three panels vanished silently;
  `tool-config.test.ts` pins the keys to the registry now.)
- `src/renderer/components/app/status-strip.tsx` — `StatusStrip` (an icon + text
  row on the frosted surface, with an optional `Reveal`-able `details`
  section): shared by `lcm-status-card.tsx` (compaction) and
  `chat/memory-change-strip.tsx` (`update_memory`)
- `src/renderer/components/settings/secret-fields.tsx` — `SecretInput` (a stored
  key's input: its mask, replaced whole by typing), `DestinationInput` (a field a
  saved secret is sent to, warning that a change clears it — the MCP url and
  command use it) and `AddressInput` (the Settings base-URL fields' wrapper); `settings-form/secrets-notices.tsx` — the
  keychain / re-entry notices on Settings → General; `src/renderer/lib/secrets.ts`
  (the mask shape and the destination rule, mirrored) and `src/renderer/stores/secrets.ts`
  (`clearedSecretsAtom`). See "The desktop Settings form and masks"
- `src/renderer/components/motion/morph.tsx` — `Morph` (two states in one cell, the
  height following the active one under a blurred crossfade) and `Reveal` (a
  section growing from 0fr): the in-place opening a card or a row is allowed
  (see Motion); used by the weather card and the Built-in Tools panels
- `src/renderer/components/app/flag.tsx` — `<Flag code>`: a country flag as a
  separate SVG file by ISO code (never emoji — Windows has none; never inlined —
  the web-search list is 239 of them)
- `src/renderer/components/skills-market/` — Settings → Skills Market (Discover grid, detail page with audit + CLI command, Installed list)
- `src/renderer/containers/` — page-level components
- `src/renderer/stores/` — Jotai atoms, incl. `input.ts`'s `chatInputAtom`
  (the composer's draft text) and `chatInputFocusAtom` (a counter
  `multimodel-input.tsx`'s `InputBox` watches to refocus and re-caret the
  composer — bumped by `used-memories.tsx`'s "Fix in chat")
- `src/renderer/hooks/` — React hooks
- `src/renderer/services/` — API call wrappers
- `src/renderer/lib/` — renderer utilities (ipc, stream-manager, `query-client.ts` — the one
  `QueryClient` (`createAppQueryClient()`) and `installWindowFocusListener()` (see "Server state
  (React Query)" above), `relay-retry.ts` — `RELAY_RETRY` for the remote skills.sh relay, `tone.ts`
  — `data-tone` apply/boot cache, `quick-chat-bridge.ts` — `installQuickChatBridge()`, the main
  window's end of the quick-chat hand-off (see Sub-apps), `mask-url.ts` — `maskUrlSecrets()` for showing a URL without its
  query-string credentials, `heatmap-months.ts` — month labels for the Profile heatmap,
  `report-error.ts` — `reportRendererError()` + `installGlobalErrorReporting()` (see
  Motion/render-path notes above; a report carries the error's `stack` and, from an error
  boundary, React's `componentStack`, as the browser gave them — the main process maps them to
  source positions), `menu-bridge.ts` — `installMenuBridge()`, the renderer half of
  the native menu's New Chat / Settings… items: `menu.ts`'s `goToMainWindow()` raises the main
  window and sends `menu:new-chat` / `menu:open-settings`; `router.navigate()` needs no component to
  answer it)
- `src/renderer/components/app/tone-bridge.tsx` — follows `settings.colorTone` and re-applies it
- `src/renderer/sub-apps/` — searchbar, quick-chat, artifacts entry points

Packages:

- `packages/logger/` — JSONL logging in the OpenTelemetry record shape, for any Node process (`@actovia-ai/logger`: `createLogger({ dir, minSeverity, resource, mask, mapStack })`, `withTrace`, `toAttributes` / `stackFramesOf`, `createSourceMapper({ root })` / `findBuildRoot`, `createResource`, `cleanupOldLogs`); Actovia's configuration is `src/main/lib/logger/`, whose tests run through it unchanged; the package's own tests use another app's (`tests/unit/packages/logger/`, `typecheck:logger`)
- `packages/agent-guard/` — the approval gate's matcher, for any app (`@actovia-ai/agent-guard`: `createGuard({ appName, appDirName, refused, ownPorts, tools, skipDirs })`, `sanitizeSummary`, `capSummary`, `forModel`); Actovia's configuration is `src/main/lib/ai/kernel/approval.ts`, whose test (`tests/unit/main/lib/ai/kernel/approval.test.ts`) runs the rules through it; the package's own tests use another app's configuration (`tests/unit/packages/agent-guard/`, `typecheck:agent-guard`)
- `packages/brave-search/` — the Brave Search API client and result mapping (`@actovia-ai/brave-search`, see Path Aliases)
- `packages/secret-detect/` — the pure secret detectors and the mask (`@actovia-ai/secret-detect`, no dependencies; `@actovia/shared/utils/secret-detect` re-exports it, tests in `tests/unit/packages/secret-detect/`, `typecheck:secret-detect`)
- `packages/streaming-markdown/` — rendering a streaming reply block by block: `createBlockSplitter`, `healStreamingTail`, `remarkHtmlBreaks`, `remarkCjkEmphasis`, and `useMarkdownBlocks` under `/react` (`@actovia-ai/streaming-markdown`; Actovia's plugin config and citation marker stay in `src/renderer/lib/`; tests in `tests/unit/packages/streaming-markdown/`, `typecheck:streaming-markdown`)
- `packages/web-reader/` — a page as Markdown for a model, the SSRF-checked fetches and the local-port guard (`@actovia-ai/web-reader`, see Path Aliases)

Shared:

- `packages/shared/src/types/` — cross-process types
- `packages/shared/src/constants/` — constants (`test-ids.ts`, `systems.ts`, `tool-names.ts`)
- `packages/shared/src/schemas/` — Zod schemas
- `packages/shared/src/utils/` — shared utilities, incl. `attempts.ts`: regenerate groups as pure functions — which runs the model sees (`excludedRuns`, `runsForContext`) and what a client shows before the server has answered (`attemptsAfterRegenerate` / `attemptsAfterChoice` / `attemptsAfterSettling`, the rules of `src/main/lib/chat/attempts.ts`)
- `packages/shared/src/i18n/` — application i18n: `locales.ts` (the 12 locale IDs +
  `resolveLocale`), `namespaces.ts`, `index.ts` (`createI18n` — one i18next
  config for both processes, JSON catalogs lazy-loaded per locale),
  `catalog-audit.ts`, `types.d.ts` (typed `t()` keys), `locales/<id>/<ns>.json`.
  See `docs/superpowers/specs/2026-09-11-i18n-design.md`.

Brand:

- `scripts/render-icons.mjs` — delegates icon generation to `actovia-ai/assets`; `ACTOVIA_ASSETS_DIR` selects that checkout (`bun run icons`)
- Linux deb/rpm explicitly use `build/icon.png` and `build/linux-desktop.ejs`;
  `app.setDesktopName('actovia.desktop')` matches its `StartupWMClass` and
  installed filename. Windows NSIS includes `build/installer.nsh` for native
  DPI-aware text; `build/installer-sidebar.bmp` is rendered at 3× (492×942)
  from the assets master (`bun run icons --installer-only`).
- `build/dmg.json` — generated installer geometry; brand masters, Icon Composer exports, fonts and web/iOS exports live in `actovia-ai/assets`

Tests & config:

- `tests/unit/` — Vitest unit tests, mirroring `src/` (`src/main/lib/paths.ts` → `tests/unit/main/lib/paths.test.ts`)
- `tests/api/` — API integration (Playwright)
- `tests/e2e/` — Electron E2E
- `tests/providers/` — provider compatibility
- `tests/fixtures/` — Playwright fixtures (electron, api-client)
- `tests/helpers/` — test helpers
- `tsconfig.test.json` — editor/type support for `tests/unit/**/*` (not part of the `bun run typecheck` gate)
- `forge.config.ts` — electron-forge config (packager, makers, publisher, Vite plugin, fuses)
- `vite.main.config.mts` / `vite.preload.config.mts` / `vite.renderer.config.mts` — Vite configs per target (the renderer one has the `data-testid` strip and the sub-app HTML entries). All three write **hidden source maps** (`build.sourcemap: 'hidden'`: a `.map` beside every built file, no `sourceMappingURL` comment, so neither Node nor Chromium loads one by itself), positions only (`sourcemapExcludeSources` — the sources' text is two thirds of a map and the repo is public); the renderer drops the maps of Monaco's workers (26 MB for code that reports nothing). `forge.config.ts` packages everything under `.vite/`, so they ship inside `app.asar`: about 18.7 MB there, 3.8 MB compressed. The logger reads them (`src/main/lib/logger/`); the `data-testid` strip leaves the line breaks of what it removes, so a release build's maps still name the right line
- `vitest.config.ts` — unit test config
- `playwright.config.ts` — E2E config

Docs:

- `docs/superpowers/specs/` — design specs
- `docs/superpowers/plans/` — implementation plans
- `docs/manual-qa-checklist.md` — the owner's hand-run acceptance checklist
  (every feature but Philharmonic, P0/P1/P2); add a line when a feature ships
- `docs/chat-api.md` — the chat API's technical specification (see Chat Flow)
- `docs/security-hardening.md` — threat model, protections in place, and the
  open security items with their intended fixes
- `docs/pi-ai-review.md` — review of the pi-ai usage against the upstream
  README: what was fixed, and the migration to `@earendil-works/*` 0.85
  (done with the chat kernel, spec `2026-09-22-chat-kernel-design.md`)
- `docs/lightrag-setup.md` — end-user guide for running the self-hosted
  LightRAG server that backs the optional knowledge base (Actovia is a
  client only, see `src/main/lib/knowledge-base/`)

Library naming: the collection page, query keys, service and API use Library (`/library`, `/api/v1/library`, `LibraryItem`). Artifact generation (`create_artifact`), persisted artifact IDs, storage and sandbox origins remain artifact runtime concepts. Test-id property names use Library while existing literal values stay stable for automation compatibility. The iOS artifact renderer uses the sandbox protocol and can read a single saved source at `/api/v1/artifacts/:chatId/:artifactId` through its paired session.

Human-facing Chat and Philharmonic replies share `ai/response-format-prompt.ts`:
paragraphs, headings, lists, tables, emphasis and code follow one writing policy.
PM/API employees receive it in their system prompt; CLI employees receive it in
their task payload without replacing the CLI's own system instructions. Dedicated
JSON-producing and compaction prompts keep their contracts. The homepage's
Built-in Prompts catalogue is generated from source by
`scripts/export-built-in-prompts.mjs`, using `scripts/built-in-prompts.json`;
run the exporter and its `--check` mode when changing a documented prompt.

Window chrome lives in `components/app/window-drag-region.tsx`. `WindowToolbar` shares the top row's layout and macOS traffic-light spacing. `WindowDragRegion` makes that surface draggable on macOS and leaves nested interactive elements clickable. Add `data-window-control` for a custom hit target. Use `WindowDragStrip` for blank top rows. Windows and Linux use their native title bars.

Chat layout: `/chat/:id` overlays its material toolbar on the transcript. The inherited `--chat-header-inset` provides clearance inside the message scroll area. Home, Library and Scheduled use the transparent strip with the sidebar open. Library and Scheduled respect `--window-drag-inset` so their content starts below the strip. Closing the sidebar brings the navigation controls to the content toolbar.

Philharmonic follows the same header rules. Group chat and Workforce toolbars overlay scrollable content with frosted material. Dashboard and the no-group page use the transparent drag strip on macOS while the sidebar is open. The pinned group plan stays below its 44px toolbar. Configuration scroll padding uses `--philharmonic-header-inset` for the toolbar or the strip.

### Group controls (ISSUE-367)

Philharmonic's composer has a caret-aware `/` command palette (`lib/group-composer.ts`)
with `/compact`, `/brief`, `/status`, `/archive` and `/stop`, and active-staff `@`
autocomplete. Commands are opened by typing `/`; there is no separate slash
button or persistent shortcut hint. Usage is documented in the homepage
repository’s `content/docs/agents/philharmonic.mdx`. Mention selections are ID-backed chips, sent as `mentionedAgentIds`,
validated against active employees, saved as `mention` message parts and supplied
separately to PM turns, steering, historical context and compaction. PM scheduling,
plan review and concurrency limits still apply. IME Enter selects composition text;
Arrow keys, Enter/Tab and Escape operate the palette. Failed sends retain the draft
and selected staff; switching Groups resets the composer's local state.

Each Group owns `groups/<id>/AGENTS.md` under Actovia's metadata root, separate from
any bound project's AGENTS.md/CLAUDE.md. `ai/philharmonic/group-brief.ts` seeds it from
the first request and serializes atomic, revision-checked saves. `/brief` and the
composer's AGENTS.md button open a preview/editor. PMs maintain it with
`update_group_brief`; PM/API employee workspace prompts and CLI employee requests
all receive the current brief. Goal, constraints, decisions and acceptance criteria
are durable instructions, never part of the rolling transcript summary.

`routes/philharmonic-controls.ts` provides `GET/PUT /conversations/:id/brief` and
`POST /conversations/:id/compact` under `/api/v1/philharmonic`. Mutations require
presence on loopback. Brief conflicts return 409; the editor preserves unsaved
text. Manual compaction requires enabled context management and an idle PM, runs
through the Group's exclusive queue, keeps six recent messages and reports token
estimates. It honors Stop and never replaces a summary on failure, cancellation or
when the result would increase context size. The transcript is retained in full.
