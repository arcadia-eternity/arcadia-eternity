# Author tool workflows

## Start from a directory

To create a content pack, run `arcadia-content init pack frost-pack`. To build a ruleset from existing packages, initialize an independent environment and exercise it directly:

```sh
arcadia-content init environment singles-cup
arcadia-content workspace singles-cup describe
arcadia-content workspace singles-cup check
arcadia-content workspace singles-cup demo --execute --seed cup-baseline
arcadia-content workspace singles-cup preview --execute
```

The static check validates the environment declaration, requirements and rules. The demo prepares the dependencies and runs the saved `blue` and `orange` teams. A matching local official base can be reused. Other registry packages may need a network connection on the first run. The preview stays open for the interactive client until Ctrl+C.

Both `init` forms accept `--offline` to scaffold without resolving `package-lock.json`. Run the installed CLI (or use the command copied from desktop) on Node.js 24. The directory name supplies the ID unless you pass `--id`. Use lowercase letters, digits and hyphens, with an initial letter or digit. `default` is reserved for environments. Keep the exact `@arcadia-eternity/content-sdk` pin and compatible `engines.arcadia`. The `arcadia.sdkApi` field declares the effect API level. The running SDK, npm registry release, and checked-out host can be at different revisions. On another machine, connect that desktop's compatible SDK or install the pinned dependencies. An offline scaffold still needs local packages, cached npm material or captured archives to prepare content. Before releasing, generate and commit a lock with `npm install --package-lock-only --ignore-scripts`, or use the desktop lockfile action. Use `npm ci --ignore-scripts` to reproduce that install.

## Select and install dependencies

Use `package.json` `dependencies` in both kinds of project. Keep SDK and tooling in `devDependencies`. In a standalone environment, each `environment_list` entry exposes versioned package selections as `items[].packages` alongside `sources`, rules and requirements. To save, remove `version` from the selected entry and pass it separately as `expectedVersion`. Given the actual list result and selected ID, build the `environment_save` arguments as follows.

```js
const { version: expectedVersion, ...document } = result.items.find(item => item.id === environmentId)
document.rules = { ...document.rules, team: { ...document.rules.team, maxSize: 3 } }
const args = { document, expectedVersion }
```

This example uses a standalone schema v2 environment. Its `document` goes through a strict schema and excludes the revision key. The save maps `document.packages` into standalone npm `dependencies` and keeps rules and requirements in `arcadiaEnvironment`. A pack's named debug environments are separate from its distribution manifest.

Use the intended npm range or exact version, a Workshop Git release spec or full commit, or an HTTPS `.tgz`. `file:candidates/*.tgz` is for local captured candidates. From MCP, call `source_read` on `package.json`, apply any required version-checked change, then call `dependency_install` with the current `expectedVersion` and `offline: true` when working offline. Missing material must be acquired separately. Inspect the persistent installation with `content_query` and `scope: dependencies`. For Workshop versions and install boundaries, read [Workshop workflow](workshop.md) (`workshop` topic).

## Refresh an existing project

1. Inspect Git status and identify the project kind and pinned SDK. For updated guidance alone, open `author_reference` on the updated host. To refresh local copies, compare the SDK's `dist/template/skills/` with the project's relevant `skills/` directories. You can also use `arcadia-content init <pack|environment> <scratch-directory> --offline` with the intended SDK as a clean comparison. Merge the changed Markdown and add missing files, preserving project customizations.
2. When adopting newer tooling, select a compatible SDK build or published version, then update the exact pin and compatibility declaration as needed. Refresh the npm lockfile and review its diff. Compare the existing workflow against the scratch project of the same kind. For older pack workflows that re-pack in CI, merge the new `.github/scripts/release-payload.mjs` so the original cover and generated thumbnail survive. The environment template uses SDK `pack --release` directly. Check any custom workflow's inputs and retained files before following the current release skill.
3. Review the diff and run the local checks. Keep existing data, rules, teams, identity, remotes and custom tests. Use `init` only for the separate empty scratch directory.

## Exercise the environment

For MCP, launch `arcadia-content-mcp singles-cup --execute` and use `workspace_describe` to inspect the session. `demo_start` accepts a seed. After `preview_start` succeeds, call `team_validate` with `{jobId, teamId}` to check one saved team against the frozen preview without opening a battle. The result identifies `teamId`, `teamVersion`, `environmentId` and `environmentRevision`. A rule rejection is a normal result with `valid: false` and a diagnostic code and message. For example, validate two otherwise legal teams on opposite sides of a size limit, then use `battle_create` with two admitted teams and a seed.

The CLI accepts the same JSON on stdin while the preview from that project is running:

```sh
printf '%s' '{"jobId":"<preview-job-id>","teamId":"blue"}' | arcadia-content workspace singles-cup team-validate
```

## Edit a content pack

Start with `arcadia-content workspace <directory> describe` or MCP `workspace_describe`. Use the returned SDK API, capabilities and source revision. Opening or inspecting a project does not import its effect code.

The CLI emits JSON. `query`, `read`, `write` and `save` take JSON on stdin:

```sh
printf '%s' '{"file":"data/skills/strike.yaml"}' | arcadia-content workspace . read
arcadia-content workspace . check
arcadia-content workspace . test --execute
arcadia-content workspace . demo --execute
arcadia-content workspace . pack --execute
```

For file writes, pass `file`, `expectedVersion` and `text`; null version expects a new file. Prefer the coding assistant's normal file editing tools for TypeScript. The workspace watches the same directory, so changes become visible in the game. A failed version check means re-read the source and reconsider the change; do not retry a stale overwrite. Unsaved game forms remain in memory across object navigation. External changes require explicit field reconciliation followed by a separate save; the author can also discard drafts.

For structured edits, query content rows or `kind: locales` with `detail: full` first, then use MCP `content_apply` or CLI `save` with `{ changes: [...] }`. Each change includes `kind: record | locale | create-record`, `file`, `expectedVersion` and the complete `record` value. `create-record` uses a new file under the corresponding data directory, a new ID and `expectedVersion: null`; it never overwrites an existing file. New locale files also use null, and may refer to an object created in the same batch. Definition changes retain their `index` (null for a single-object file); locale changes use the content `id`. Preserve unknown fields. `sharedFields` describes read-only YAML anchors, aliases and inherited values; do not detach them to bypass the guard. Edit shared definitions through an intentional external source change. Inspect `complete` and each file in `results`: same-file edits are grouped, but multiple files do not commit as one transaction. On partial success, retain uncommitted work and re-read before retrying.

MCP configuration launches the installed `arcadia-content-mcp` executable with the explicit project directory. A writable session permits source edits, dependency installation and `check_start`. Pack projects also expose `content_apply`. `--execute` adds tests, demo, preview, packaging, release checks and automation battles for a trusted local project. `--read-only` hides source and project writes and job starts, even with `--execute`. Job inspection remains available, and `job_cancel` controls running tasks. The official base package is always read-only in author sessions and its legacy `pack.json` source layout is indexed directly. `--published` also forces read-only access, omits Git tools, and follows the built content/presentation artifacts, including embedded locales. Use `workspace_describe` and the advertised tools to confirm access. Stdio works locally without an external server or model account.

Use discovered tool names. Core tools include `workspace_describe`, `workspace_context`, `content_query`, `source_read`, `source_apply`, `content_apply`, `check_start`, `job_get` and `job_cancel`. Execution-enabled sessions also expose `test_start`, `preview_start` and `package_build`. Start returns a job ID. Discover retained jobs with `job_list`; `job_get` returns compact state, diagnostics and candidate metadata, with optional `waitMs` up to 10000. Logs are omitted by default: read `job_output` chunks, reuse `nextCursor`, inspect `hasMore` and `truncated`. Query until a terminal state. `stale: true` is an old-source result, not proof the current files pass. Cancel stops the task, not source edits.

Standalone MCP and desktop both operate on the same disk files. The desktop connection configuration supplies `--context-file` for live `workspace_context` reads; this optional file is outside the project under Electron userData. It refreshes on navigation/form changes and every 30 seconds, is removed when the workspace closes, and expires after 90 seconds without a refresh. The reader verifies the bound project root. Without this option, `workspace_context` reports `not-configured`. Source reads still return disk files. Live context identifies unsaved drafts but does not lock the project: MCP writes update disk, and the desktop preserves dirty drafts and their original base versions for explicit reconciliation. File versions remain authoritative. Cooperating desktop, CLI and MCP saves serialize version checks and writes within each project; arbitrary external editors do not participate. Multi-file saves are not transactional. Partial `content_apply` results carry `isError` and per-file results, so retain uncommitted changes.

Desktop projects default to the Electron userData `ugc/projects` directory; existing directories are opened in place. Use the returned root rather than guessing a platform path. Moving a project to another machine requires its SDK/dependencies there; source export does not bundle node_modules. Source project export and an npm content tgz have different purposes.

Build/check/test use the fixed author commands. The pack template has scenario tests, and the standalone environment template ships teams for a seeded demo and preview. A headless demo exercises the engine. Verify playback and interaction in the preview client. npm publication and production deployment are separate tasks.

## Discovery, teams and isolated battle checks

`content_query` searches localized names and accepts exact `id`, `contentKind`, `locale`, `namespace`, `packageName` and `scope: project | dependencies | all`. Default summaries omit the full record. Request `detail: full` before editing; use `nextOffset` to continue. Locale pages contain individual objects, not whole files. Declared installed dependencies are read without executing effects and return read-only provenance. Their file paths are relative to those packages, not valid bound-project edit targets. Missing or ambiguous dependencies are diagnostics, not permission to guess a target.

Use `team_list`/`team_save`/`team_remove` for saved project teams. New teams and named debug environments inside a content pack use `expectedVersion: null`. For an existing environment, read `environment_list` and save the document with its returned version as `expectedVersion`. The standalone environment document represents the root npm manifest. A saved change takes effect in a fresh preview. Desktop file-change notifications refresh clean views promptly without focus changes; dirty drafts retain their base and show external-change conflicts.

`author_reference` and `arcadia://authoring/<topic>` expose installed SDK schemas, examples and author guides listed in [the authoring skill](../SKILL.md). Fetch `project-sources` for media workflows including `asset_inspect`, and `workshop` for release covers. Read schema stage notes before using linked-runtime fields in a source document.

For behavioral verification, `battle_create` takes a live preview `jobId`, two saved `teamIds`, and a fixed `seed`. It creates an independent automation battle; the user's manual match remains untouched. `battle_read` returns its `sessionId`, `revision`, state and legal `selections`. Submit a returned selection with `battle_action` and `expectedRevision`; never retry a timed-out action without re-reading. `battle_events` reads bounded event pages. `battle_reset` and `battle_close` also require the observed revision. At most four automation battles exist per preview. An engine failure returns `failure` and `stateCurrent: false` with a usable revision for reset/close; cached state is not current proof. Create/reset snapshots the latest saved team files and records their versions while retaining the captured candidate rules; team-only edits do not require rebuilding. Existing battles retain their own team snapshots. These tools never read unsaved UI values.
