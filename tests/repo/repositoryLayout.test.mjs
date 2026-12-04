import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(import.meta.dirname, '..', '..');

function trackedFiles() {
  return execFileSync('git', ['ls-files', '-z'], { cwd: repoRoot, encoding: 'utf8' })
    .split('\0')
    .filter(Boolean)
    .map((entry) => entry.replaceAll('\\', '/'))
    .filter((entry) => fs.existsSync(path.join(repoRoot, entry)));
}

function normalizeLineEndings(content) {
  return content.replace(/\r\n?/g, '\n');
}

function readFile(relativePath) {
  return normalizeLineEndings(fs.readFileSync(path.join(repoRoot, relativePath), 'utf8'));
}

test('repository text fixtures normalize platform line endings', () => {
  assert.equal(normalizeLineEndings('one\r\ntwo\rthree\n'), 'one\ntwo\nthree\n');
});

test('repository layout exposes the governed top-level directories', () => {
  const requiredDirs = [
    'assets',
    'docs',
    'apps',
    'apps/desktop',
    'native',
    'native/plugin',
    'native/preview-helper',
    'packages',
    'packages/contracts',
    'tooling',
    'tooling/build',
    'tooling/scripts',
    'tests',
    'tests/repo',
  ];

  for (const relativePath of requiredDirs) {
    assert.equal(
      fs.existsSync(path.join(repoRoot, relativePath)),
      true,
      `expected ${relativePath} to exist`
    );
  }
});

test('legacy root directories stay removed', () => {
  const forbiddenDirs = [
    'build',
    'desktop',
    'plugin',
    'preview-helper',
    'scripts',
    'shared-contracts',
    'test',
  ];

  for (const relativePath of forbiddenDirs) {
    assert.equal(fs.existsSync(path.join(repoRoot, relativePath)), false, `did not expect ${relativePath} to exist`);
  }
});

test('desktop src modules stay single-sourced without js/mjs twins', () => {
  const srcDir = path.join(repoRoot, 'apps', 'desktop', 'src');
  const twins = [];

  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const entryPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(entryPath);
        continue;
      }
      if (entry.name.endsWith('.mjs')) {
        const jsSibling = entryPath.replace(/\.mjs$/, '.js');
        if (fs.existsSync(jsSibling)) {
          twins.push(path.relative(srcDir, jsSibling));
        }
      }
    }
  };

  walk(srcDir);

  assert.deepEqual(
    twins,
    [],
    `each logic module must keep a single source file; found .js/.mjs twins at: ${twins.join(', ')}`
  );
});

test('documentation is canonicalized under docs/reference', () => {
  assert.equal(fs.existsSync(path.join(repoRoot, 'docs', 'reference')), true);
  assert.equal(fs.existsSync(path.join(repoRoot, 'doc')), false);
});

test('gitignore protects generated outputs and local scratch paths', () => {
  const gitignore = readFile('.gitignore');
  const requiredEntries = [
    'apps/desktop/.vite/',
    'apps/desktop/out/',
    'apps/desktop/make/',
    'apps/desktop/test-output/',
    'apps/desktop/build-resources/memoq-integration/',
    'apps/desktop/build-resources/ClientDevConfig.xml',
    'apps/desktop/helper/',
    '.tmp/',
    '.worktrees/',
    'artifacts/',
    '.memoq-sdk/',
    'native/plugin/**/bin/',
    'native/plugin/**/obj/',
    'native/preview-helper/**/bin/',
    'native/preview-helper/**/obj/',
    'native/preview-helper/**/obj-*/',
  ];

  for (const entry of requiredEntries) {
    assert.match(gitignore, new RegExp(`^${entry.replaceAll('/', '\\/').replaceAll('*', '\\*')}$`, 'm'));
  }

  assert.doesNotMatch(gitignore, /^pnpm-lock\.yaml$/m);
});

test('dependency and CI governance is reproducible', () => {
  const rootPackage = JSON.parse(readFile('package.json'));
  const desktopPackage = JSON.parse(readFile('apps/desktop/package.json'));
  const workspaceSettings = readFile('pnpm-workspace.yaml');
  const lockfile = readFile('pnpm-lock.yaml');
  const ciWorkflow = readFile('.github/workflows/ci.yml');
  const releaseWorkflow = readFile('.github/workflows/release.yml');
  const packageWindowsScript = readFile('tooling/scripts/package-windows.ps1');
  const eslintConfig = readFile('eslint.config.mjs');

  // pnpm >= 10 reads build-approval and override settings from
  // pnpm-workspace.yaml; the `pnpm` field in package.json is ignored.
  assert.match(workspaceSettings, /^onlyBuiltDependencies:\n  - electron\n  - electron-winstaller\n  - esbuild$/m);
  for (const overriddenPackage of [
    'shell-quote',
    'proxy-addr',
    'source-map-js',
    'tar',
    '@xmldom/xmldom',
    'brace-expansion@^1',
    'brace-expansion@^2',
    'fast-uri',
    'fast-xml-builder',
    'ip-address',
    'undici',
    'lodash',
    'nanoid',
    'path-to-regexp',
    'picomatch@^2',
    'picomatch@^4',
    'postcss',
    'tmp',
    'vite',
    'qs',
    'body-parser',
    '@tootallnate/once',
    'esbuild',
    '@electron/packager',
    'extract-zip',
    'browserslist',
    'js-yaml@^4',
  ]) {
    const escaped = overriddenPackage.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.match(
      workspaceSettings,
      new RegExp(`^  (?:'${escaped}'|${escaped}): `, 'm'),
      `Security override must stay in pnpm-workspace.yaml: ${overriddenPackage}`
    );
  }
  assert.equal(rootPackage.engines?.node, '>=22.13.0');
  assert.match(rootPackage.scripts?.lint, /^eslint /);
  assert.equal(rootPackage.devDependencies?.eslint, '9.39.5');
  assert.equal(rootPackage.devDependencies?.['@eslint/js'], '9.39.5');
  assert.equal(rootPackage.devDependencies?.['eslint-plugin-react-hooks'], '7.1.1');
  assert.equal(rootPackage.devDependencies?.globals, '17.9.0');
  assert.equal(rootPackage.devDependencies?.typescript, '7.0.2');
  assert.match(rootPackage.scripts?.typecheck, /^tsc --noEmit/);
  assert.equal(fs.existsSync(path.join(repoRoot, 'apps', 'desktop', 'tsconfig.json')), true);
  assert.match(eslintConfig, /eslint\.configs\.recommended/);
  assert.match(eslintConfig, /react-hooks\/rules-of-hooks/);
  assert.equal(desktopPackage.engines?.node, '>=22.13.0');
  assert.match(packageWindowsScript, /Ensure-NodeVersion \$nodeExecutable \(\[version\]"22\.13\.0"\)/);
  assert.equal(desktopPackage.dependencies?.['body-parser'], '1.20.9');
  assert.equal(
    desktopPackage.dependencies?.xlsx,
    'https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz'
  );
  assert.deepEqual(
    {
      electron: desktopPackage.devDependencies?.electron,
      forgeCli: desktopPackage.devDependencies?.['@electron-forge/cli'],
      forgeSquirrel: desktopPackage.devDependencies?.['@electron-forge/maker-squirrel'],
      forgeVite: desktopPackage.devDependencies?.['@electron-forge/plugin-vite'],
      forgeZip: desktopPackage.devDependencies?.['@electron-forge/maker-zip'],
      pluginReact: desktopPackage.devDependencies?.['@vitejs/plugin-react'],
      vite: desktopPackage.devDependencies?.vite,
    },
    {
      electron: '44.9.1',
      forgeCli: '8.0.1',
      forgeSquirrel: '8.0.1',
      forgeVite: '8.0.1',
      forgeZip: '8.0.1',
      pluginReact: '6.0.5',
      vite: '8.2.4',
    }
  );
  assert.match(workspaceSettings, /^  body-parser: 1\.20\.9$/m);
  assert.match(workspaceSettings, /^  '@tootallnate\/once': 2\.0\.1$/m);
  assert.match(workspaceSettings, /^  esbuild: 0\.28\.1$/m);
  assert.match(workspaceSettings, /^  '@electron\/packager': 20\.3\.0$/m);
  assert.match(
    workspaceSettings,
    /^  extract-zip: npm:@electron-internal\/extract-zip@1\.0\.5$/m
  );
  // Retired Forge 7 dependencies have no patched release and must stay absent.
  assert.doesNotMatch(lockfile, /^  (?:braces|sprintf-js|http-cache-semantics)@/m);
  assert.match(workspaceSettings, /^  shell-quote: \^1\.12\.0$/m);
  assert.match(workspaceSettings, /^  proxy-addr: \^2\.0\.8$/m);
  assert.match(workspaceSettings, /^  source-map-js: \^1\.2\.2$/m);
  // Patched floors for audited advisories must not regress.
  assert.match(workspaceSettings, /^  ip-address: 10\.7\.2$/m);
  assert.match(workspaceSettings, /^  undici: 7\.30\.1$/m);
  assert.match(workspaceSettings, /^  browserslist: \^4\.28\.7$/m);
  assert.match(workspaceSettings, /^  qs: 6\.16\.1$/m);
  assert.match(workspaceSettings, /^  '@xmldom\/xmldom': \^0\.8\.15$/m);
  assert.match(workspaceSettings, /^  fast-uri: \^3\.1\.8$/m);
  assert.match(lockfile, /^lockfileVersion: '9\.0'$/m);
  assert.match(lockfile, /^  apps\/desktop:$/m);
  for (const vulnerablePackage of [
    '@babel/core@7.29.0',
    '@tootallnate/once@2.0.0',
    'body-parser@1.20.4',
    'body-parser@1.20.6',
    'electron@30.5.1',
    'electron@43.2.0',
    'ip-address@10.5.0',
    'undici@7.29.0',
    'undici@7.30.0',
    'fast-uri@3.1.6',
    'brace-expansion@1.1.18',
    'brace-expansion@2.1.4',
    'esbuild@0.27.4',
    'extract-zip@2.0.1',
    'xlsx@0.18.5',
  ]) {
    assert.equal(
      lockfile.includes(vulnerablePackage),
      false,
      `Vulnerable dependency version must not re-enter the lockfile: ${vulnerablePackage}`
    );
  }

  for (const workflow of [ciWorkflow, releaseWorkflow]) {
    assert.match(workflow, /cache-dependency-path: pnpm-lock\.yaml/);
    assert.match(workflow, /pnpm install --frozen-lockfile/);
    assert.doesNotMatch(workflow, /cache-dependency-path: apps\/desktop\/package\.json/);
  }

  assert.match(ciWorkflow, /^permissions:\n  contents: read$/m);
  assert.match(ciWorkflow, /pnpm run test:repo/);
  assert.match(ciWorkflow, /pnpm run lint/);
  assert.match(ciWorkflow, /pnpm run typecheck/);
  assert.match(packageWindowsScript, /pnpm install --frozen-lockfile/);
  assert.doesNotMatch(packageWindowsScript, /Invoke-NativeStep "pnpm install" \{ pnpm install \}/);
});

test('README points contributors to docs-based structure guidance', () => {
  const readme = readFile('README.md');

  assert.match(readme, /`docs\//);
  assert.doesNotMatch(readme, /`doc\//);
  assert.match(readme, /Repository Structure/);
  assert.match(readme, /`apps\/desktop\//);
  assert.match(readme, /`tooling\/scripts\//);
});

test('path-sensitive entrypoints use the monorepo topology', () => {
  const ciWorkflow = readFile('.github/workflows/ci.yml');
  const releaseWorkflow = readFile('.github/workflows/release.yml');
  const rootPackage = readFile('package.json');
  const forgeConfig = readFile('apps/desktop/forge.config.js');
  const desktopContract = readFile('apps/desktop/src/shared/desktopContract.js');
  const integrationService = readFile('apps/desktop/src/integration/integrationService.js');

  assert.match(ciWorkflow, /pnpm-lock\.yaml/);
  assert.match(ciWorkflow, /tooling\/scripts\/build-windows\.ps1/);
  assert.match(ciWorkflow, /tooling\/build\/prepare-desktop-release\.ps1/);
  assert.match(ciWorkflow, /apps\/desktop\/out\/\*\*\/\*\.zip/);

  assert.match(releaseWorkflow, /tooling\/scripts\/release-metadata\.mjs/);
  assert.match(releaseWorkflow, /tooling\/scripts\/package-windows\.ps1/);
  assert.match(releaseWorkflow, /apps\/desktop\/out\/\*\*\/\*\.zip/);
  assert.match(releaseWorkflow, /apps\/desktop\/out\/make\/squirrel\.windows\/x64\/memoq-ai-hub-setup\.exe/);
  assert.match(releaseWorkflow, /apps\/desktop\/out\/memoq-ai-hub-updates-stable\.json/);

  assert.match(rootPackage, /tooling\\\\scripts\\\\build-windows\.ps1/);
  assert.match(rootPackage, /tooling\\\\build\\\\prepare-desktop-release\.ps1/);
  assert.match(rootPackage, /tests\/repo\/\*\.test\.mjs/);

  assert.match(forgeConfig, /native', 'plugin/);
  assert.match(forgeConfig, /native', 'preview-helper/);
  assert.match(forgeConfig, /packages', 'contracts', 'desktop-contract\.json/);
  assert.doesNotMatch(forgeConfig, /shared-contracts/);

  assert.match(desktopContract, /desktop-contract\.json/);
  assert.doesNotMatch(desktopContract, /shared-contracts/);

  assert.match(integrationService, /native', 'plugin/);
  assert.match(integrationService, /apps', 'desktop', 'build-resources/);
  assert.match(integrationService, /apps', 'desktop', 'build-resources', INTEGRATION\.clientDevConfigName/);
  assert.doesNotMatch(integrationService, /docs', 'reference', INTEGRATION\.clientDevConfigName/);
  assert.doesNotMatch(integrationService, /'doc'/);
});

test('release note bodies omit top-level titles because the release page already provides one', () => {
  const releaseNotesDir = path.join(repoRoot, 'docs', 'release-notes');
  const releaseNotesFiles = fs.readdirSync(releaseNotesDir).filter((entry) => entry.endsWith('.md'));

  assert.ok(releaseNotesFiles.length > 0, 'expected release note markdown files to exist');

  for (const fileName of releaseNotesFiles) {
    const content = fs.readFileSync(path.join(releaseNotesDir, fileName), 'utf8');

    assert.doesNotMatch(content, /^#\s+/m, `did not expect top-level markdown titles in ${fileName}`);
    assert.match(content, /^##\s+/m, `expected section headings in ${fileName}`);
  }
});

test('repository root keeps only allowlisted manifests and directories', () => {
  const allowedRootFiles = new Set([
    '.fullstack.json',
    '.gitignore',
    '.npmrc',
    'AGENTS.md',
    'LICENSE',
    'LICENSE_SCOPE.md',
    'NOTICE',
    'README.md',
    'README.zh-CN.md',
    'THIRD_PARTY_NOTICES.md',
    'eslint-suppressions.json',
    'eslint.config.mjs',
    'package.json',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
  ]);
  const allowedRootDirs = new Set([
    '.github',
    'apps',
    'assets',
    'docs',
    'native',
    'packages',
    'patches',
    'tests',
    'tooling',
  ]);

  const files = trackedFiles();
  for (const file of files) {
    const [top, second] = file.split('/');
    if (!second) {
      assert.ok(allowedRootFiles.has(top), `unexpected root file: ${file}`);
    } else {
      assert.ok(allowedRootDirs.has(top), `unexpected top-level directory: ${top} (${file})`);
    }
  }
});

test('retired agent-doc archive and superseded plan directories stay removed', () => {
  const retiredPaths = [
    'docs/audits',
    'docs/initiatives',
    'docs/specs',
    'docs/repository-structure.md',
    'docs/ui-governance.md',
    'docs/ui-ux-governance-plan.md',
    'specs',
  ];

  for (const relativePath of retiredPaths) {
    assert.equal(
      fs.existsSync(path.join(repoRoot, relativePath)),
      false,
      `did not expect retired doc path ${relativePath} to exist`
    );
  }
});

test('tracked files exclude credentials, local databases, logs, and packaged binaries', () => {
  const forbidden = trackedFiles().filter((file) => (
    /(?:^|\/)\.env(?:\.|$)/i.test(file)
    || /\.(?:db|sqlite|sqlite3|log|dll|exe|7z|zip)$/i.test(file)
    || /(?:^|\/)(?:secrets|credentials)\.(?:json|ya?ml)$/i.test(file)
  ));

  assert.deepEqual(forbidden, []);
});

test('desktop tsconfig enforces strict checkJs across shared contracts and runtime boundaries', () => {
  const tsconfig = JSON.parse(readFile('apps/desktop/tsconfig.json'));

  assert.equal(tsconfig.compilerOptions?.allowJs, true);
  assert.equal(tsconfig.compilerOptions?.checkJs, true);
  assert.equal(tsconfig.compilerOptions?.strict, true);
  assert.equal(tsconfig.compilerOptions?.noEmit, true);
  for (const requiredInclude of [
    'src/shared/**/*.js',
    'src/types/**/*.d.ts',
    'src/rendererIpcSurface.js',
    'src/gatewayRequestValidation.js',
    'src/runtime/runtime.js',
  ]) {
    assert.ok(
      tsconfig.include?.includes(requiredInclude),
      `expected apps/desktop/tsconfig.json include to contain ${requiredInclude}`
    );
  }
});

test('docs/reference contains links-only markdown documentation without vendored files', () => {
  const referenceDir = path.join(repoRoot, 'docs', 'reference');
  for (const entry of fs.readdirSync(referenceDir, { withFileTypes: true })) {
    assert.equal(entry.isFile(), true, `unexpected subdirectory in docs/reference: ${entry.name}`);
    assert.match(entry.name, /\.md$/i, `expected markdown file in docs/reference, got ${entry.name}`);
  }
});

test('documentation markdown files keep valid relative links and canonical headings', () => {
  const mdFiles = trackedFiles().filter((file) => file.endsWith('.md'));
  const linkPattern = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

  for (const mdFile of mdFiles) {
    const content = readFile(mdFile);
    const dir = path.dirname(path.join(repoRoot, mdFile));

    if (!mdFile.startsWith('docs/release-notes/') && !['LICENSE_SCOPE.md', 'THIRD_PARTY_NOTICES.md'].includes(mdFile)) {
      assert.match(content, /^#\s+\S/m, `expected top-level heading in ${mdFile}`);
    }

    const withoutCodeBlocks = content.replace(/```[\s\S]*?```/g, '');
    for (const match of withoutCodeBlocks.matchAll(linkPattern)) {
      const target = match[1];
      if (/^(?:https?:|mailto:|#)/i.test(target)) {
        continue;
      }
      const [filePart] = target.split('#');
      if (!filePart) {
        continue;
      }
      const resolved = path.resolve(dir, filePart);
      assert.equal(
        fs.existsSync(resolved),
        true,
        `broken markdown link in ${mdFile}: ${target}`
      );
    }

    assert.doesNotMatch(
      content,
      /(?:\/Users\/|~\/\.agents|~\/\.codex|~\/\.gemini)/,
      `machine-local or external agent-home path not allowed in ${mdFile}`
    );
  }

  const agentsBytes = Buffer.byteLength(readFile('AGENTS.md'), 'utf8');
  assert.ok(agentsBytes <= 320, `AGENTS.md exceeded 320-byte budget (${agentsBytes} bytes)`);
});
