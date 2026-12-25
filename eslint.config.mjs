import eslint from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import { createConfig } from '@langlink-tech/antd-kit/eslint';

const correctnessRules = {
  'no-undef': 'error',
  'no-constant-binary-expression': 'error',
  'no-unreachable-loop': 'error',
  'no-unsafe-finally': 'error'
};

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/.vite/**',
      '**/out/**',
      '**/bin/**',
      '**/obj/**',
      '**/build-resources/**',
      '**/helper/**',
      '.worktrees/**',
      '.pnpm-store/**',
      '.zcode/**'
    ]
  },
  {
    files: [
      'apps/desktop/src/**/*.{js,mjs,jsx}',
      'apps/desktop/test/**/*.{js,mjs}',
      'apps/desktop/e2e/**/*.mjs',
      'apps/desktop/playwright.config.mjs',
      'tooling/scripts/**/*.{js,mjs}',
      'tests/repo/**/*.mjs'
    ],
    ...eslint.configs.recommended,
    languageOptions: {
      ecmaVersion: 'latest',
      globals: globals.es2025
    },
    rules: correctnessRules
  },
  {
    files: [
      'apps/desktop/src/**/*.{js,mjs}',
      'apps/desktop/test/**/*.{js,mjs}',
      'apps/desktop/e2e/**/*.mjs',
      'apps/desktop/playwright.config.mjs',
      'tooling/scripts/**/*.{js,mjs}',
      'tests/repo/**/*.mjs'
    ],
    languageOptions: {
      globals: globals.node
    }
  },
  {
    files: ['apps/desktop/e2e/**/*.mjs'],
    languageOptions: { globals: globals.browser }
  },
  {
    files: ['apps/desktop/src/main.js'],
    languageOptions: {
      globals: {
        // Electron Forge's Vite plugin replaces these main-process constants.
        MAIN_WINDOW_VITE_DEV_SERVER_URL: 'readonly',
        MAIN_WINDOW_VITE_NAME: 'readonly'
      }
    }
  },
  {
    files: ['apps/desktop/src/renderer/src/**/*.{js,mjs,jsx}'],
    languageOptions: {
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: globals.browser
    },
    plugins: {
      'react-hooks': reactHooks
    },
    rules: {
      'no-use-before-define': ['error', { functions: false, classes: true, variables: true }],
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn'
    }
  },
  {
    files: ['**/*.mjs'],
    languageOptions: { sourceType: 'module' }
  },
  // Design-system rules from @langlink-tech/antd-kit. Existing violations are recorded in
  // eslint-suppressions.json, which may only shrink.
  ...createConfig({
    files: ['apps/desktop/src/renderer/src/**/*.{js,mjs,jsx}'],
    colorLiteralFiles: ['apps/desktop/src/renderer/src/theme.js']
  })
];
