import { agentTool, contribute, defineFacet, obj, str, withTicks } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import {
	againAll,
	againWhen,
	answered,
	defineTool,
	switchedTools,
	switchesTools,
	thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { CuaSettings, CuaTools, DEFAULT_SETTINGS, type Settings, TOOLS } from "./contract.ts";
import { Desktop, RunArgs, RunResult } from "./own.ts";
import { cuaPlugin } from "./plugin.ts";

export default defineFacet((host, self) => {
	contribute(host, cuaPlugin.id("desktop-held"), (part) => void part.get(Desktop, {}));
	let settings: Settings = { ...DEFAULT_SETTINGS, allowlist: [] };
	const configure = (context: Parameters<typeof chord>[1], next: Settings) =>
		chord(async (ctx) => (await ctx.get(Desktop, {})).configure({ settings: next }, ctx), context);

	thingHarness(self, CuaSettings, (things) => {
		const nearest = things.at(-1);
		const use = nearest === undefined ? undefined : withTicks(nearest.ref, "use");
		if (use === undefined) {
			settings = { ...DEFAULT_SETTINGS, allowlist: [] };
			return {
				effect: async (_h, context) => {
					await configure(context, settings);
				},
			};
		}
		const next: Settings = {
			scope: use.scope.value,
			consentMode: use.consentMode.value,
			allowlist: [...use.allowlist.value],
			allowSystemInput: use.allowSystemInput.value,
			pointerSettleMs: use.pointerSettleMs.value,
			inputGapEnabled: use.inputGapEnabled.value,
		};
		settings = next;
		return {
			again: againAll(
				againWhen([use.scope], (value) => value),
				againWhen([use.consentMode], (value) => value),
				againWhen([use.allowlist], (value) => JSON.stringify(value)),
				againWhen([use.allowSystemInput], (value) => value),
				againWhen([use.pointerSettleMs], (value) => value),
				againWhen([use.inputGapEnabled], (value) => value),
			),
			effect: async (_h, context) => {
				await configure(context, next);
			},
		};
	});

	switchedTools(self, CuaTools, [
		defineTool({
			name: agentTool(CuaTools.name, "reference"),
			description:
				"Read this before first use: Windows CUA API and capabilities for the active configuration. Controls This device only.",
			parameters: obj({}),
			structuredOutputSchema: str(),
			replay: "safe",
			execute: async (_args, _api, context) =>
				answered(await chord(async (ctx) => (await ctx.get(Desktop, {})).reference({ settings }, ctx), context)),
		}),
		defineTool({
			name: agentTool(CuaTools.name, "run"),
			description:
				"Execute persistent TypeScript/JavaScript with cua and inspect(). Read reference first. Inspect screenshots with image(result.images[n]). App approvals appear in Inbox; never retry an interrupted script blindly: earlier actions may have completed. Settings changes cancel and reset the runtime. Only the main conversation may operate the desktop.",
			parameters: RunArgs,
			structuredOutputSchema: RunResult,
			scope: "main",
			execute: async (args, _api, context) =>
				answered(await chord(async (ctx) => (await ctx.get(Desktop, {})).run({ ...args, settings }, ctx), context)),
		}),
		defineTool({
			name: agentTool(CuaTools.name, "reset"),
			description: "Clear this session's REPL variables, handles, and app consent. Reacquire handles afterward.",
			parameters: obj({}),
			structuredOutputSchema: str(),
			scope: "main",
			execute: async (_args, _api, context) =>
				answered(await chord(async (ctx) => (await ctx.get(Desktop, {})).reset({ settings }, ctx), context)),
		}),
	]);
	switchesTools(self, CuaTools, {
		description: "Windows computer use: persistent CUA automation on This device.",
		instructions:
			"Read reference before run. pressKey with at applies the configured pointer delay automatically; omit settleMs unless overriding. Approvals appear in Inbox. Never run calls in parallel. Render screenshots with image({ type: 'image', data, mimeType }).",
		names: TOOLS,
		seed: "Computer Use",
	});
});
