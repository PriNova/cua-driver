import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
  DEFAULT_CUA_CONFIG,
  loadCuaConfig,
  saveCuaConfig,
} from "../src/config.js";
import {
  promptConsentViaPiUi,
  registerStandaloneCuaExtension,
} from "../src/index.js";
import type { CuaCapabilities, CuaRpcDispatcher } from "../src/types.js";

test("config load/save roundtrips and applies env overrides", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pi-cua-config-"));
  const filePath = join(dir, "cua-driver.json");
  try {
    // Missing file yields defaults.
    assert.deepEqual(loadCuaConfig(filePath, {}), { ...DEFAULT_CUA_CONFIG, allowlist: [] });

    saveCuaConfig(
      {
        scope: "root",
        consentMode: "allowlist",
        allowlist: ["Notepad", "notepad", "calc.exe"],
        allowSystemInput: false,
        inputGapEnabled: false,
        pointerSettleMs: 30,
      },
      filePath,
    );

    const loaded = loadCuaConfig(filePath, {});
    assert.equal(loaded.consentMode, "allowlist");
    assert.deepEqual(loaded.allowlist, ["Notepad", "calc.exe"]);
    assert.equal(loaded.allowSystemInput, false);
    assert.equal(loaded.pointerSettleMs, 30);
    assert.equal(loadCuaConfig(filePath, { PI_CUA_POINTER_SETTLE_MS: "0" }).pointerSettleMs, 0);
    assert.equal(loadCuaConfig(filePath, { PI_CUA_POINTER_SETTLE_MS: "1001" }).pointerSettleMs, 30);
    assert.equal(loaded.inputGapEnabled, false);

    // Env overrides take precedence.
    const overridden = loadCuaConfig(filePath, {
      PI_CUA_CONSENT: "prompt",
      PI_CUA_SYSTEM_INPUT: "1",
      PI_CUA_INPUT_GAP: "true",
      PI_CUA_ALLOWLIST: "Code.exe, mspaint.exe",
    });
    assert.equal(overridden.consentMode, "prompt");
    assert.equal(overridden.allowSystemInput, true);
    assert.equal(overridden.inputGapEnabled, true);
    assert.deepEqual(overridden.allowlist, ["Code.exe", "mspaint.exe"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("promptConsentViaPiUi uses ctx.ui.confirm when UI is available and denies headless", async () => {
  const headless = await promptConsentViaPiUi(
    { kind: "app", appName: "Notepad", selector: "notepad.exe" },
    { hasUI: false } as unknown as ExtensionContext,
  );
  assert.equal(headless, false);

  let receivedTitle = "";
  let receivedBody = "";
  const interactive = await promptConsentViaPiUi(
    { kind: "sensitive-app", appName: "WindowsTerminal", selector: "wt.exe" },
    {
      hasUI: true,
      ui: {
        async confirm(title: string, body: string) {
          receivedTitle = title;
          receivedBody = body;
          return true;
        },
      },
    } as unknown as ExtensionContext,
  );
  assert.equal(interactive, true);
  assert.match(receivedTitle, /Protected App/i);
  assert.match(receivedBody, /WindowsTerminal/);
});

test("standalone extension syncs model image support and /cua updates persisted config", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pi-cua-standalone-"));
  const configPath = join(dir, "cua-driver.json");

  const tools = new Map<string, any>();
  const commands = new Map<string, any>();
  const handlers = new Map<string, Array<(...args: any[]) => any>>();
  const notifications: string[] = [];
  let createdCount = 0;
  let disposedCount = 0;

  const pi = {
    on(event: string, handler: (...args: any[]) => any) {
      const list = handlers.get(event) ?? [];
      list.push(handler);
      handlers.set(event, list);
    },
    registerTool(tool: any) {
      tools.set(tool.name, tool);
    },
    registerCommand(name: string, cmd: any) {
      commands.set(name, cmd);
    },
  } as unknown as ExtensionAPI;

  try {
    registerStandaloneCuaExtension(pi, {
      configPath,
      dispatcherFactory(config): CuaRpcDispatcher {
        createdCount += 1;
        const caps: CuaCapabilities = {
          platform: "win32",
          backend: "cua-driver",
          scope: config.scope,
          allowSystemInput: config.allowSystemInput,
          inputGapEnabled: config.inputGapEnabled,
          pointerSettleMs: config.pointerSettleMs,
          supportsWgc: true,
          supportsShowDiff: true,
          supportsBackgroundInput: true,
          supportsDesktopRoot: config.scope === "root",
          supportsSplitHeldInput: false,
          supportsPatternReflection: false,
        };
        return {
          async dispatch() {
            return {};
          },
          getCapabilities() {
            return caps;
          },
          async dispose() {
            disposedCount += 1;
          },
        };
      },
    });

    assert.deepEqual([...tools.keys()], ["cua_get_api_reference", "cua_run_code", "cua_reset"]);
    assert.ok(commands.has("cua"));
    assert.equal(createdCount, 1);

    const ctx = {
      hasUI: true,
      model: { input: ["text"] },
      ui: {
        notify(msg: string) {
          notifications.push(msg);
        },
      },
    } as unknown as ExtensionContext;

    // Trigger /cua system-input off and verify persistence + hot reload.
    await commands.get("cua").handler("system-input off", ctx);
    assert.equal(createdCount, 2);
    assert.equal(disposedCount, 1);
    assert.equal(loadCuaConfig(configPath, {}).allowSystemInput, false);
    assert.match(notifications.at(-1) ?? "", /allowSystemInput set to false/);

    await commands.get("cua").handler("settle-delay 1001", ctx);
    assert.equal(createdCount, 2);
    await commands.get("cua").handler("settle-delay 25", ctx);
    assert.equal(loadCuaConfig(configPath, {}).pointerSettleMs, 25);
    // Verify cua_get_api_reference reflects updated capabilities.
    const ref = await tools.get("cua_get_api_reference").execute("c1", {}, undefined, undefined, ctx);
    assert.match(ref.content[0].text, /pointerSettleMs: 25/);
    assert.match(ref.content[0].text, /allowSystemInput: false/);

    // Trigger session_shutdown and ensure active dispatcher is disposed.
    for (const fn of handlers.get("session_shutdown") ?? []) {
      await fn({}, ctx);
    }
    assert.equal(disposedCount, 3);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
