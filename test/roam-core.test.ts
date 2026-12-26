import assert from "node:assert/strict";
import { test } from "node:test";
import { createRoamCore, RoamSession } from "../src/roamCore.js";
import { DEFAULT_ROAM_SETTINGS, cleanRoamSettings } from "../src/roamSettings.js";

test("Roam core keeps independent REPLs and safe configuration without initializing desktop input", async () => {
 const first = createRoamCore(async () => false);
 const second = createRoamCore(async () => false);
 try {
  assert.match(first.reference(), /cua.getApp/);
  assert.equal((await first.run("const marker = 42; inspect(marker)", 10000)).ok, true);
  assert.deepEqual((await first.run("inspect(marker)", 10000)).textOutputs, ["42"]);
  assert.deepEqual((await second.run("inspect(typeof marker)", 10000)).textOutputs, ["undefined"]);
  const caps = await first.run("inspect(await cua.getCapabilities())", 10000);
  assert.equal(caps.ok, true);
  assert.match(caps.textOutputs.join(""), /inputGapEnabled: true/);
  assert.match(caps.textOutputs.join(""), /scope: \x27root\x27/);
 } finally { await first.dispose(); await second.dispose(); }
});

test("Roam applies all six settings, isolates sessions and resets on configuration changes", async () => {
 const base = { ...DEFAULT_ROAM_SETTINGS, allowlist: [] as string[] };
 const first = new RoamSession(async () => false, base);
 const second = new RoamSession(async () => false, base);
 try {
  await first.run("var retained = 1;", 10000);
  await second.run("var retained = 2;", 10000);
  assert.deepEqual((await second.run("inspect(retained)", 10000)).textOutputs, ["2"]);
  assert.deepEqual((await first.run("inspect(retained)", 10000)).textOutputs, ["1"]);
  await first.configure({ ...base, pointerSettleMs: 0 });
  assert.deepEqual((await first.run("inspect(typeof retained)", 10000)).textOutputs, ["undefined"]);
  assert.match((await first.run("inspect(await cua.getCapabilities())", 10000)).textOutputs.join(""), /pointerSettleMs: 0/);
  await first.configure({ scope: "pinned-window", consentMode: "allowlist", allowlist: ["App", "App", " app "], allowSystemInput: false, inputGapEnabled: false, pointerSettleMs: 30 });
  assert.deepEqual((await second.run("inspect(retained)", 10000)).textOutputs, ["2"]);
  const caps = (await first.run("inspect(await cua.getCapabilities())", 10000)).textOutputs.join("");
  assert.match(caps, /scope: \x27pinned-window\x27/);
  assert.match(caps, /allowSystemInput: false/);
  assert.match(caps, /pointerSettleMs: 30/);
  assert.match(caps, /inputGapEnabled: false/);
  assert.deepEqual((await first.run("inspect(typeof retained)", 10000)).textOutputs, ["undefined"]);
  const pending = first.run("await new Promise(() => {})", 10000);
  await new Promise(resolve => setTimeout(resolve, 100));
  const changing = first.configure(base).catch(() => {});
  await assert.rejects(pending);
  await changing;
  assert.deepEqual((await first.run("inspect(typeof retained)", 10000)).textOutputs, ["undefined"]);
 } finally { await first.dispose(); await second.dispose(); }
 assert.deepEqual(cleanRoamSettings({ ...base, allowlist: ["AUMID!App", "aumid!app", " AUMID!App "] }).allowlist, ["AUMID!App", "aumid!app"]);
});

test("Roam core aborts execution and can run again", async () => {
 const core = createRoamCore(async () => false);
 try {
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(), 200);
  await assert.rejects(core.run("await new Promise(() => {})", 10000, control.signal), { name: "AbortError" });
  clearTimeout(timer);
  assert.deepEqual((await core.run("inspect(7)", 10000)).textOutputs, ["7"]);
 } finally { await core.dispose(); }
});
