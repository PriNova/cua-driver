import { createRequire } from "node:module";
import { pluginFile } from "@earendil-works/chord/plugins";
import {
	allow,
	type Ctx,
	constant,
	defineFacet,
	deny,
	forbidden,
	type PiRoamPrincipal,
	until,
} from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import {
	RequestOutcomeOf,
	raiseAsServer,
	serveRequestTypes,
	Things,
	thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { agentsHoldWork } from "@earendil-works/pi-roam/v1/server/control";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import {
	AppApproval,
	CuaSettings,
	CuaTools,
	DEFAULT_SETTINGS,
	OriginalSettings,
	PointerSettleMs,
	type Settings,
	TOOLS,
} from "./contract.ts";
import type { RoamSession } from "./dist/roamHost.js";
import { Desktop } from "./own.ts";
import { cuaPlugin } from "./plugin.ts";

const Switches = cuaPlugin.thingValue(CuaTools, "switches", switchesValue(TOOLS));
// Preserve the v1 options document exactly; existing places get the new value via empty.
const { pointerSettleMs: defaultDelay, ...originalDefaults } = DEFAULT_SETTINGS;
const Delay = cuaPlugin.thingValue(CuaSettings, "pointer-settle-ms", {
	version: 1,
	schema: PointerSettleMs,
	empty: defaultDelay,
});
const Options = cuaPlugin.thingValue(CuaSettings, "options", {
	version: 1,
	schema: OriginalSettings,
	empty: originalDefaults,
});
// One foreground desktop per Roam server process, even with several session workers.
let busy = false;
type ConsentPrompt = (
	input: { kind: string; appName: string; selector: string },
	signal?: AbortSignal,
) => Promise<boolean>;

function clean(value: Omit<Settings, "pointerSettleMs">) {
	return { ...value, allowlist: [...new Set(value.allowlist.map((s) => s.trim()).filter(Boolean))] };
}

export default defineFacet((host, facet) => {
	serveToolSwitches(host, CuaTools, TOOLS, Switches);
	serveRequestTypes(facet, [AppApproval]);
	thingServer(host, CuaSettings, {
		values: [Options, Delay],
		implement: ({ thing, self }) => {
			const value = Options.at(self, thing);
			const delay = Delay.at(self, thing);
			return {
				scope: () => self.derive([value.value], ([s]) => s.scope),
				consentMode: () => self.derive([value.value], ([s]) => s.consentMode),
				allowlist: () => self.derive([value.value], ([s]) => s.allowlist),
				allowSystemInput: () => self.derive([value.value], ([s]) => s.allowSystemInput),
				pointerSettleMs: () => delay.value,
				inputGapEnabled: () => self.derive([value.value], ([s]) => s.inputGapEnabled),
				configure: async (change, ctx) => {
					const { pointerSettleMs, ...options } = change;
					if (Object.keys(options).length) await value.update((current) => clean({ ...current, ...options }), ctx);
					if (pointerSettleMs !== undefined) await delay.update(() => pointerSettleMs, ctx);
					return { ...value.value.value, pointerSettleMs: delay.value.value };
				},
			};
		},
		making: async ({ thing, input }, ctx) => {
			const { pointerSettleMs, ...options } = input;
			await Options.start(thing, clean({ ...originalDefaults, allowlist: [], ...options }), ctx);
			if (pointerSettleMs !== undefined) await Delay.start(thing, pointerSettleMs, ctx);
		},
	});
	host.serve(
		Desktop,
		(_params, _principal, { session }, self) => {
			let active: Ctx<PiRoamPrincipal> | undefined;
			const prompt: ConsentPrompt = async (input, signal) => {
				const ctx = active;
				if (!ctx || signal?.aborted) return false;
				const things = await ctx.get(Things, {});
				const raised = await raiseAsServer(
					things,
					AppApproval,
					{
						workspace: session,
						input: { ...input },
						why: "The CUA runtime requests access to this Windows application.",
						by: { kind: "plugin", plugin: cuaPlugin.name },
					},
					ctx,
				);
				const outcome = await ctx.get(RequestOutcomeOf, { request: raised.request });
				const result = await until(outcome.outcome, (value) => value.kind !== "open", ctx);
				if (signal?.aborted || result.kind !== "resolved") return false;
				const answer = result.result;
				return typeof answer === "object" && answer !== null && "allow" in answer && answer.allow === true;
			};
			// Compiled core keeps native dependencies and REPL worker paths outside the facet bundle.
			const runtime = self.open(
				async () => {
					const require = createRequire(pluginFile("package.json"));
					const module: {
						RoamSession: new (prompt: ConsentPrompt, settings: Settings) => RoamSession;
					} = require("./dist/roamHost.js");
					return new module.RoamSession(prompt, { ...DEFAULT_SETTINGS, allowlist: [] });
				},
				(value) => value.dispose(),
			);
			async function check(ctx: Ctx<PiRoamPrincipal>) {
				if (process.platform !== "win32") throw forbidden("Computer Use requires a Windows Roam server.");
				if (!(await agentsHoldWork(session, ctx))) throw forbidden("Computer Use requires Work on This device.");
				ctx.abortSignal?.throwIfAborted();
			}
			return {
				configure: async ({ settings }, ctx) => {
					await check(ctx);
					await runtime.value.configure(settings);
					return "configured";
				},
				reference: async ({ settings }, ctx) => {
					await check(ctx);
					await runtime.value.configure(settings);
					const intro = `# Roam adapter\n\nUse prinova__cua__tools__run and prinova__cua__tools__reset. App approvals appear in Inbox. CLI commands and configuration files do not configure this adapter.\nActive configuration: ${JSON.stringify(settings)}.\n\n`;
					return (
						intro +
						(await runtime.value.reference())
							.replaceAll("cua_run_code", "prinova__cua__tools__run")
							.replaceAll("cua_reset", "prinova__cua__tools__reset")
					);
				},
				run: async ({ settings, ...args }, ctx) => {
					await check(ctx);
					await runtime.value.configure(settings);
					if (busy) throw forbidden("The desktop is busy with another CUA call. Wait for it to finish.");
					busy = true;
					active = ctx;
					try {
						const result = await runtime.value.run(args.code, args.timeoutMs ?? 120000, ctx.abortSignal);
						return { ...result, images: result.images.map(({ data, mimeType }) => ({ data, mimeType })) };
					} finally {
						active = undefined;
						busy = false;
					}
				},
				reset: async ({ settings }, ctx) => {
					await check(ctx);
					await runtime.value.configure(settings);
					if (busy) throw forbidden("The desktop is busy. Stop or finish the active call before reset.");
					busy = true;
					try {
						await runtime.value.reset();
						return "CUA reset: variables, handles, and approvals cleared.";
					} finally {
						busy = false;
					}
				},
			};
		},
		{
			admit: (_params, principal) =>
				constant(
					principal.kind === "worker"
						? allow({ session: principal.session })
						: deny("CUA is available only to session workers."),
				),
		},
	);
});
