import { DEFAULT_POINTER_SETTLE_MS } from "./types.js";
import type { CuaExtensionConfig } from "./config.js";

export const DEFAULT_ROAM_SETTINGS: Readonly<CuaExtensionConfig> = Object.freeze({
  scope: "root", consentMode: "prompt", allowlist: [], allowSystemInput: true, inputGapEnabled: true, pointerSettleMs: DEFAULT_POINTER_SETTLE_MS,
});

/** Preserve case-sensitive AUMIDs; remove blank and identical entries only. */
export function cleanRoamSettings(value: CuaExtensionConfig): CuaExtensionConfig {
  return { ...value, allowlist: [...new Set(value.allowlist.map(s => s.trim()).filter(Boolean))] };
}

export function settingsKey(value: CuaExtensionConfig): string {
 const clean = cleanRoamSettings(value);
 return JSON.stringify([clean.scope, clean.consentMode, clean.allowlist, clean.allowSystemInput, clean.inputGapEnabled, clean.pointerSettleMs]);
}
