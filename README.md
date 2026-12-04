# memoQ AI Hub

[English](README.md) | [简体中文](README.zh-CN.md)

## Overview

`memoQ AI Hub` is a local desktop gateway for memoQ AI translation workflows.

The project uses a thin memoQ plugin DLL plus a local Electron app:

- The memoQ plugin DLL stays focused on memoQ SDK integration and local request forwarding.
- The desktop app handles provider setup, profile building, terminology assets, history, cache, install diagnostics, and packaging.

This keeps fast-changing AI logic out of the memoQ plugin itself and makes local debugging and release packaging much easier.

## What Is Actually Enabled Today

The current desktop app exposes these operator-facing modules:

- `Dashboard`: install or reinstall the memoQ integration, check runtime status, and review update state.
- `AI Services`: configure OpenAI or OpenAI-compatible providers, test connectivity, and manage enabled models.
- `Setup`: create translation profiles, choose provider routes, bind terminology and Custom TM assets, select TM score buckets, configure terminology policy and optional context, and test saved profile assets locally without calling a model.
- `Project Rules`: route memoQ projects to saved Profiles by client, domain, subject, project, language pair, document regex, or segment status, then test the result before translation.
- `Assets`: import and preview glossary, TB, TMX, and table-based Custom TM assets. Confirm terminology column languages, preview concepts across languages, and automatically match ordinary terms to each translation direction. Scope directional rules explicitly; existing assets retain their behavior until opted in. Search, rename, and profile assignment remain available.
- `Translation Records`: search source text, target text, or request IDs; inspect source/target pairs, matched terms, asset fingerprints, model/cache details and terminology checks; translate a segment again with a saved profile and compare results. Prompt diagnostics, export and deletion remain available.
- `Quality Checks`: inspect the active Preview segment with observable deterministic/AI execution details, review and export local QA history, manage scoped QA/Translate/Polish prompt presets, open the two-mode Translate/Polish and QA Assistant, import MQXLIFF/XLIFF files read-only, and export HTML/CSV/JSON reports.
- `Logs`: review local diagnostic logs, open log files, clean old logs, and copy a short support summary.

The repository contains runtime code for more advanced capabilities, but not every internal/runtime concept is exposed as a dedicated top-level UI page in the current build. The README and user flow below describe the shipped surface, not every internal module.

## Current Release Highlights

**v1.0.60** completes Wave 3 design-system governance by eliminating ESLint suppressions, adding the CSS design-system lint gate, upgrading the vendored `@langlink-tech/antd-kit` package to `2.4.0`, and patching desktop dependencies. See [release notes](docs/release-notes/v1.0.60.md).

**v1.0.57** applies deterministic memoQ term rules to source matching and target checks: case sensitivity, permissive capitalization, exact matching, bounded HalfPrefix and language-specific NonTerm. Asset previews and result evidence show imported rules and unsupported cases; **Test assets** accepts an optional target for local validation without AI. See [release notes](docs/release-notes/v1.0.57.md) and [rule compatibility](docs/reference/glossary-languages.md#memoq-term-rules).

**v1.0.55** separates glossary languages from translation direction. New imports automatically match ordinary terms in either direction, while rule-bearing rows use an explicit direction. Concept previews and translation evidence show how the asset is used; existing assets retain their previous behavior. See [release notes](docs/release-notes/v1.0.55.md) and [glossary language guide](docs/reference/glossary-languages.md).

**v1.0.54** makes update checks and downloads follow the system proxy, including PAC rules. Downloads show progress and speed, support cancellation and retry, and keep a browser download option available in every state. See [release notes](docs/release-notes/v1.0.54.md) and [update networking and recovery](docs/reference/update-network.md).

**v1.0.53** improves CJK terminology matching, adds optional strict terminology checks, and shows per-segment asset evidence with local asset tests and fresh translation comparisons. The plugin Options window can open the exact Hub record using the ID from translation result information. See [release notes](docs/release-notes/v1.0.53.md) and [usage guide](docs/reference/translation-evidence.md).

**v1.0.52** resolves six dependency security alerts and updates the Windows build to Electron Forge 8. No settings migration is required. See [release notes](docs/release-notes/v1.0.52.md).

**v1.0.51** adds reusable multilingual terminology tables, language-name column selection, headerless imports, and direct asset binding and renaming. See [release notes](docs/release-notes/v1.0.51.md).

**v1.0.50** moves the desktop UI to Ant Design 6 and React 19 on the shared LangLink antd kit, with a WCAG contrast floor for secondary text and support for high-contrast, reduced-transparency, and forced-colors settings. The plugin contract and database schema are unchanged. See [release notes](docs/release-notes/v1.0.50.md).

**v1.0.49** types the update manifest, downloadable asset, persisted update state, and the sql.js database handle. Update and storage behavior stay the same aside from a fail-closed portable prepare when the manifest asset is missing. See [release notes](docs/release-notes/v1.0.49.md).

**v1.0.48** types the preview-helper part and segment boundary and the memoQ integration install options with the shared runtime domain types. Matching behavior, the plugin contract, and the database schema are unchanged. See [release notes](docs/release-notes/v1.0.48.md).

**v1.0.47** keeps the desktop runtime boundary explicit: product behavior that used to live in the composition root now has its own owner, and strict type checking covers the runtime, database, integration, preview helper, and update service. Behavior, the memoQ plugin contract, and the database schema are unchanged. See [release notes](docs/release-notes/v1.0.47.md).

**v1.0.46** delivers one-click in-app updates for both packaging modes: installed builds download the manifest-verified Squirrel installer, and portable builds download, verify, stage, and swap their own folder during a restart orchestrated by a detached apply helper. See [release notes](docs/release-notes/v1.0.46.md).

**v1.0.45** hardens concurrent configuration updates and credential recovery, keeps dashboard progress accurate during polling, and improves editor save protection, preview recovery, keyboard access, and reduced motion. See [release notes](docs/release-notes/v1.0.45.md).

`v1.0.40` includes the product, performance, security, architecture, and reliability improvements delivered from `v1.0.20` through `v1.0.40`:

- Project Rules now exposes the existing metadata-routing engine as a complete operator workflow: create, edit, copy, enable, disable, delete, inspect hit counts, and test rules against memoQ project metadata.
- Profiles can bind uploaded TMX or table-based Custom TM assets and choose which `AI Hub TM score` buckets are sent to AI. Context-aware TMX matches can reach `101%`, while memoQ's own fuzzy hint remains a separate reference.
- The five-step setup journey, responsive navigation, protected unsaved edits, accessible controls, and focused Translation Records views make day-to-day configuration and diagnostics easier.
- Lazy loading and packaging cleanup reduce startup memory and package size; both the standard ZIP and smaller 7z portable packages remain available.
- The local gateway is restricted to loopback, update navigation is HTTPS-only, and managed downloads are verified against SHA-256 metadata before launch.
- Desktop worker requests are bounded, Provider secrets fail closed when Windows secure storage is unavailable, and static analysis is enforced in CI.
- Local database commits now use validated atomic replacement with a last-known-good recovery backup; malformed and oversized gateway requests also return stable JSON errors.
- Standalone and worker-local runtimes can no longer create reversible credential files, and the runtime benchmark now measures the production worker composition explicitly.
- Renderer refresh, polling, history-detail, and shell lifecycle behavior now lives behind focused hooks, and CI rejects every ESLint warning instead of carrying React Hooks debt.
- Electron and desktop dependencies have been moved to security-maintained versions, with Node.js 22.13 or newer required only for source builds.
- The repository and release packages no longer include memoQ SDK binaries, AddinSigner, or official SDK samples. Source builds resolve the two required compile-time assemblies into an ignored local cache.
- The memoQ plugin and desktop gateway now verify the shared contract version against each other before the first request, gateway POST payloads are shape-validated up front, and the local database gained versioned schema migrations.
- The renderer app shell was decomposed into focused page-domain hooks and components, the renderer IPC surface is generated from a single table shared by preload and main, and the runtime gained explicit history-presentation and state-view services.
- Strict type checking (JSDoc annotations checked by `tsc --noEmit`) now gates the shared contract layer, the QA and bilingual modules, the entire asset parser layer, the provider config/governance/response/transport/prompt-builder/registry modules, and the renderer IPC surface through `pnpm run typecheck` and a CI step.

## Repository Structure

- `native/plugin/`: memoQ MT plugin implementation and packaging assets.
- `apps/desktop/`: Electron desktop app, local worker, renderer UI, and local gateway.
- `native/preview-helper/`: preview helper used for richer document context.
- `packages/contracts/`: shared desktop/plugin contract metadata.
- `tooling/scripts/` and `tooling/build/`: release, lint, and packaging automation.
- `tests/repo/`: repository-level topology and contract tests.
- `docs/`: user guides, external reference links, and release notes.

## Request Flow

1. memoQ calls the local plugin DLL.
2. The DLL normalizes the request and forwards it to the local desktop gateway at `http://127.0.0.1:5271`.
3. The desktop runtime resolves the active profile and provider route.
4. The runtime assembles context from profile settings, metadata, TB assets, preview context, TM hints, and cache policy.
5. The runtime checks eligible cached results against current terminology or calls the selected OpenAI or OpenAI-compatible API.
6. The runtime checks terminology and records per-segment asset evidence. Advisory mode returns translations with warnings; strict mode withholds noncompliant segments and can optionally attempt one repair. Noncompliant results are not cached.
7. The plugin receives the result and its history locator; policy-rejected segments do not trigger formatting retries in the updated plugin.

Confirmed translations can also flow back through `StoreTranslation` so the desktop runtime can reuse them as adaptive cache entries later.

## Actual Setup Order

The current dashboard and user flow are aligned around this order:

1. Install or repair the memoQ integration.
2. Connect and test an AI service.
3. Upload optional terminology or translation-memory assets. For multilingual tables, select each column's language by name and confirm the preview.
4. Create and save a translation profile in Setup. Use **Test assets** with a sample source and language pair to check matching before calling a model.
5. Optionally add and test Project Rules to select a Profile from memoQ project metadata.
6. Run a translation in memoQ and review the translation record.

If you are setting up the app for the first time, this is the path that matches the shipped UI.

## Checking Terminology and Translation Results

Start in **Setup → Test assets** to check whether a saved profile finds the expected terms for a language pair. This is a local matching test and makes no model call. One multilingual glossary can serve multiple language pairs, including reverse translation, when the corresponding columns are configured.

After translation, open **Translation Records** to see which terms matched, whether assets were sent to the model, and whether the returned translation passed the terminology check. Disabled assets, unavailable language pairs, no matches, asset errors and missing historical evidence are shown separately. A terminology pass does not establish overall translation quality; cached results do not recover the original model-call evidence.

Terminology handling defaults to returning translations with warnings. Strict rejection and an additional repair attempt are opt-in. **Translate again with current profile** uses current saved settings, bypasses caches, may incur model charges, and saves a linked record for comparison. It preserves the original record and does not replace text in memoQ.

To locate a record from memoQ, copy the **Hub record** ID from translation result information, paste it into the plugin **Options** window, and choose **View translation record in Hub**. This uses the supported plugin Options entry; it is not a custom memoQ editor toolbar button.

See the [usage guide](docs/reference/translation-evidence.md) for details. Windows builds, packaged-bundle checks and local renderer acceptance passed for v1.0.53; licensed memoQ execution and installed/portable Windows record navigation still need live-environment acceptance.

## Upgrade Notes

- Keep the memoQ AI Hub desktop app running while memoQ uses the local gateway.
- Start the updated Hub once on Windows to register record navigation. If you move a portable installation, start it from the new location before using the plugin shortcut.
- v1.0.53 preserves existing settings and history without a database migration. Older records without asset evidence remain explicitly marked as unavailable.
- If you already installed an older memoQ AI Hub plugin DLL, open the desktop Dashboard after upgrading and click **Install / Reinstall** so memoQ receives the latest `MemoQ.AI.Hub.Plugin.dll`.
- Restart memoQ after reinstalling the integration. memoQ loads plugin DLLs at startup, so a running memoQ instance can keep using the old DLL until it restarts.
- If you install manually, replace `MemoQ.AI.Hub.Plugin.dll` in memoQ's `Addins` directory and then restart memoQ.

## Local Development

The repository does not contain memoQ SDK binaries. Plugin builds download the pinned memoQ MT SDK 2.4.4 archive from memoQ's official documentation site, verify its SHA-256 digest, and extract only the two required compile-time assemblies into the ignored `.memoq-sdk/` cache. To use an SDK or installed memoQ directory you already manage, set `MEMOQ_SDK_DIR` to a directory containing `MemoQ.Addins.Common.dll` and `MemoQ.MTInterfaces.dll`.

Review the [memoQ EULA](https://www.memoq.com/legal/end-user-license-agreement/) before using the SDK. Downloading SDK files does not place them under this repository's MIT license.

`pnpm run test:plugin` is a runtime regression test and requires a locally licensed memoQ installation. It auto-detects standard memoQ installations; set `MEMOQ_RUNTIME_DIR` to override the installation directory.

Install dependencies and build from the repo root:

```powershell
pnpm install
pnpm run install:desktop
pnpm run build:plugin
pnpm run test:plugin
pnpm run prepare:release
```

Run desktop tests:

```powershell
pnpm run lint
pnpm run test:desktop
pnpm run test:repo
```

Start the Electron app:

```powershell
cd apps/desktop
pnpm start
```

Default local gateway:

```text
http://127.0.0.1:5271
```

## Packaging

Common packaging commands:

```powershell
pnpm run package:desktop
pnpm run zip:desktop
pnpm run package:windows
```

Typical outputs include:

- `native/plugin/MemoQ.AI.Desktop.Plugin/bin/Release/net48/MemoQ.AI.Hub.Plugin.dll`
- `apps/desktop/out/memoq-ai-hub-win32-x64.7z` (smallest portable archive)
- `apps/desktop/out/memoq-ai-hub-win32-x64.zip` (compatibility archive)
- `apps/desktop/out/make/**/*.exe`

## Documentation

Repository documentation lives under `docs/`; keep desktop code under `apps/desktop/` and shared scripts under `tooling/scripts/`.

- Terminology and translation evidence: [docs/reference/translation-evidence.md](docs/reference/translation-evidence.md)
- Glossary languages and memoQ term rules: [docs/reference/glossary-languages.md](docs/reference/glossary-languages.md)
- Update networking and recovery: [docs/reference/update-network.md](docs/reference/update-network.md)
- User guide: [docs/user-guide.md](docs/user-guide.md)
- Chinese user guide: [docs/user-guide.zh-CN.md](docs/user-guide.zh-CN.md)

## License

LangLink-owned portions are available under the MIT License. See [LICENSE](LICENSE), [LICENSE_SCOPE.md](LICENSE_SCOPE.md), and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). memoQ SDK materials and trademarks are not covered by the MIT license, and this is not an official memoQ product.
