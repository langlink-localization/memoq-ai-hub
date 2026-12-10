import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(import.meta.dirname, '..', '..');

function normalizeLineEndings(content) {
  return content.replace(/\r\n?/g, '\n');
}

function readFile(relativePath) {
  return normalizeLineEndings(fs.readFileSync(path.join(repoRoot, relativePath), 'utf8'));
}

function unquoteYamlScalar(value) {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function readWorkspaceOverrides(workspaceSettings) {
  const overrides = Object.create(null);
  let inOverrides = false;

  for (const line of workspaceSettings.split('\n')) {
    if (!inOverrides) {
      if (/^overrides:\s*$/.test(line)) {
        inOverrides = true;
      }
      continue;
    }

    if (/^\S/.test(line)) {
      break;
    }

    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const match = line.match(/^  (?:'([^']+)'|"([^"]+)"|([^:\s]+)):\s*(.+)$/);
    if (match) {
      const key = match[1] ?? match[2] ?? match[3];
      overrides[key] = unquoteYamlScalar(match[4]);
    }
  }

  return overrides;
}

function parseSemver(versionSpec, label) {
  assert.equal(typeof versionSpec, 'string', `${label}: expected version string, got ${versionSpec}`);
  let normalized = versionSpec.trim();
  if (normalized.startsWith('npm:')) {
    const lastAt = normalized.lastIndexOf('@');
    assert.ok(lastAt > 4, `${label}: invalid npm alias spec "${versionSpec}"`);
    normalized = normalized.slice(lastAt + 1);
  }
  normalized = normalized.replace(/^(?:>=|\^|~|=)\s*/, '');
  const match = normalized.match(/^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/);
  assert.ok(match, `${label}: expected semver major.minor.patch, got "${versionSpec}"`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function assertSemverAtLeast(actual, minVersion, label) {
  const actualParts = parseSemver(actual, label);
  const minParts = parseSemver(minVersion, `${label} (floor)`);
  for (let i = 0; i < 3; i += 1) {
    if (actualParts[i] !== minParts[i]) {
      assert.ok(
        actualParts[i] > minParts[i],
        `${label}: expected version >= ${minVersion}, got "${actual}"`
      );
      return;
    }
  }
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
  for (const [pkg, minVersion] of Object.entries({
    eslint: '9.39.5',
    '@eslint/js': '9.39.5',
    'eslint-plugin-react-hooks': '7.1.1',
    globals: '17.9.0',
    typescript: '7.0.2',
  })) {
    assertSemverAtLeast(rootPackage.devDependencies?.[pkg], minVersion, `root devDependencies.${pkg}`);
  }
  assert.match(rootPackage.scripts?.typecheck, /^tsc --noEmit/);
  assert.equal(fs.existsSync(path.join(repoRoot, 'apps', 'desktop', 'tsconfig.json')), true);
  assert.match(eslintConfig, /eslint\.configs\.recommended/);
  assert.match(eslintConfig, /react-hooks\/rules-of-hooks/);
  assert.equal(desktopPackage.engines?.node, '>=22.13.0');
  assert.match(packageWindowsScript, /Ensure-NodeVersion \$nodeExecutable \(\[version\]"22\.13\.0"\)/);
  assertSemverAtLeast(
    desktopPackage.dependencies?.['body-parser'],
    '1.20.9',
    'apps/desktop dependencies.body-parser'
  );
  assert.equal(
    desktopPackage.dependencies?.xlsx,
    'https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz'
  );
  for (const [pkg, minVersion] of Object.entries({
    electron: '44.9.1',
    '@electron-forge/cli': '8.0.1',
    '@electron-forge/maker-squirrel': '8.0.1',
    '@electron-forge/plugin-vite': '8.0.1',
    '@electron-forge/maker-zip': '8.0.1',
    '@vitejs/plugin-react': '6.0.5',
    vite: '8.2.4',
  })) {
    assertSemverAtLeast(
      desktopPackage.devDependencies?.[pkg],
      minVersion,
      `apps/desktop devDependencies.${pkg}`
    );
  }
  // Retired Forge 7 dependencies have no patched release and must stay absent.
  assert.doesNotMatch(lockfile, /^  (?:braces|sprintf-js|http-cache-semantics)@/m);
  // Patched floors for audited advisories must not regress.
  const workspaceOverrides = readWorkspaceOverrides(workspaceSettings);
  assert.match(
    workspaceOverrides['extract-zip'] ?? '',
    /^npm:@electron-internal\/extract-zip@/,
    'pnpm-workspace.yaml overrides.extract-zip must use @electron-internal/extract-zip'
  );
  for (const [pkg, minVersion] of Object.entries({
    'body-parser': '1.20.9',
    '@tootallnate/once': '2.0.1',
    esbuild: '0.28.1',
    '@electron/packager': '20.3.0',
    'extract-zip': '1.0.5',
    'shell-quote': '1.12.0',
    'proxy-addr': '2.0.8',
    'source-map-js': '1.2.2',
    'ip-address': '10.7.2',
    undici: '7.30.1',
    browserslist: '4.28.7',
    qs: '6.16.1',
    '@xmldom/xmldom': '0.8.15',
    'fast-uri': '3.1.8',
  })) {
    assertSemverAtLeast(
      workspaceOverrides[pkg],
      minVersion,
      `pnpm-workspace.yaml overrides.${pkg}`
    );
  }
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
