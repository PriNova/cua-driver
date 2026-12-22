# Changelog

## [0.1.2]

- Remove remaining `pi-os` references from README, consent UI, guidance, embedded probe names, and tests.
- Replace legacy `PI_OS_*` environment fallbacks and consent prompt variables with `PI_CUA_*` names.

## [0.1.1]

- Document installation in Pi Roam (git and local folder) in the README.

## [0.1.0]

- Add the prinova.cua Pi Roam adapter alongside the Pi CLI extension.
- Add session-scoped tool switches, Inbox app approvals, persistent runtime ownership, and shared-desktop exclusion.
- Expose scope, consent mode, allowlist, foreground input, and input-gap protection in scoped Computer Use configuration; reset runtime state and approvals on changes.
- Keep Windows driver and REPL execution in the compiled core to preserve native module and worker paths.
