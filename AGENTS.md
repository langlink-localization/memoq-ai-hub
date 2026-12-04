# memoQ AI Hub

Windows memoQ plugin (`native/plugin/`) + Electron desktop app (`apps/desktop/`) + contracts (`packages/contracts/`).

- Keep `native/plugin/` thin (SDK + forwarding); keep product logic in `apps/desktop/`.
- Do not claim internal capabilities are shipped unless exposed in UI.
