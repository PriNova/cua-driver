import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { kindServer, within } from "@earendil-works/pi-roam/v1/testing";
import { CuaTools, CuaSettings, TOOLS, AppApproval, DEFAULT_SETTINGS } from "../contract.ts";
import { cuaPlugin } from "../plugin.ts";
import server from "../server.ts";

test("Computer Use defaults off and protects approvals and configuration", () => {
 assert.deepEqual(CuaTools.info.seed?.input, { disabled: [...TOOLS, "manage"] });
 assert.deepEqual(CuaSettings.info.seed?.input, DEFAULT_SETTINGS);
 assert.equal(CuaSettings.info.override, true);
 assert.equal(AppApproval.atLeast, "admin");
 assert.equal(AppApproval.notice, false);
});

test("Computer Use switches persist and viewers cannot enable tools", async () => {
 const k = await kindServer({ name: cuaPlugin.name, root: fileURLToPath(new URL("../", import.meta.url)), server }, CuaTools, context);
 try {
  const person = await k.person("Tester");
  const thing = await k.thingIn(k.pi, "Computer Use", { disabled: [...TOOLS, "manage"] });
  await k.role(k.pi, thing, { kind: "person", person: person.person }, "editor");
  await k.holding(person, k.pi, thing, async (ref, ctx) => {
   assert.deepEqual(await ref.switchTool!({ tool: "run", on: true }, ctx), ["reference", "reset", "manage"]);
   await until(ref.disabled!, value => !value.includes("run"), within("enabled", ctx));
  });
  await k.role(k.pi, thing, { kind: "person", person: person.person }, "viewer");
  await k.holding(person, k.pi, thing, async (ref) => { assert.equal(ref.switchTool, undefined); });
 } finally { await k.close(); }
});

test("Computer Use configuration configures fields independently and preserves case-sensitive allowlist entries", async () => {
 const k = await kindServer({ name: cuaPlugin.name, root: fileURLToPath(new URL("../", import.meta.url)), server }, CuaSettings, context);
 try {
  const person = await k.person("Tester");
  const thing = await k.thingIn(k.pi, "Computer Use configuration", {});
  await k.role(k.pi, thing, { kind: "person", person: person.person }, "editor");
  await k.holding(person, k.pi, thing, async (ref, ctx) => {
   const all = { scope: "pinned-window" as const, consentMode: "allowlist" as const, allowlist: [" AUMID!App ", "AUMID!App", "aumid!app"], allowSystemInput: false, inputGapEnabled: false, pointerSettleMs: 25 };
   assert.deepEqual(await ref.configure!(all, ctx), { ...all, allowlist: ["AUMID!App", "aumid!app"] });
   await until(ref.scope!, value => value === "pinned-window", within("scope", ctx));
   assert.deepEqual(await ref.configure!({ allowSystemInput: true }, ctx), { ...all, allowlist: ["AUMID!App", "aumid!app"], allowSystemInput: true });
  });
  await k.role(k.pi, thing, { kind: "person", person: person.person }, "viewer");
  await k.holding(person, k.pi, thing, async (ref) => { assert.equal(ref.configure, undefined); });
 } finally { await k.close(); }
});
