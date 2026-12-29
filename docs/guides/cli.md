# Native CLI (#207)

Open **终端命令** on the desktop client's content creation page to copy a command for your terminal or agent. Each command includes the full launcher path and uses the runtime shipped with your copy of the app. Replace `--help` with the desired arguments. In the examples below, `arcadia` stands for the game launcher and `arcadia-content` for the authoring launcher. Built-in offline battles and standalone servers also run with the desktop window closed.

To build and run the native CLI from a source checkout, use Node 24:

```sh
pnpm --filter '@arcadia-eternity/cli^...' run build
pnpm build:cli
node dist/cli.js content validate --strict --json
node dist/cli.js battle simulate --pack-ref builtin:random-battle --seed 208 --json
node dist/cli.js battle simulate --player1 testteam.yaml --player2 testteam2.yaml --seed example --runs 10 --json
node dist/cli.js battle simulate --player1 testteam.yaml --player2 testteam2.yaml --seed example --team-selection --replay-out example.replay.json --out example.result.json --json
node dist/cli.js battle replay example.replay.json --verify --json
node dist/cli.js battle local --player1 testteam.yaml --player2 testteam2.yaml --ai player2 --seed example
```

`local` and `validate` delegate to the corresponding new commands. Validation checks schemas, static references and effect bundling without starting a VM. Each battle Worker checks the module exports and factories when it initializes. Strict validation is always enabled. The old `--load-scripts` switch is rejected.

`--pack-ref` selects a local manifest, `builtin:base`, `builtin:workspace` (default), `builtin:random-battle`, or an installed `npm:` reference. `builtin:base` loads only the base package. The default and random environments also include the same three pinned community packages. Replay verification uses the installed copies and checks their versions, content revision and data against the recording.

The bundled random format generates both six-member teams and their leads. Omit `--player1` and `--player2`. A fixed seed reproduces the builds and order. Each run in a batch draws a new pair of teams.

Relative command paths use the caller's working directory. Relative manifest paths use the manifest directory. Built-in discovery starts at the installed loader/CLI location. `ARCADIA_PACKS_DIR` can select an explicit pack directory. Each workspace entry and dependency retains its original lock validation. Duplicate pack identities or duplicate definitions fail explicitly.

For offline relocation, copy `dist/` and the selected `packs/` metadata (manifest, lock, data, locales and asset manifests) together. The command tests run that layout in a temporary directory without `node_modules`, source files or network access. The bundled offline commands contain no service runtime dependencies. The `online`, `server` and P2P commands load their service dependencies on demand.

## Installed environments and desktop servers

With the player open, list its environments and use an installed environment ID for a batch, an interactive battle, or a replay. The team arguments accept native player files and the author's generated `debug/teams/*.yaml` files. A battle reads the applied content and rules without changing the player's current selection. Replay verification checks the recorded environment identity and revision. When multiple players are open, add `--instance ID` to each command using an ID from `arcadia desktop instances`.

```sh
arcadia-content desktop environments list
arcadia battle simulate -1 blue.yaml -2 orange.yaml --environment ENV_ID --seed balance --runs 100 --json
arcadia battle local -1 blue.yaml -2 orange.yaml --environment ENV_ID --ai player2
arcadia battle simulate -1 blue.yaml -2 orange.yaml --environment ENV_ID --seed final --replay-out final.json --json
arcadia battle replay final.json --environment ENV_ID --verify --json
```

The running player also exposes its Workshop indexes. `list` reads the index the player already holds; add `--refresh` to fetch it again and `--registry ID` for a third-party index the player added. `versions` reads the released versions of one project from its Git repository or npm. `install` takes an exact version, requires a fresh index, installs from the project's declared source and adds the package or environment to the player's library. Git sources need Git on the player's machine. Add `--id` to choose the new environment's ID. Adding or removing indexes stays in the player window.

```sh
arcadia-content desktop workshop registries
arcadia-content desktop workshop list --refresh
arcadia-content desktop workshop versions @arcadia-eternity/environment-training-120
arcadia-content desktop workshop install @arcadia-eternity/environment-training-120@5.1.0 --id training
```

Use `arcadia desktop server` to manage the running player's server. A plain `start` reuses its saved settings. On first launch, supply the scope or another launch setting. The example requests a loopback server on an available port. Status and lifecycle commands return JSON. To run a separate foreground server from the terminal, choose its own port and data directory.

```sh
arcadia desktop server start --name League --scope local --port 0
arcadia desktop server status
arcadia desktop server restart
arcadia desktop server stop
arcadia server --host 127.0.0.1 --port 8102 --data-dir ./league-server
```

## Results and limits

`--format json` / `--json` writes one machine-readable document to stdout; diagnostics go to stderr. `--out` writes the same JSON to a new file. Output files must not exist and are published without overwriting inputs or symlinks. JSON formats carry version 1, content/build identity, the root seed, effective per-run seeds, statuses and counts. Runtime IDs and timing are excluded from comparable results; seats and roster slots are zero-based.

`--runs` must be a positive safe integer. Runs execute sequentially, preparing content once and allocating independent players, configuration, host, RNGs, controllers and subscriptions each time. A single run uses the supplied seed; a batch derives `${root}/run/${index}`. `legal-skills-v1` selects among legal skills, otherwise legal non-surrender inputs. Each seat has its own `${runSeed}/ai/${seat}` RNG, separate from the battle RNG. `--team-selection` enables deterministic preselection with no wall-clock timer.

`--max-turns` (default 300) counts completed turns and `--max-actions` (default 10000) counts accepted inputs. Hitting either limit produces `truncated` with a null winner. Native execution-budget faults produce `failed`. Cancellation produces `cancelled`; an interrupted batch writes its collected results, including the cancelled run, before returning. Cleanup is awaited for all outcomes. There is no promise-timeout claim of preempting an infinite trusted JavaScript loop.

| Exit | Meaning                                                                                    |
| ---- | ------------------------------------------------------------------------------------------ |
| 0    | Completed batch, valid content or verified replay; losing a battle is successful execution |
| 1    | Runtime failure or a batch containing truncation/failure                                   |
| 2    | Invalid arguments, content, team references or output conflicts                            |
| 3    | Invalid replay, mismatched environment, input, checkpoint or result                        |
| 130  | SIGINT/SIGTERM cancellation                                                                |

## Minimal replay

`--replay-out` is available for a single simulation. It saves the resolved teams, effective settings and seed, frozen pure content metadata and ordered package identities, trusted build identity, current native v3 initial checkpoint, accepted inputs and normalized expected result. Team selection, ordinary skills and forced/reward switches all cross the same host boundary.

Inputs identify the seat, roster slot and skill slot. Team selection preserves the original slot numbers. Each fusion gets the next unused slot on its side, and separation restores the members' original slots. The result uses the same slot numbers. Verification also accepts early v1 results that used `-1` for a new form when all inputs refer to the original roster.

Replay checks its protocol/build/content identity, compares the checkpoint with the effective initial setup including element multipliers and enhancement mode, and submits recorded inputs without rerunning AI. Illegal, missing, extra or wrong-boundary inputs fail. Result mismatches identify the first differing field. Original team or content files are not reread. Changing the installed trusted code fails identity validation. Only completed and deterministically truncated runs can be verified. Failed or cancelled runs retain diagnostic records.

This format uses initial checkpoints produced by this CLI. It adds no old snapshot compatibility, arbitrary phase breakpoints, execution trace, phase lifecycle feed or user-script execution.

## Maintenance and checks

`bin/cli.ts` is the compatibility launcher. `packages/cli/src/commands` owns parsing and presentation, `application` owns preparation/run/replay orchestration, `io` owns files, and `reporting` owns errors. Application functions do not import Commander, print or exit the process. Console UI owns terminal adaptation, closes pending input on cleanup and reports input errors to its caller.

```sh
pnpm typecheck:cli
pnpm test:cli
pnpm test:cli-native
pnpm --filter @arcadia-eternity/pack-loader test:run
```

The `offline-cli` CI job builds the dependency graph and actual CLI before running command and lifecycle checks. Broader ContentStore/overrides/sharing features remain #214/#217.
