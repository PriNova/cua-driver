# Computer Use

Standalone `pi` extension for Windows desktop UI automation, extracted from `pi-os` and backed in-process by [`@trycua/cua-driver`](https://www.npmjs.com/package/@trycua/cua-driver).

## Pi Roam

Also available as the native `prinova.cua` plugin (built against Pi Roam 1.11.0). Install it as a plugin source and Apply:

```bash
pi-roam plugin install git:github.com/PriNova/cua-driver
# or from a local clone:
pi-roam plugin install C:/CodeProjects/cua-driver
```

Or use **Add plugin** on the Plugins page. Desktop tools are disabled globally until enabled in a chosen session; see [Pi Roam setup](docs/roam.md) for enabling tools. Configuration (scope, consent, allowlist, and input controls) lives in **Computer Use configuration** under Settings and supports workspace/session overrides.

## Tools & Skill

- `cua_get_api_reference` — Returns active capabilities and the full TypeScript REPL API reference.
- `cua_run_code` — Executes top-level `await` TypeScript/JavaScript inside a persistent isolated worker with the `cua` automation API and `inspect(...values)` for text and screenshots.
- `cua_reset` — Restarts the REPL worker and clears persisted variables and handles.
- Skill: `skills/cua-driver/SKILL.md` — Workflow, error-handling, and safety guidance discovered automatically by `pi`.

## Command

- `/cua` (or `/cua status`) — Show current configuration and capabilities.
- `/cua consent <allow|prompt|allowlist>` — Update app consent mode (saved to `~/.pi/agent/cua-driver.json`).
- `/cua system-input <on|off>` — Enable or disable foreground system input.
- `/cua input-gap <on|off>` — Enable or disable user-activity input-gap protection.
- `/cua reset` — Reset the REPL worker and clear cached handles.

## Configuration

Persisted config path: `~/.pi/agent/cua-driver.json` (override with `PI_CUA_CONFIG_PATH`).

Defaults:

```json
{
  "scope": "root",
  "consentMode": "allow",
  "allowlist": [],
  "allowSystemInput": true,
  "inputGapEnabled": true
}
```

Sensitive applications (terminals, password managers, credential/security dialogs, `pi`, Explorer Run dialog) always require explicit confirmation even when `consentMode` is `"allow"`. In interactive `pi` sessions, confirmation prompts use `ctx.ui.confirm(...)`; in non-interactive runs (`hasUI === false`), unapproved prompts are denied by default.

Optional environment variable overrides:

- `PI_CUA_CONSENT` (`allow` | `prompt` | `allowlist`)
- `PI_CUA_ALLOWLIST` (comma-separated app names, paths, or AUMIDs)
- `PI_CUA_SYSTEM_INPUT` (`1`/`true` or `0`/`false`)
- `PI_CUA_INPUT_GAP` (`1`/`true` or `0`/`false`)
- `PI_CUA_SAVE_CAPTURES` (`1` to asynchronously save PNG captures to disk)
- `PI_CUA_TYPE_INTERVAL_MS` (per-character foreground typing delay in ms, clamped to `0..200`, default `20`)

## Development

```bash
npm install
npm run check
npm run build
npm test
```

Register in `pi`:

```bash
pi install C:/CodeProjects/cua-driver
```

Note: `pi` loads the compiled entrypoint (`./dist/index.js`), so re-run `npm run build` after editing `src/`.
