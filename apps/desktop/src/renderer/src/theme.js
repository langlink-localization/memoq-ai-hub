import { buildShellTheme } from '@langlink-tech/antd-kit/shell';

// The theme itself (brand seed, the contrast floor, system display preferences) comes
// from @langlink-tech/antd-kit. This file holds only what is specific to memoQ AI Hub.
export const BRAND = 'memoq';

// buildShellTheme supplies the fleet Layout tokens (56px header, plain container-surface
// header and Sider instead of AntD's dark navy, page-background body); the host keeps only
// memoQ identity below.
export const appTheme = buildShellTheme({
  overrides: {
    // index.css reads AntD's CSS variables under this prefix (--memoq-color-*, --memoq-border-radius-*).
    cssVar: {
      prefix: 'memoq',
      key: 'memoq-ai-hub'
    },
    token: {
      // memoQ's status colours, corner radius and Windows-first font stack. They are product
      // identity that the kit's memoq preset does not carry yet; move them there when it does.
      colorSuccess: '#00a68b',
      colorWarning: '#d48806',
      colorError: '#cf294d',
      borderRadius: 4,
      fontFamily: "'Segoe UI', 'PingFang SC', sans-serif"
    },
    components: {
      // The Sider owns the shell's right border; the inline Menu must not draw a second rule.
      Menu: { activeBarBorderWidth: 0 }
    }
  }
});
