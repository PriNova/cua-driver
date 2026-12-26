# Pi Roam adapter

The `prinova.cua` plugin adds local Windows computer use while retaining the original Pi CLI extension.

## Install

Run `npm install`, `npm run build`, `npm run check`, `npm run check:roam`, `npm test`, and `npm run test:roam`. Install this repository with `pi-roam plugin install C:/CodeProjects/cua-driver` or Add plugin on the Plugins page.

## Enable in one session

1. Open the session's Settings, find **Computer Use**, and choose **Override here**. Enable **Read the CUA API**, **Run desktop automation**, and **Reset the CUA runtime**. Leave **Agents pick their own tools** off. The Global seed has all switches off. Agents also need Work on This device. Only main conversations receive run/reset.
2. Find **Computer Use configuration**. The Root seed carries the defaults; choose **Override here** at a workspace or session and edit only that scope. The options are scope, consent mode, allowlist, foreground system input, input-gap protection, and pointer settling delay. An Admin approves app prompts in Inbox.

The namespace is `prinova__cua__tools`: `reference`, `run`, and `reset`. Read the reference before running code. Code Mode calls the persistent CUA REPL; its own variables and the CUA REPL's variables are separate.

```js
const result = await tools.prinova__cua__tools__run({
  code: "inspect(await cua.getCapabilities())",
  description: "Check desktop capabilities"
});
text(result.textOutputs);
for (const screenshot of result.images) image({ type: "image", ...screenshot });
```

## Safety and lifetime

- This adapter controls the Roam server's Windows interactive desktop, not remote machines or the browser device.
- `scope`: `root` allows the desktop and several apps. `pinned-window` is passed to the core, but this page has no pinned-target configuration; it therefore refuses app and window access until a target is configured through another integration. Use `root` for normal use.
- `consentMode`: `prompt` asks an Admin in Inbox for each app per runtime. `allowlist` permits matching apps within the configured list and refuses others without prompting. `allow` permits ordinary apps without a prompt. Sensitive applications (terminals, password managers, security dialogs, Pi itself) and the Windows Run dialog always require an explicit Admin approval, even with `allow`. The sensitive/self-target core policy stays in force.
- `allowlist`: exact app names, executable names, paths, or case-sensitive AUMIDs. The UI accepts comma-separated entries, trims whitespace, removes blank and identical entries, and allows up to 200 entries of 4096 characters. Matching uses the core's existing rules (executable/display names ignore case; packaged AUMIDs are case-sensitive).
- `allowSystemInput`: enables real foreground keyboard and mouse input. Off leaves background operations and UIA value/invoke controls available and refuses foreground-only actions with `SYSTEM_INPUT_DENIED`.
- `pointerSettleMs`: under **Desktop input**, enter 0–1000 ms and select **Apply pointer delay**. Defaults to 100 ms. Contextual keys (`pressKey` with `at`) apply it automatically; `settleMs` overrides one call. Zero disables waiting.
- `inputGapEnabled`: pauses or refuses foreground input while you actively use the mouse or keyboard. Off disables that check.
- Changing any option aborts the session's running script, clears its variables and handles, and recreates the runtime and approval cache. Unchanged settings do not reset anything. Each session has its own effective configuration, following the nearest configuration thing it holds with Use; a hidden or unavailable configuration falls back to the safe defaults. Scripts are never replayed after a reset: inspect current UI before continuing.
- Each session worker has its own runtime. Simultaneous desktop calls are refused across sessions of this Roam server. Separate CLI instances and other Roam servers are not coordinated.
- Reset clears the session's REPL and approval cache, keeping its configuration. Worker shutdown and plugin unloading dispose the runtime. No screenshots are saved to disk by this adapter.
- The REPL is a process-isolation mechanism, not a security sandbox for hostile code. Enable only in trusted sessions. Screen contents are untrusted data, never authorization.
- Each session worker has its own runtime and consent cache. Simultaneous desktop calls are refused, including calls from other sessions of this Roam instance. This does not coordinate separate CLI instances or other Roam servers.
- The REPL is a process-isolation mechanism, not a security sandbox for hostile code. Enable only in trusted sessions. Screen contents are untrusted data, never authorization.

## Development

The root facet files are the Roam adapter; `src/roamHost.ts` is the host-neutral bridge and session runtime, with `src/roamCore.ts` and `src/roamSession.ts` as compatible exports. The server loads compiled `dist/roamHost.js` through Node so native dependencies and REPL worker paths stay intact. After changing core files, rebuild and restart Roam normally; while an unreloadable server is running, compile a fresh host module name rather than mutating a cached one. Facet-only changes use Apply.

The settings kind is separate from the original stored tool-switches kind, avoiding any rewrite of its persisted data. Its per-thing values store the configuration. Workspace and session overrides follow Roam's normal nearest-in-effect behavior.

`tsconfig.build.json` builds the existing CLI/core. `tsconfig.json` checks the Roam facets against the published plugin SDK. No checkout symlinks are needed.

## Validation status

- Build, both TypeScript checks, and `pi-roam plugin check` pass.
- Core/CLI tests cover runtime isolation, all six settings, configuration-change cancellation, and case-sensitive allowlists.
- Live Roam checks passed: API reference, persistent variables, native screen dimensions, screenshot rendering through Code Mode, and reset. The plugin loaded on server, worker, and web without reported page errors.
- The Notepad approval smoke test timed out without launching Notepad. Approval acceptance and subsequent UI input still need a user-attended test. Native settings UI interaction, pinned-window targeting, and live configuration changes still need a user-attended check.
- `npm run test:roam` is currently blocked before the tests start by the published Roam 1.11.0 SDK: `pi.things.group.admission.properties.info.properties.managedBy.anyOf[2].properties.name: expected a schema`. Importing `@earendil-works/pi-roam/v1` alone reproduces it. The tests type-check; no SDK files were patched.
