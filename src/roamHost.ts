import { join } from "node:path";
import { homedir } from "node:os";
import { CuaConsentGate, type CuaConsentPromptRequest } from "./consent.js";
import { createCuaDriverBackend } from "./cuaDriverBackend.js";
import { createCuaHostDispatcher } from "./facade.js";
import { buildCuaApiReference } from "./guidance.js";
import { CuaReplRuntime } from "./replRuntime.js";

import type { CuaExtensionConfig } from "./config.js";
import { cleanRoamSettings, DEFAULT_ROAM_SETTINGS, settingsKey } from "./roamSettings.js";
type Core = ReturnType<typeof createRoamCore>;

export type Prompt = (request: CuaConsentPromptRequest, signal?: AbortSignal) => Promise<boolean>;

/** Host-neutral Roam entrypoint. Loaded from dist so native modules and REPL paths are not bundled. */
export function createRoamCore(prompt: Prompt, settings: CuaExtensionConfig = { ...DEFAULT_ROAM_SETTINGS, allowlist: [] }) {
  const capturesDir = join(homedir(), ".config", "pi", "cua-captures");
  const dispatcher = createCuaHostDispatcher({
    backend: createCuaDriverBackend(capturesDir, undefined, { saveCaptures: false }),
    consent: new CuaConsentGate({ mode: settings.consentMode, allowlist: settings.allowlist, allowSystemInput: settings.allowSystemInput, promptUser: prompt }),
    config: { ...settings, capturesDir },
  });
  const runtime = new CuaReplRuntime(dispatcher);
  return {
    reference: () => buildCuaApiReference(dispatcher.getCapabilities()),
    run: (code: string, timeoutMs: number, signal?: AbortSignal) => runtime.runCode(code, { timeoutMs, signal, includeImages: true }),
    reset: async () => { await runtime.reset(); await dispatcher.reset?.(); },
    dispose: async () => { await runtime.dispose(); await dispatcher.dispose(); },
  };
}



/** A session's REPL and approvals. Configuration changes abort work and discard both. */
export class RoamSession {
  private core: Core | undefined;
  private key: string;
  private ready: Promise<void> = Promise.resolve();
  private active: AbortController | undefined;
  private closed = false;

  constructor(private readonly prompt: Prompt, private settings: CuaExtensionConfig,
    private readonly make: typeof createRoamCore = createRoamCore) {
    this.settings = cleanRoamSettings(settings);
    this.key = settingsKey(this.settings);
  }

  configure(settings: CuaExtensionConfig): Promise<void> {
    const next = cleanRoamSettings(settings);
    const key = settingsKey(next);
    if (this.key === key) return this.ready;
    this.settings = next;
    this.key = key;
    return this.reset();
  }

  reset(): Promise<void> {
    this.active?.abort(new Error("CUA settings changed or runtime reset. Reacquire handles before continuing."));
    const old = this.core;
    this.core = undefined;
    this.ready = this.ready.catch(() => {}).then(async () => { await old?.dispose(); });
    return this.ready;
  }

  private async current(): Promise<Core> {
    await this.ready;
    if (this.closed) throw new Error("CUA session is closed.");
    return this.core ??= this.make(this.prompt, { ...this.settings });
  }

  async reference(): Promise<string> {
    const core = await this.current();
    return core.reference();
  }

  async run(code: string, timeoutMs: number, signal?: AbortSignal) {
    const core = await this.current();
    if (this.active) throw new Error("CUA session is busy.");
    const controller = new AbortController();
    this.active = controller;
    try {
      return await core.run(code, timeoutMs, signal ? AbortSignal.any([signal, controller.signal]) : controller.signal);
    } finally { if (this.active === controller) this.active = undefined; }
  }

  async dispose(): Promise<void> {
    this.closed = true;
    await this.reset();
  }
}
