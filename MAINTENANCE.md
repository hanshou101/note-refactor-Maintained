# Maintenance model

This repository is an independent, long-lived maintained edition of Note Refactor.

## Repository roles

- `origin`: `https://github.com/hanshou101/note-refactor-Maintained.git` — the authoritative development and release repository.
- `upstream`: `https://github.com/lynchjames/note-refactor-obsidian.git` — a read-only reference for reviewing changes from the original project.
- Upstream pull requests never gate this repository's releases or merges.

## Upstream base

| | |
|---|---|
| Upstream repository | `https://github.com/lynchjames/note-refactor-obsidian` |
| Base release | 1.8.2 (upstream tag `1.8.2`, commit `f4039969483ba2c8bb4c68e1b7148fc9e5c6d524`) |
| Base commit (`main` HEAD) | `1f9cea1224be93981528e8413f46a1bdc93cc48b` ("Merge branch 'main' of github.com:lynchjames/note-refactor-obsidian", 2024-01-22) |

`main` contains upstream's history up to the base commit, which is the merge base of `main` and `upstream/main`. This edition's own commits are `git log --oneline 1f9cea1224be93981528e8413f46a1bdc93cc48b..main`, and everything it changed is `git diff 1f9cea1224be93981528e8413f46a1bdc93cc48b main`.

To inspect upstream updates after the base commit:

```bash
git fetch upstream --tags
git log --oneline 1f9cea1224be93981528e8413f46a1bdc93cc48b..upstream/main
git diff --stat 1f9cea1224be93981528e8413f46a1bdc93cc48b upstream/main
git diff 1f9cea1224be93981528e8413f46a1bdc93cc48b upstream/main -- <path>
```

Whenever upstream changes are merged, update the table above to the new upstream commit in the same pull request.

## Plugin id

| | |
|---|---|
| Plugin id | `note-refactor-maintained` (`manifest.json`), name `Note Refactor (Maintained)` |
| Upstream id | `note-refactor-obsidian` |
| Versions | `<upstream base>-maintained.<n>`, for example `1.8.2-maintained.1` |

Obsidian checks installed plugin ids against `community-plugins.json` to offer updates. Using an independent id prevents Obsidian from offering the unmaintained ES5 upstream release as an update, while keeping command ids consistent under `note-refactor-maintained:*`.

- `src/upstream-plugin.ts`: when upstream `note-refactor-obsidian` is installed and enabled in the same vault, `onload()` displays a persistent `Notice` and returns before registering commands or the settings tab. On first startup without its own `data.json`, it imports `note-refactor-obsidian/data.json` and saves it to its own plugin folder.

## Build & maintained fixes

- **Vite 8 (Rolldown) + ES2022 + `output.strict: true`**: emits native ES6 `class ... extends` classes so Obsidian 1.15.0+ loads the plugin cleanly (upstream #141 / PR #143), starts `main.js` with `"use strict";`, and uses Obsidian's bundled `moment` instead of bundling a separate copy.
- **API modernization**: replaces deprecated `workspace.activeLeaf`, browser `Notification`, and raw `vault.adapter` reads/writes with `getActiveViewOfType(MarkdownView)`, Obsidian `Notice`, and `Vault` API (`getAbstractFileByPath`, `process`, `create`).
- **PR #139**: `splitOnHeading` awaits each heading extraction sequentially and searches using the full heading section when replacing in `replace-headings` mode.
- **PR #142**: passes actual `filePath` into `templatedContent` across all creation/replacement paths and populates `{{new_note_path_encoded}}` with `encodeURI(newNotePath)`.
- **Line endings**: replaces `'\r\r'` appends with `'\n\n'` and treats empty `appendFile(..., '')` pre-checks as no-ops.

## HugeRepo integration

This repository is consumed as `submodules/note-refactor` by [`hanshou101/Awesome_ObsidianPlugin_HugeRepo`](https://github.com/hanshou101/Awesome_ObsidianPlugin_HugeRepo). Before any work affecting builds, releases, the submodule pointer, or installable artifacts, read the HugeRepo [Submodule integration contract](https://github.com/hanshou101/Awesome_ObsidianPlugin_HugeRepo/blob/main/SUBMODULE_INTEGRATION.md).

- This repository owns source, tests, releases, and its tracked production bundle `main.js`.
- After a PR merges here, a follow-up HugeRepo PR advances `submodules/note-refactor` to the merged commit and updates `dist/note-refactor/` via `scripts/update-note-refactor-package.mjs`.

## Local validation

```bash
npm ci
npm run typecheck
npm test
npm run build
node --check main.js
git diff --exit-code -- main.js
git diff --check
```

The tracked `main.js` must be rebuilt and committed whenever source changes affect the bundle.
