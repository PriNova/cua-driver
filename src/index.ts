import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
  loadCuaConfig,
  parsePointerSettleMs,
  resolveCuaConfigPath,
  saveCuaConfig,
  type CuaExtensionConfig,
} from "./config.js";
import { CuaConsentGate, type CuaConsentPromptRequest } from "./consent.js";
import { createCuaDriverBackend } from "./cuaDriverBackend.js";
import { createCuaReplExtension } from "./cuaReplExtension.js";
import { createCuaHostDispatcher } from "./facade.js";
import { CuaReplRuntime } from "./replRuntime.js";
import {
  CuaError,
  type CuaCapabilities,
  type CuaRpcDispatcher,
} from "./types.js";

export { createCuaDriverBackend } from "./cuaDriverBackend.js";
export { createCuaReplExtension, CUA_REPL_TOOLS } from "./cuaReplExtension.js";
export { createCuaHostDispatcher } from "./facade.js";
export { CuaConsentGate } from "./consent.js";
export { CuaReplRuntime } from "./replRuntime.js";
export * from "./config.js";
export * from "./types.js";

export interface CreateStandaloneCuaExtensionOptions {
  configPath?: string;
  capturesDir?: string;
  dispatcherFactory?: (
    config: CuaExtensionConfig,
    promptUser: (request: CuaConsentPromptRequest, signal?: AbortSignal) => Promise<boolean>,
  ) => CuaRpcDispatcher;
  log?: (line: string) => void;
}

export async function promptConsentViaPiUi(
  request: CuaConsentPromptRequest,
  ctx: ExtensionContext | undefined,
  signal?: AbortSignal,
): Promise<boolean> {
  if (signal?.aborted) {
    throw new CuaError("ABORTED", "Consent prompt aborted.");
  }
  if (!ctx?.hasUI) {
    return false;
  }
  const isSensitive =
    request.kind === "sensitive-app" || request.kind === "sensitive-window";
  const title = isSensitive
    ? "CUA Protected App Confirmation"
    : "CUA App Access";
  const body = isSensitive
    ? `"${request.appName}" is a protected/sensitive application or window.\nTarget: ${request.selector}\n\nAllow CUA to interact with it for this session?`
    : request.kind === "app"
      ? `Allow CUA to interact with "${request.appName}"?\nSelector: ${request.selector}\n\nThis permission applies for the current session.`
      : `Allow foreground system input for "${request.appName}"?\nReason: ${request.selector}`;
  return ctx.ui.confirm(title, body, signal ? { signal } : undefined);
}

function formatStatus(config: CuaExtensionConfig, configPath: string): string {
  return [
    `CUA Driver (${process.platform})`,
    `  scope: ${config.scope}`,
    `  consentMode: ${config.consentMode}`,
    `  allowSystemInput: ${config.allowSystemInput}`,
    `  pointerSettleMs: ${config.pointerSettleMs}`,
    `  inputGapEnabled: ${config.inputGapEnabled}`,
    `  allowlist: ${config.allowlist.length > 0 ? config.allowlist.join(", ") : "(empty)"}`,
    `  config: ${configPath}`,
  ].join("\n");
}

function defaultDispatcherFactory(
  capturesDir: string,
  log?: (line: string) => void,
): NonNullable<CreateStandaloneCuaExtensionOptions["dispatcherFactory"]> {
  return (config, promptUser) => {
    const backend = createCuaDriverBackend(capturesDir, log);
    const consent = new CuaConsentGate({
      mode: config.consentMode,
      allowlist: config.allowlist,
      allowSystemInput: config.allowSystemInput,
      promptUser,
      log,
    });
    return createCuaHostDispatcher({
      backend,
      consent,
      config: {
        scope: config.scope,
        consentMode: config.consentMode,
        allowlist: config.allowlist,
        allowSystemInput: config.allowSystemInput,
        inputGapEnabled: config.inputGapEnabled,
        pointerSettleMs: config.pointerSettleMs,
        capturesDir,
      },
      log,
    });
  };
}

export function registerStandaloneCuaExtension(
  pi: ExtensionAPI,
  options?: CreateStandaloneCuaExtensionOptions,
): void {
  const configPath = options?.configPath ?? resolveCuaConfigPath();
  const capturesDir = options?.capturesDir ?? join(tmpdir(), "pi-cua-driver-captures");
  const makeDispatcher =
    options?.dispatcherFactory ?? defaultDispatcherFactory(capturesDir, options?.log);

  let activeCtx: ExtensionContext | undefined;
  let config = loadCuaConfig(configPath);

  const promptUser = (
    request: CuaConsentPromptRequest,
    signal?: AbortSignal,
  ): Promise<boolean> => promptConsentViaPiUi(request, activeCtx, signal);

  let currentDispatcher = makeDispatcher(config, promptUser);

  const delegatingDispatcher: CuaRpcDispatcher = {
    dispatch(method, params, signal) {
      return currentDispatcher.dispatch(method, params, signal);
    },
    getCapabilities(): CuaCapabilities {
      return currentDispatcher.getCapabilities();
    },
    reset() {
      return currentDispatcher.reset?.();
    },
    dispose() {
      return currentDispatcher.dispose();
    },
  };

  const runtime = new CuaReplRuntime(delegatingDispatcher, { log: options?.log });
  const replExtension = createCuaReplExtension({
    dispatcher: delegatingDispatcher,
    runtime,
    onContext: (ctx) => {
      activeCtx = ctx;
    },
    log: options?.log,
  });

  replExtension.factory(pi);

  const reloadWithConfig = async (next: CuaExtensionConfig): Promise<void> => {
    const previous = currentDispatcher;
    config = next;
    saveCuaConfig(next, configPath);
    await runtime.reset();
    currentDispatcher = makeDispatcher(next, promptUser);
    await previous.dispose();
  };

  pi.registerCommand("cua", {
    description: "Inspect or configure the Windows CUA driver extension",
    handler: async (args, ctx) => {
      activeCtx = ctx;
      const parts = args.trim().split(/\s+/).filter(Boolean);
      const sub = (parts[0] ?? "status").toLowerCase();

      const reply = (message: string, type: "info" | "warning" | "error" = "info"): void => {
        if (ctx.hasUI) {
          ctx.ui.notify(message, type);
        }
      };

      if (sub === "status") {
        reply(formatStatus(config, configPath));
        return;
      }

      if (sub === "reset") {
        await runtime.reset();
        await currentDispatcher.reset?.();
        reply("CUA REPL worker and cached handles reset.");
        return;
      }

      if (sub === "consent") {
        const mode = parts[1]?.toLowerCase();
        if (mode !== "allow" && mode !== "prompt" && mode !== "allowlist") {
          reply("Usage: /cua consent <allow|prompt|allowlist>", "warning");
          return;
        }
        await reloadWithConfig({ ...config, consentMode: mode });
        reply(`CUA consentMode set to "${mode}" (REPL reset).`);
        return;
      }

      if (sub === "system-input") {
        const flag = parts[1]?.toLowerCase();
        if (flag !== "on" && flag !== "off") {
          reply("Usage: /cua system-input <on|off>", "warning");
          return;
        }
        await reloadWithConfig({ ...config, allowSystemInput: flag === "on" });
        reply(`CUA allowSystemInput set to ${flag === "on"} (REPL reset).`);
        return;
      }

      if (sub === "settle-delay") {
        const ms = parsePointerSettleMs(parts[1]);
        if (ms === undefined || parts.length !== 2) {
          reply("Usage: /cua settle-delay <0-1000> (integer milliseconds)", "warning");
          return;
        }
        await reloadWithConfig({ ...config, pointerSettleMs: ms });
        reply(`CUA pointerSettleMs set to ${ms} (REPL reset).`);
        return;
      }

      if (sub === "input-gap") {
        const flag = parts[1]?.toLowerCase();
        if (flag !== "on" && flag !== "off") {
          reply("Usage: /cua input-gap <on|off>", "warning");
          return;
        }
        await reloadWithConfig({ ...config, inputGapEnabled: flag === "on" });
        reply(`CUA inputGapEnabled set to ${flag === "on"} (REPL reset).`);
        return;
      }

      reply(
        "Usage: /cua [status | reset | consent <allow|prompt|allowlist> | system-input <on|off> | input-gap <on|off> | settle-delay <0-1000>]",
        "warning",
      );
    },
  });
}

export default function cuaDriverExtension(pi: ExtensionAPI): void {
  if (process.platform !== "win32") {
    return;
  }
  registerStandaloneCuaExtension(pi);
}
