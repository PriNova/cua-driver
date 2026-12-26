# Computer Use

Standalone `pi` extension for Windows desktop UI automation, backed in-process by [`@trycua/cua-driver`](https://www.npmjs.com/package/@trycua/cua-driver).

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

## Physical pointer and contextual keys

`win.mouseMove(point)` remains virtual. To position the real pointer, enable system input, activate the target, and use integer pixels from a fresh window screenshot. For example, with a Blender window handle `win`:

```ts
await win.activate();
inspect(await win.getScreenshot());
// In the next REPL call, choose a visible viewport point from that image.
const point = { x: 300, y: 280 };
await win.pressKey("a", { at: point, modifiers: ["shift"] });
```

`at` moves and verifies the physical pointer before sending the key in one queued operation. It waits for the app to process the move, then rechecks the pointer. In Roam, set **Computer Use configuration → Desktop input → Pointer settling delay (ms)** and select **Apply pointer delay**. The default is 100 ms. Agents see the effective value in the API reference and use it automatically. Set `settleMs` with `at` to an integer from 0 to 1000; zero skips the wait. No separate move is needed. The pointer stays at the target. Recapture after a window move or resize. The OS can still interrupt the sequence. In root scope, `await cua.getCursorPosition()` returns screen pixels; `await cua.moveMouseDesktop(saved)` restores a saved position subject to foreground policy. Native drag restoration is unchanged.

The native pointer test is opt-in. On an idle desktop set `PI_CUA_TEST_CURSOR` to a valid screen point such as `740,440` for one `npm test` run. It moves the pointer and restores it in `finally`.

## Command

- `/cua` (or `/cua status`) — Show current configuration and capabilities.
- `/cua consent <allow|prompt|allowlist>` — Update app consent mode (saved to `~/.pi/agent/cua-driver.json`).
- `/cua system-input <on|off>` — Enable or disable foreground system input.
- `/cua settle-delay <0-1000>` — Save the default wait in milliseconds for `win.pressKey` with `at`.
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
  "inputGapEnabled": true,
  "pointerSettleMs": 100
}
```

Sensitive applications (terminals, password managers, credential/security dialogs, `pi`, Explorer Run dialog) always require explicit confirmation even when `consentMode` is `"allow"`. In interactive `pi` sessions, confirmation prompts use `ctx.ui.confirm(...)`; in non-interactive runs (`hasUI === false`), unapproved prompts are denied by default.

Optional environment variable overrides:

- `PI_CUA_CONSENT` (`allow` | `prompt` | `allowlist`)
- `PI_CUA_ALLOWLIST` (comma-separated app names, paths, or AUMIDs)
- `PI_CUA_SYSTEM_INPUT` (`1`/`true` or `0`/`false`)
- `PI_CUA_POINTER_SETTLE_MS` (integer `0..1000`; overrides `pointerSettleMs` at CLI startup)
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
