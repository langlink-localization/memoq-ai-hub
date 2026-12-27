# memoQ AI Hub User Guide

[English](user-guide.md) | [简体中文](user-guide.zh-CN.md)

This guide is for translators and project users who want to start using memoQ AI Hub from scratch.

## System Overview

memoQ AI Hub has two cooperating parts:

- **Desktop app (memoQ AI Hub)**: configures AI providers, manages terminology assets, builds translation profiles, and exposes the local HTTP gateway at `http://127.0.0.1:5271` by default.
- **memoQ plugin DLL**: lives in memoQ's `Addins` directory and forwards translation requests from memoQ to the local gateway.

Request flow:

`memoQ -> plugin DLL -> local gateway (5271) -> AI provider -> translation -> memoQ`

## Step 1: Install the Plugin DLL

### 1.1 Install from the Desktop App

1. Open the memoQ AI Hub desktop app.
2. Go to **Dashboard**.
3. Click **Install / Reinstall**.
4. Choose one of these install modes:
   - **Use default memoQ path**: pick memoQ `10 / 11 / 12` and let the app resolve the install directory.
   - **Choose custom directory**: browse to a non-standard memoQ installation folder.
5. Confirm the destination and click **Install plugin**.
6. If an older DLL or `ClientDevConfig.xml` already exists, confirm the overwrite prompt.
7. After completion, the dashboard should show a successful integration message.

The installer writes the plugin into memoQ's `Addins` directory and generates the unsigned-plugin configuration under `%ProgramData%\MemoQ`:

- `MemoQ.AI.Hub.Plugin.dll`
- `%ProgramData%\MemoQ\ClientDevConfig.xml`, which enables unsigned plugins through `<LoadUnsignedPlugins>true</LoadUnsignedPlugins>`

### 1.2 Manual Install

1. Download the latest release package from GitHub Releases.
   - If Windows file properties show that the file came from another computer and might be blocked, click **Unblock** on the zip file before extracting it.
2. Extract it and locate:
   - `MemoQ.AI.Hub.Plugin.dll`
   - `ClientDevConfig.xml`
3. Copy `MemoQ.AI.Hub.Plugin.dll` into memoQ's `Addins` directory, for example:

```text
C:\Program Files\memoQ\memoQ-11\Addins\
```

4. Copy `ClientDevConfig.xml` to `%ProgramData%\MemoQ\ClientDevConfig.xml`, overwriting the existing file only after reviewing it.
5. If memoQ reports `0x80131515` or `loadFromRemoteSources` on startup, run this from an elevated PowerShell prompt:

```powershell
Unblock-File -LiteralPath "C:\Program Files\memoQ\memoQ-11\Addins\MemoQ.AI.Hub.Plugin.dll"
```

Then restart memoQ.

## Step 2: Configure an AI Provider

1. Open **Provider Center** in the left navigation.
2. Click **+ New** and choose a provider type:
   - **OpenAI Official**
   - **OpenAI Compatible**
3. Fill in:
   - **Name**
   - **API Key**
   - **Base URL**, for example `https://api.openai.com/v1`
   - **Request Path**, only when the compatible endpoint does not use the default path
4. Click **Test** and wait until the connection status turns green.
5. Click **Save**.

### 2.1 Add Models

1. Click **Add model** in the model area.
2. Click **Discover models** to fetch supported models from the provider.
3. Click **Add** for the models you want to use.
4. Set one model as the **default model**.
5. Save the provider again after confirming the model is enabled.

## Step 3: Upload Assets

If you do not need terminology or custom TM support yet, you can skip this step.

1. Open **Assets**.
2. Click **Import terminology** or **Import translation memory**. The file picker shows supported formats for that type.
3. The preview opens automatically after import. CSV, TSV, TXT, and XLSX terminology tables show each column with sample values. Use **First row is a header** to choose header or headerless mode. Unchecking it keeps the first row as terminology and immediately includes it in the column samples.
4. Under **Confirm terminology language columns**, search for language names and select the language of each term column. Leave notes and other columns unset. Select at least two distinct languages and click **Save column settings**. Reopen **Preview** to edit the mapping at any time, without configuring an AI provider.
5. Bind the asset to a translation profile. Upload a multilingual table once and reuse it across its language pairs in either direction. Matching follows the memoQ task languages; empty cells are skipped without pairing terms across rows.

For example, a table with `English`, `简体中文`, and `日本語` supports English–Chinese, English–Japanese, and Chinese–Japanese translation in both directions. Select the correct script or region for regional terminology. XLSX worksheets must share headers and column order; export differing sheets separately. Multilingual tables can expand to at most 50,000 language-pair entries. Larger tables produce an explicit split-file error instead of silently losing later language pairs.

For uploaded custom TM assets, memoQ AI Hub calculates an `AI Hub TM score` locally and sends the best matches to the provider separately from memoQ's own best fuzzy TM hint. TMX files exported from memoQ can also use neighbor context to produce `101%` matches when the source text and surrounding segment evidence match.

### Find, rename, and manage bindings

- Search assets by filename, language, or translation profile name; filter by attached or unattached status.
- Open **Bindings / Rename** to change the display name without changing the original filename, content, or saved language columns.
- Select profiles to attach the asset, or deselect to detach. Existing assets of the same type are listed as replacements before saving. Name and binding changes are saved together.
- If the terminology or Custom TM feature is disabled, explicitly check the enable option. Attaching alone preserves the feature switch.
- Save or discard unsaved translation-profile edits before changing bindings. If another action changes a binding, reopen asset settings and review the latest state before saving.
- Detach an asset before deleting it. Deletion removes the imported copy inside the app; the original source file is retained.

## Step 4: Build a Translation Profile in Builder

1. Open **Builder**.
2. Click **+ New** to create a profile.
3. Fill in the profile name and optional description.
4. Complete the four configuration steps.

### 4.1 Providers and Models

Choose providers and models for these routes:

- **Interactive route**: used for live translation inside memoQ
- **Batch route**: used for pre-translation and other bulk operations
- **Fallback route**: used when the primary route fails

### 4.2 Style and Prompt Strategy

- Choose a preset style such as natural, formal, technical, marketing, or UI copy
- Or enter a custom instruction, for example:

```text
Use concise UI copy, natural target-language phrasing, and keep product terminology consistent.
```

The remaining role instructions, formatting protection, and JSON structure are assembled by the system automatically.

### 4.3 Bind a Terminology Asset

- Select the uploaded TB asset from the **TB** dropdown
- Select the uploaded custom TM asset from the **Custom TM** dropdown if you want local TMX/table memory matches
- Leave it empty if terminology is not needed

### 4.4 Advanced Options

Optional capabilities include:

- Use memoQ best fuzzy TM match
- Use memoQ metadata
- Enable adaptive cache
- Use preview context

5. Click **Save Profile**.
6. Click **Set as default** if this should be the default profile.

## Step 5 (Optional): Route Projects to Profiles

Open **Project Rules** after saving at least one Profile. A rule can match client, domain, subject, project, source language, target language, document name by regular expression, and segment status. Non-empty conditions in one rule are combined with **AND**.

1. Click **New rule**, name the rule, choose its Profile, and add only the conditions you need.
2. Set the priority. Lower numbers run first; rules with the same priority keep their existing saved order.
3. Avoid an empty catch-all rule unless it is intentional. The app asks for confirmation because it can prevent lower-priority rules from running.
4. Use **Test match** with representative memoQ metadata before enabling the rule. The result distinguishes a matched rule, the desktop default Profile, and a missing Profile.
5. Review hit counts in the list, and copy an existing rule when you need a close variant.

Only saved Profiles can be selected. Deleting a referenced Profile is blocked until its rules are changed or removed. If the memoQ plugin's **Default Profile ID** is non-empty, that explicit value overrides Project Rules for that plugin configuration.

## Step 6: Keep the Desktop App Running

Make sure the memoQ AI Hub desktop app stays open while memoQ is using it, because the local gateway must keep listening on port `5271`.

## Step 7: Configure the Plugin in memoQ

### 7.1 Create an MT Resource

1. In memoQ, open **Resource Console**.
2. Find **MT Settings** and click **Create new**.
3. Choose **My Computer** and create the resource.
4. In the MT engine list, enable **memoQ AI Hub** and open its settings.

### 7.2 Plugin Settings

The default values are normally correct:

- **Gateway Base URL**: `http://127.0.0.1:5271`
- **Enable Gateway**: enabled
- **Formatting Mode**: `BothFormattingAndTags`

Optional changes:

- Change **Gateway Base URL** if the desktop gateway uses a different port
- Set **Default Profile ID** if a memoQ project should use a specific profile instead of the desktop default

### 7.3 Enable Related Features

In memoQ MT settings, point these features to **memoQ AI Hub**:

- **Pre-translation**
- **Match and Patch**
- **Send best fuzzy TM match**
- **Self-learning MT**

### 7.4 Enable the MT Resource in a Project

1. Open the project and go to **Project -> Settings -> MT settings**
2. Enable the **memoQ AI Hub** resource you created
3. Save the project settings

## Step 8: Translate or Run Pre-translation

### Interactive Translation

1. Open a document in the memoQ editor and select a source segment.
2. Choose **memoQ AI Hub** in the MT results panel.
3. memoQ sends the request to the desktop app and shows the returned translation.
4. After you confirm the translation, the desktop app can store it through `StoreTranslation` for future cache hits.

### Pre-translation

1. Right-click a document in the project manager and choose **Pre-translate**
2. Select **memoQ AI Hub** as the MT engine
3. Run the job and let the batch route translate the segments

### History and Runtime Status

- Open **History** in the desktop app to inspect source text, target text, latency, and success data
- Use **Dashboard** to monitor gateway status, memoQ connectivity, and recent notifications

### Quality Checks

After a current Preview check, choose **Share a finding**, select one issue, and add a note. Review the clipboard preview before copying. Evidence can contain client text. Send it only through an approved channel to an authorized reviewer. The app does not send or archive cards.

To review a card, check the same segment in Preview and paste the complete card into **Share a finding**. The content fingerprint, Preview revision, zero-based segment index, finding and evidence must match. If they differ, recheck and request a fresh card. Verify the note independently. To reply, enter your own note and copy the new card. This does not approve a finding or edit translations.

**Review a QA MCP reference**

1. Select a unique segment in connected Preview and complete a local check. Open **Share a finding → QA MCP reference**. Enter the project and original unit IDs and optional mid from a trusted export mapping. Select the matching original file locally (up to 12 MiB). A screen row number cannot substitute for a unit ID.
2. Verify the document ID and choose **Copy mapping**. Share the IDs and digests only with an authorized PM. File bytes stay local. The PM independently checks the project and document, then uses a `qa_review_segments` build supporting `memoqHandoff` to verify the pinned review, one segment and an actual deterministic finding.
3. Obtain a fresh `reviewId` independently. Paste the returned `memoqReference` and choose **Verify against Preview**. Only the local segment is shown on a match. Recheck after file or glossary changes. Resolve missing mappings, duplicates and disconnected Preview manually. A reference cannot establish the sender's identity or approve or apply a change.

- Open **Quality Checks** to inspect the current Preview segment. Deterministic checks are local and available by default; real-time AI is off by default.
- AI sends the current segment, minimal adjacent context, relevant terminology, and top TM matches. Document summary and full text are separate opt-ins in the selected profile.
- Findings use severity counts and evidence; there is no overall quality score. Filter findings by severity, category, origin, or review state, inspect the evidence, copy a suggestion, and save feedback locally. Version one never writes changes back to memoQ.
- The execution summary separates deterministic completion from AI execution, cache hits, provider failures, and confidence-threshold filtering. A zero-finding result therefore states whether AI actually ran.
- **Open assistant window** opens the always-on-top Preview Assistant. **Translate** and **Polish** are separate actions that reuse the selected profile, provider route, Preview context, terminology, and TM; **QA Check** supports a request-only additional instruction, request-only terminology override, and the same persisted finding-review actions as the main quality page and history details.
- QA prompt templates are stored per profile. Custom templates may change review guidance, but cannot replace the fixed output schema, evidence policy, thresholds, or no-score rule.
- If Preview is unavailable or its mapping is ambiguous, real-time AI stops. Use **Select bilingual file** to inspect MQXLIFF/XLF/XLIFF read-only and export matching HTML, CSV, and JSON reports.
- QA results and feedback are retained locally for 30 days. Exported reports can contain customer text and must follow the project data policy.
- Choosing **Disable this rule** requires confirmation, disables the linked rule in the latest saved translation profile, and then records the feedback. Findings without a current profile rule cannot use this action.

### Navigation, Drafts, and Detail Views

- The app restores the last valid page, navigation preference, and per-page scroll position.
- At 769–1199px the navigation becomes compact; at 768px and below, use the menu button to open the navigation drawer.
- When an AI service or translation profile has unsaved changes, changing pages or selecting another item asks you to save, discard, or stay.
- In **Translation Records**, common filters remain visible. Open **More filters** for project, subject, status, issue, and date filters.
- Record summaries remain visible; attempts, metadata, prompts, context, and segments are grouped under **Technical details, prompts, and segments**.

## Updating memoQ AI Hub

The dashboard checks for updates automatically at startup, and you can run **Check for updates** at any time. From v1.0.46 both packaging modes finish the update inside the app — no web download and no manual unzip-and-overwrite.

### Installed builds (setup.exe)

1. When an update is available, click **Download installer update**.
2. After the download finishes, click **Restart and install update** and confirm. The app closes and the verified installer runs.
3. Windows may show a SmartScreen prompt because the installer is unsigned. Choose **More info → Run anyway** after confirming the source.
4. Reopen memoQ AI Hub when the installer finishes.

### Portable builds (ZIP)

1. When an update is available, click **Download update**. The app downloads the ZIP, verifies its SHA-256 digest against the release manifest, and prepares it automatically.
2. Click **Restart and install update** and confirm. The app closes, replaces its own folder with the verified update, and restarts on the new version. Wait for translations in progress to finish first — the app blocks the restart while AI requests are active.
3. Your data (profiles, providers, history, secrets) is stored outside the app folder and is never touched by the update.

If the app folder is in a read-only location (for example Program Files without write permission, or a network share), in-app updating is unavailable and the dashboard offers the download page instead; extract the new version manually in that case. Files downloaded inside the app do not carry the Windows "blocked" mark, so no **Unblock** step is needed.

After any app update, open the dashboard and check the integration notice — if the memoQ plugin changed, run **Install / Reinstall** once and restart memoQ.

## FAQ

**The dashboard says disconnected. What should I check?**

1. Confirm the desktop app is running
2. Confirm **Enable Gateway** is still checked in plugin settings
3. Confirm `Gateway Base URL` is still `http://127.0.0.1:5271`
4. Click **Test connection** on the dashboard

**Why is the Save button disabled in Provider Center?**

- You must run **Test** first and wait for a successful green connection state

**Why was my terminology file not recognized correctly?**

- Open **Preview** in Assets
- If the confidence is low, manually assign source column, target column, and language pair, then save the mapping

**How do I use different profiles for different projects?**

- Fill in **Default Profile ID** in the memoQ plugin settings
- Leave it blank to use the desktop app default profile

**How do I upgrade the DLL later?**

- Run **Install / Reinstall** again from the dashboard
- Or manually replace the DLL in the `Addins` directory and restart memoQ
