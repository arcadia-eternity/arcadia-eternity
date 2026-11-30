# Workshop cover and listing

## Choose and place a cover

In an editable pack or standalone environment, open **项目设置 → 工坊封面 → 选择封面** in the desktop workbench. Use **替换封面** or **移除封面** for later changes. From the filesystem, place the author-selected image at the project root beside `package.json` using the exact lowercase filename `workshop-cover.png`. Use a regular static PNG file up to 1 MiB, with each dimension between 1 and 4096 px. Confirm the project root with `workspace_describe`. An MCP-only session can report where the author should place the image or use the desktop selector. `source_apply` accepts text, and MCP provides no binary upload or cover editor. `asset_inspect` is for declared game media. See [project sources](project-sources.md) (`project-sources` topic) for art, audio and SWF bound to game objects.

A cover-capable SDK validates and includes the original in the archive root independently of `package.json` `files`. It generates `workshop-cover-thumb.png` on pack, preserving aspect ratio with no upscaling, at most 480 px per side and 64 KiB. Save and commit only the original. Verify both paths in the archive produced by the SDK used for this project and in the verified release artifact. Older installed SDKs and CI scripts may predate cover or thumbnail support even when the website documents it. Confirm the pinned SDK and actual archive before promising a cover, and [refresh existing projects](tool-workflows.md#refresh-an-existing-project) when needed. That guide is available as `tool-workflows` in MCP.

Workshop uses the selected public release version on supported npm/GitHub sources. Browsing can use its thumbnail or the original from an older release, with a fallback when unavailable. The list preview can lag version discovery because it uses a cached release pointer. Changing or removing the cover takes effect when a new version is published. No manifest resource, listing metadata or separate attachment is needed for a cover update.

## Request the first official listing

First verify and publicly release the pack or environment from its declared source. Use `skills/arcadia-content-release/SKILL.md` or `author_reference` topic `release` for Git, optional GitHub attachments and npm. For a Git listing, set `repository.url` to the public release repository. For npm, publish to the public registry.

- CLI. Run `arcadia-content workshop submit <directory> --id <owner.project> --no-open`, adding `--npm` for npm. Inspect `check.diagnostics` if the preflight fails. With `--no-open`, open the returned `url` yourself. Omit the flag to allow opening a browser in an interactive terminal. `workshop declare` generates the declaration and check result when only those are needed.
- Desktop. In **发布新版本 → 申请官方收录**, enter the stable Workshop ID and select Git or npm, then choose **检查并打开申请表**. Use **复制声明 JSON** if needed.

When the form was too long to prefill (`requiresPaste` in CLI JSON), paste only the `declaration` object in the Declaration field. The author reviews the editable title, optional public notes and declaration, then submits the GitHub Issue. Use `summary` for the displayed description. Maintainers review and merge the registry declaration. Preparing an issue URL from CLI or desktop leaves submission to the author. An MCP-only agent can explain the procedure using this guide.

The `file` returned by `workshop declare` and `workshop submit` suggests where to add the JSON for a manual PR to the official registry: `projects/packages/<id>.json` for `kind: package` and `projects/environments/<id>.json` for `kind: environment`. Older SDKs report `projects/<id>.json`. Follow the current registry layout for a manual PR. The Issue form still takes the same declaration object and handles placement through registry intake.

## Maintain and consume a listing

`workshop_list` with the exact npm `name` returns available versions and their dependency declarations. Subsequent releases are discovered from the declared Git tags or npm versions. For listing metadata or source changes, request review of the existing declaration in its kind directory in the [Workshop registry](https://github.com/arcadia-eternity/arcadia-workshop). Maintainers record revocations in `revocations.json` by package name and exact version or `*`. Already prepared environments and running battles retain the content they loaded. Cached stale index results are for browsing.

For listed packs, use the selected dependency declaration from `workshop_list` and then `dependency_install`. This generic installer and `environment_save` operate on project data without consulting Workshop source or revocation policy. For a listed environment, `workshop_install_environment` refreshes the index and checks the exact root release, including its revocation status, on every call. A fresh import also checks dependency sources and revocations for the resolved graph. A matching editable import is reused with local changes intact and its dependency graph is not rechecked. Desktop and server managed installations enforce their own Workshop policy when applying content.

An editable import contains the environment declaration and portable project inputs. To release a derivative, add any desired cover and review the release workflow for your own repository. Source acquisition and installation avoid npm lifecycle scripts. Installation, code execution approval, and applying content to a player/server environment are separate decisions. An official listing is a discovery record. The host's execution policy governs third-party effects.
