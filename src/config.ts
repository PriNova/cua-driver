import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { DEFAULT_POINTER_SETTLE_MS, type CuaConsentMode, type CuaScopeMode } from "./types.js";

export interface CuaExtensionConfig {
  scope: CuaScopeMode;
  consentMode: CuaConsentMode;
  allowlist: string[];
  allowSystemInput: boolean;
  inputGapEnabled: boolean;
  pointerSettleMs: number;
}

export const DEFAULT_CUA_CONFIG: Readonly<CuaExtensionConfig> = Object.freeze({
  scope: "root",
  consentMode: "allow",
  allowlist: [],
  allowSystemInput: true,
  inputGapEnabled: true,
  pointerSettleMs: DEFAULT_POINTER_SETTLE_MS,
});

export function parsePointerSettleMs(value: unknown): number | undefined {
  const ms = typeof value === "string" && /^\d+$/.test(value.trim()) ? Number(value) : value;
  return typeof ms === "number" && Number.isInteger(ms) && ms >= 0 && ms <= 1000 ? ms : undefined;
}

export function cloneDefaultCuaConfig(): CuaExtensionConfig {
  return { ...DEFAULT_CUA_CONFIG, allowlist: [] };
}

export function resolveCuaConfigPath(): string {
  const override = process.env.PI_CUA_CONFIG_PATH?.trim();
  if (override) return override;
  const agentDir = process.env.PI_CODING_AGENT_DIR?.trim() || join(homedir(), ".pi", "agent");
  return join(agentDir, "cua-driver.json");
}

export function normalizeAllowlist(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

function parseBoolEnv(raw: string | undefined): boolean | undefined {
  if (raw === undefined) return undefined;
  const lower = raw.trim().toLowerCase();
  if (lower === "1" || lower === "true" || lower === "yes" || lower === "on") return true;
  if (lower === "0" || lower === "false" || lower === "no" || lower === "off") return false;
  return undefined;
}

export function validateCuaConfig(
  raw: unknown,
): { ok: true; value: CuaExtensionConfig } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "CUA config must be a JSON object." };
  }
  const obj = raw as Record<string, unknown>;
  const scope = obj.scope ?? DEFAULT_CUA_CONFIG.scope;
  const consentMode = obj.consentMode ?? DEFAULT_CUA_CONFIG.consentMode;
  const allowlist = obj.allowlist ?? DEFAULT_CUA_CONFIG.allowlist;
  const allowSystemInput = obj.allowSystemInput ?? DEFAULT_CUA_CONFIG.allowSystemInput;
  const inputGapEnabled = obj.inputGapEnabled ?? DEFAULT_CUA_CONFIG.inputGapEnabled;

  if (scope !== "root" && scope !== "pinned-window") {
    return { ok: false, error: "scope must be 'root' or 'pinned-window'" };
  }
  if (consentMode !== "prompt" && consentMode !== "allowlist" && consentMode !== "allow") {
    return { ok: false, error: "consentMode must be 'prompt', 'allowlist', or 'allow'" };
  }
  if (!Array.isArray(allowlist) || allowlist.some((item) => typeof item !== "string")) {
    return { ok: false, error: "allowlist must be an array of strings" };
  }
  if (typeof allowSystemInput !== "boolean") {
    return { ok: false, error: "allowSystemInput must be a boolean" };
  }
  if (typeof inputGapEnabled !== "boolean") {
    return { ok: false, error: "inputGapEnabled must be a boolean" };
  }

  return {
    ok: true,
    value: {
      scope,
      consentMode,
      allowlist: normalizeAllowlist(allowlist),
      allowSystemInput,
      inputGapEnabled,
      pointerSettleMs: parsePointerSettleMs(obj.pointerSettleMs) ?? DEFAULT_POINTER_SETTLE_MS,
    },
  };
}

export function loadCuaConfig(
  filePath: string = resolveCuaConfigPath(),
  env: NodeJS.ProcessEnv = process.env,
): CuaExtensionConfig {
  let base = cloneDefaultCuaConfig();
  try {
    const raw = readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    const validated = validateCuaConfig(parsed);
    if (validated.ok) {
      base = validated.value;
    }
  } catch {
    // Missing or unreadable config falls back to defaults.
  }

  const envConsent = env.PI_CUA_CONSENT?.trim();
  if (envConsent === "allow" || envConsent === "prompt" || envConsent === "allowlist") {
    base.consentMode = envConsent;
  }

  if (env.PI_CUA_ALLOWLIST !== undefined) {
    base.allowlist = normalizeAllowlist(env.PI_CUA_ALLOWLIST.split(","));
  }

  const envSystemInput = parseBoolEnv(env.PI_CUA_SYSTEM_INPUT);
  if (envSystemInput !== undefined) {
    base.allowSystemInput = envSystemInput;
  }

  const envInputGap = parseBoolEnv(env.PI_CUA_INPUT_GAP);
  if (envInputGap !== undefined) {
    base.inputGapEnabled = envInputGap;
  }

  base.pointerSettleMs = parsePointerSettleMs(env.PI_CUA_POINTER_SETTLE_MS) ?? base.pointerSettleMs;
  return base;
}

export function saveCuaConfig(
  config: CuaExtensionConfig,
  filePath: string = resolveCuaConfigPath(),
): void {
  const normalized: CuaExtensionConfig = {
    scope: config.scope,
    consentMode: config.consentMode,
    allowlist: normalizeAllowlist(config.allowlist),
    allowSystemInput: config.allowSystemInput,
    inputGapEnabled: config.inputGapEnabled,
    pointerSettleMs: config.pointerSettleMs,
  };
  const tempPath = `${filePath}.${randomUUID()}.tmp`;
  try {
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(tempPath, `${JSON.stringify(normalized, null, 2)}\n`, "utf8");
    renameSync(tempPath, filePath);
  } finally {
    try {
      rmSync(tempPath, { force: true });
    } catch {
      // best-effort temp cleanup
    }
  }
}
