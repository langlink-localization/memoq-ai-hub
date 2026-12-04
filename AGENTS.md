# memoQ AI Hub

Windows-focused memoQ MT plugin (`native/plugin/`) + Electron desktop gateway (`apps/desktop/`) + shared contracts (`packages/contracts/`).

## Rules
- Keep `native/plugin/` limited to memoQ SDK integration and local forwarding; put product and provider behavior in `apps/desktop/`.
- When changing wire shapes or routes, update `packages/contracts/desktop-contract.json`, both runtimes (`apps/desktop/`, `native/plugin/`), and contract tests together.
- Do not claim an internal runtime capability is shipped unless exposed by the current UI and user flow.
- Use `pnpm run lint`, `pnpm run typecheck`, `pnpm run test:repo`, `pnpm run test:desktop`, `pnpm run test:a11y`, and `pnpm run test:antd` to verify changes (plus `pnpm run build:plugin` on Windows for plugin/packaging changes).
