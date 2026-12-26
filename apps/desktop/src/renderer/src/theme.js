import { buildShellTheme } from '@langlink-tech/antd-kit/shell';

// Keep the renderer's CSS variable prefix. The kit owns typography,
// accent, density, shell metrics and light/dark status palettes.
export const appTheme = buildShellTheme({
  overrides: {
    // index.css reads AntD's CSS variables under this prefix (--memoq-color-*, --memoq-border-radius-*).
    cssVar: {
      prefix: 'memoq',
      key: 'memoq-ai-hub'
    },
    token: {
      borderRadius: 4
    }
  }
});
