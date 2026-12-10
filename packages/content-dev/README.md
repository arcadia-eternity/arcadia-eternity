# Arcadia Content SDK

`@arcadia-eternity/content-sdk` provides `arcadia-content` and `arcadia-content-mcp` for creating and debugging content packs and standalone battle environments.

Use `arcadia-content init pack frost-pack` to start a content project with TypeScript effects, data and behavior tests. To debug an environment made of existing packages, run:

```sh
arcadia-content init environment singles-cup
arcadia-content workspace singles-cup check
arcadia-content workspace singles-cup demo --execute --seed cup-baseline
arcadia-content workspace singles-cup preview --execute
```

The environment's `package.json` records its rules in `arcadiaEnvironment` and its packages in `dependencies`. The static check validates the declaration. Demo and preview prepare the selected content for battle. Stop the interactive preview with Ctrl+C. Coding agents can connect with `arcadia-content-mcp singles-cup --execute`, then read the `authoring` reference. The following scripts are for content packs.

```json
{
  "scripts": {
    "check": "arcadia-content check",
    "build": "arcadia-content build",
    "rename": "arcadia-content rename",
    "demo": "npm run build && arcadia-content demo",
    "preview": "npm run build && arcadia-content preview",
    "pack": "arcadia-content pack"
  }
}
```

Commands use the caller's working directory. `check` checks `tsconfig.json` and recursive JSON/YAML sources in `data/{species,skills,marks,behaviors}`. `build` compiles TypeScript and generates `dist/content.json`. `rename --name ... --project-id ... --namespace ...` changes local structured references while preserving foreign references, content IDs and YAML comments. `pack` checks, builds and stages a publishable package before running `npm pack --ignore-scripts`.

For code packages, `pack` bundles the effect dependency graph into `dist/arcadia-effects.json` and adds `arcadia.effectArtifact` to the staged manifest. Source `package.json` stays unchanged. This author-side compilation parses and bundles code without evaluating module initialization or effect factories. Consumers can prepare the resulting package with `effectPreparation: 'prebuilt-only'`; they do not need to compile author source or install its development dependencies. Plain `npm pack` does not generate this artifact, so use `npm run pack` or `arcadia-content pack` for distribution. Publication of a prebuilt artifact does not grant authority to execute its code.

In a content pack, `demo` loads `arcadia.config.mjs`, whose default export selects two project teams with `teams: ['blue', 'orange']`. The template stores their portable configurations in `debug/teams/*.yaml`. It packs the project, installs the artifact in a temporary npm project and runs a deterministic local battle using each player's first skill. It fails on effect errors or if the battle exceeds 40 turns. The configuration and behavioral assertions belong to the content pack.

`workspace <directory> preview --execute` and MCP `preview_start` capture saved sources, build and install the candidate, and keep a loopback Node host running for the existing full battle client. The first configured player is interactive and the second is AI. The result supplies `preview.endpoint`, `preview.clientPath` and, when `ARCADIA_PREVIEW_CLIENT_URL` is set, `preview.url`. The desktop opens the same candidate in an isolated window. `arcadia-content preview` serves an already built project; stop it with Ctrl+C.

Task receipts live in `.arcadia/author-jobs`, outside exports and source revisions. `workspace <directory> job --execute` and `cancel --execute` accept `{ "jobId": "..." }` on stdin; MCP uses `job_get` and `job_cancel`. These operations work across author sessions. A stopped owner becomes `interrupted` on the next query. New candidates never replace older preview processes, failed preparations keep existing previews, and changed source marks old receipts stale. At most four preview processes are retained per session. Leaving the desktop editor clears its context and draft markers while active previews keep their owner alive. Explicit cancellation, forgetting the project, closing a CLI/MCP owner, or quitting the application terminates the corresponding previews and releases temporary files. This journal restores task status, not live processes or battle saves after a host restart.

Tests can import `prepareBattleEnvironment`, `prepareContentPack`, `attack`, `nextTurn`, `cancelled` and `runBattle` from `@arcadia-eternity/content-sdk/testing`. For a content pack, `prepareContentPack(root = process.cwd(), { offline, cache })` loads that config and returns the installed `environment`, `manifest`, packed `files`, `await createBattle(seed)`, `contentFor(battle)`, `await restoreBattle(snapshot)`, `track(battle)` and async `dispose()`. Environment preparation reads and compiles data without evaluating effect code. Each explicit reference battle owns fresh VMs, released by its cleanup. The harness admits code only in the temporary local-development project. It uses the normal npm cache by default; `cache` selects an explicit cache directory. The default pack environment uses offline artifact installation. Standalone environment projects can resolve registry packages on first use. Pass `offline: true` when testing with prepared local materials only.

## YAML sharing in author workspaces

Source workspaces and content/locale builds resolve anchors, aliases and `<<` merges with the existing `yaml` library. Snapshot records include `sharedFields`: record-relative paths, the sharing reason (`anchor`, `alias`, or `merge`), anchor name, document-relative definition path and one-based source line/column.

Forms display shared values read-only and can open their definition in an external editor. This includes referenced anchor definitions themselves. Explicit local overrides of merged fields remain editable. Collection controls that would replace a subtree containing shared nodes are disabled. `saveRecord` independently checks the current document's sharing metadata, rejects shared changes with `SHARED_FIELD_READ_ONLY`, edits independent YAML nodes, and verifies both resulting values and anchor/alias structure before writing. No-op saves preserve the original text; other saves may normalize formatting and do not promise byte-for-byte preservation.

Source-text editing (external editors and version-checked CLI/MCP writes) remains available for intentionally changing sharing. External changes invalidate stale form saves. Unresolved aliases, cycles and excessive alias expansion produce diagnostics without rewriting the source. This does not add cross-file YAML anchors, automatic shared edits, or detach/override actions to forms. Localized names/descriptions resolve sharing when read, edited and built; shared text fields remain read-only in forms.

## npm installation

After the npm release, install `@arcadia-eternity/content-sdk` as a dev dependency. Import effect types from the package root and scenario helpers from `@arcadia-eternity/content-sdk/testing`. Both author commands are included. See [installation instructions](../../docs/guides/ugc-npm-release.md).

## Local development SDK

For an unpublished host build, build and stage packages from a trusted checkout:

```sh
pnpm --filter @arcadia-eternity/content-sdk... --filter @arcadia-eternity/protocol... run build
node scripts/stage-author-sdk.mjs /new/author-sdk
cd /path/to/content-pack
node /path/to/main-repo/packages/content-dev/src/setup.ts --sdk-dir /new/author-sdk
```

The installer checks the seven required archives and SDK API version, installs the tool and SDK together without changing the pack's package metadata or creating a lockfile, and records the installation under `.arcadia/`.

The optional source-bootstrap `setup:source` entry in the independent template fetches this repository's `src/setup.ts` from the exact revision in `arcadia-sdk.json`. This standalone installer uses only Node built-ins. It builds the pinned source with its lockfile, stages the development tool and SDK, and installs them. There is no copied installer in the template. After installation, `npm exec --offline -- arcadia-content setup --sdk-dir ... --offline` supports cached/offline updates. Normal template installation uses the registry release and a standard npm lockfile; the source bootstrap remains available for local SDK development.

## Object drafts and reviewed saves

The desktop workbench keeps definition and localized name/description drafts while navigating between species, skills, marks and resource usages. References are selected from existing project content. Source paths live in expandable details; code and file organization remain external workflows. The workbench can create records and relationships as drafts, import media files, and edit separate resource definitions and presentation bindings. Imports copy files immediately; structured changes are reviewed before saving. Descriptions use the existing FormatJS renderer with current draft values and mark links. Missing or ambiguous language files must be resolved externally; the form can add a name/description entry for an existing object to an existing language file.

`snapshot.localeSources` exposes language, namespace, file revision, text entries and shared-field provenance. `workspace.saveChanges({ changes })`, session operation `save`, CLI `workspace <directory> save` and MCP `content_apply` share the same structured save path. Each change supplies `kind: record | locale`, `file`, `expectedVersion`, and the complete `record`; definition changes also supply the original `index` (or null), and locale changes supply `id`. The service prepares all changes before writing, combines edits to the same file, and reports `{ complete, results }` with individual saved file revisions. Files commit separately: on failure, already-saved files remain saved and remaining drafts must be retained. This is not a cross-file transaction.

External changes refresh clean views. Dirty sources pause saving and show original/draft/latest values. Every locally changed field requires an explicit choice; untouched fields take the latest source value. Reconciliation updates the draft and its base revision only, and requires a separate save review. Missing, invalid or ambiguous sources keep the draft blocked. A uniquely identified object moved to another source can adopt that location after explicit reconciliation; the old file is never recreated by a form save.

## Live workbench context

The desktop MCP configuration includes an optional `--context-file` path under Electron userData, outside package sources. `workspace_context` returns current view/focus, locale, draft values and conflicts without requiring an object selection. Focus is not an authorization scope. Disk queries and version-checked writes remain unchanged; unsaved values must not be treated as disk state. Context is cleared on workspace close and expires after 90 seconds without a heartbeat. Standalone connections without the option report `not-configured`.

## MCP discovery and page collaboration

`content_query` accepts exact `id`, `contentKind`, `locale`, `namespace`, `packageName` and `scope: project | dependencies | all`. Search includes localized names. The default `detail: summary` returns identity, source and display fields; request `detail: full` before editing to obtain complete records and YAML sharing information. Locale results paginate individual object entries. Results include `nextOffset` and diagnostics. Dependency discovery reads declared installed runtime dependencies without importing effects; dependency rows are read-only, and their package-relative paths are not bound-project source paths.

`job_list` discovers retained tasks across sessions. `job_get` returns status, phase, bounded diagnostics and candidate metadata without logs by default; `waitMs` (at most 10000) waits briefly for changes. `job_output` reads bounded incremental logs using UTF-16 code-unit cursors: reuse `nextCursor`, inspect `hasMore`, and treat `truncated` as a missing prefix. `job_get` can also include one chunk with `includeOutput: true` and `afterCursor`. Existing direct job and CLI operations retain their original full result shapes.

`team_list`, `team_save`, `team_remove`, `environment_list` and `environment_save` use the same project services as the desktop. Writes require an expected file version; null means create. They do not select teams/environments, replace local drafts, install dependencies or change an active battle. The desktop relays project file changes to the matching workbench/preview window: clean values refresh, while dirty drafts are retained and external changes are surfaced for explicit resolution. Focus refresh and pre-launch checks remain fallbacks. Current battles retain their launch snapshot.

Cooperating author processes serialize version checks and writes within each project under `.arcadia/author-locks`, outside source revisions. Busy writes fail after bounded waiting; a live writer is never displaced. This coordinates the desktop, CLI and MCP, not arbitrary external editors, and does not make multi-file saves transactional. Context describes unsaved content but does not lock a project: MCP writes update disk, while the desktop retains dirty drafts and their base versions for explicit reconciliation. File-version conflicts remain authoritative even if context has expired. Partial `content_apply` results set `isError` and retain per-file receipts.

`author_reference` and `arcadia://authoring/<topic>` provide installed SDK schemas/examples for species, skills, marks, teams, environments, descriptions and effects. Parser schema notes distinguish linked runtime data from source references. Pass an exact `symbol` from a topic’s `entries` to get the [creator docs](https://battle-docs.yuuinih.com) page URL and its raw Markdown URL. Start with `{"topic":"tutorials","symbol":"frost-strike"}` or `{"topic":"effects","symbol":"EffectTrigger.OnHit"}`. Read `{"topic":"authoring"}` for the offline guide to both project kinds and routes to `project-sources`, `tool-workflows`, `git`, `release` and `workshop`. `asset_inspect` returns metadata for a declared resource ID; `includeImage` returns local image bytes up to 2 MiB as standard MCP image content. MIME types follow source filenames via `mime-types`; unknown extensions remain metadata-only. Decoding and display belong to the MCP client: no image dimension parsing, container validation or transcoding is performed, and `imageAvailable` indicates transport eligibility rather than decodability. Remote URLs are metadata only, with no fetching or caching; audio and SWF are not executed.

Execution-enabled sessions expose `battle_create`, `battle_read`, `battle_events`, `battle_action`, `battle_reset` and `battle_close`. Supply a running preview `jobId`; creation requires two saved team IDs and a fixed seed. Creation and reset read the latest saved team files and retain their versions in that automation battle. They use the captured candidate rules without rebuilding for team-only changes. These tools never operate on the human preview battle or local team drafts. Mutations require `sessionId` and `expectedRevision`; submit a selection returned by `battle_read`. Events use bounded cursor pagination. A failed engine step returns its revision and diagnosis with `stateCurrent: false`, allowing reset/close while preserving the last valid state. At most four automation battles exist per preview; stopping the preview releases all of them. A stale candidate remains an old-source result.

## Project teams and named environments

See [the workflow contract](../../docs/guides/project-battle-workflow.md). `prepareContentPack(root, { environmentId, sources, lockRoot, offline, cache })` selects a named environment; omit `environmentId` for the declared-dependencies-only package test. `sources` maps npm names to local source directories. `lockRoot` opts into version-checked npm lock writes to the original project; without it preparation does not mutate project files. The returned harness exposes `loadTeams([firstId, secondId])` and `teamVersions` so automatic cases explicitly select their inputs. Manual drafts and last-selected teams never enter automatic tests. For content packs, `config.teams` selects the default teams. Standalone environment projects use their saved `blue` and `orange` teams.

Environment schema v2 adds versioned rule data and runtime requirements. Existing v1 files remain readable and are upgraded only on an explicit save. Reference battles and Worker battles apply the same team-size, species uniqueness and content allow/deny rules. Unsupported tiers or capability requirements fail explicitly. Editing returned environment metadata does not change an already prepared candidate's admission policy.

To keep a dependency's skills and marks available while limiting its species in teams, set `rules.speciesLimits` on a v2 environment rule declaration. For example, `[{ "namespace": "winter", "allow": ["winter:fox"] }]` permits only that species from the `winter` namespace. An empty `allow` bars all species from that package. Use `base` for official species and their bare IDs as exceptions. Each preparation applies the policy to the installed package versions, including newly added species. Exceptions still follow the environment's other team rules.

## Shared management workspace

`@arcadia-eternity/content-sdk/management-workspace` exports the typed `ContentWorkspace` API used by desktop owners and servers. One process owns each workspace; another live writer is rejected, while a confirmed dead process owner can be recovered. `saveDraft` is a low-level file-editing primitive. User-facing saves submit one apply operation; `prepareEnvironment` accepts the proposed document and expected revision (null for creation), committing it with the validated installation. A failed apply preserves the previous manifest and installation. `prepareEnvironment` installs and statically validates the current environment in its persistent npm project. Its package.json and package-lock.json remain authoritative across preparations. There are no selectable historical environment versions. The managed installer uses the host-provided bundled base directly from local disk; mixed environments use its local archive, never a registry fallback. Long preparation accepts an abort signal and a trusted `beforeCommit` authorization check.

Workspace files own persistent environment projects and their current installations. Database adapters supply durable retention roots; runtime leases belong to the current owner. Deletion fails closed when retention information is unavailable, and owner shutdown refuses outstanding runtime leases. Server bindings, accounts, grants and running rooms remain separate from these files.

`exportEnvironment` requires the current manifest to be prepared and creates a portable environment archive with standard npm locks and material bytes, excluding server and workspace identities. Local archives accompany the export. Online dependencies are locked references unless selected for inclusion. Only membership of the official base package is transferred. Import resolves it from the receiving host, including when reading older exports. `exportSnapshot` captures workspace identity and every environment project, including pending manifest edits and uninstalled projects for a server backup. `restoreSnapshot` requires an empty, inactive staging workspace: restore preserves workspace identity, clone creates a new workspace identity while keeping environment names. The server backup coordinator validates the corresponding database snapshot before switching the full server directory. These file APIs do not provide a transaction spanning the database and filesystem.

## Repository development

`pnpm --filter @arcadia-eternity/content-sdk watch` builds once, then rebuilds when `src`, `template`, or either bundled skill directory under `docs/guides` changes. Rebuilds are serialized, include deletions, and recover after a failed build. The root `pnpm watch` includes this watcher. `pnpm --filter @arcadia-eternity/content-sdk clear` removes `dist`; root `pnpm clear` includes it as well. The package `typecheck` validates the TypeScript implementation and generated declarations; Node tests exercise the source modules directly.

At startup, clients check the official environment packages independently of the bundled base package. Compatible releases update the environment workspace manifest and lock, then prepare a new immutable environment revision. If the registry is unavailable or the latest environment release does not support the installed base, the shipped or previously installed revision remains available. User environments and explicit startup npm projects keep their locks. User environments declare the base package like any other npm dependency. Preparing an edit keeps the locked releases and reuses a base release already on the host when it satisfies the declaration. Updating dependencies resolves every declaration again within its range; exact pins stay unchanged, and other environments are not affected.
