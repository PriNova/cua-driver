import {
	admin,
	arr,
	bool,
	editor,
	int,
	method,
	obj,
	oneOf,
	opt,
	type Static,
	str,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { messages } from "./messages.ts";
import { cuaPlugin } from "./plugin.ts";

export const TOOLS = ["reference", "run", "reset"] as const;
const switches = toolSwitches(TOOLS, "Computer Use");
// Tools stay off by default; enable them explicitly at a session or workspace.
export const CuaTools = cuaPlugin.thing("tools", {
	...switches,
	seed: { name: "Computer Use", input: { disabled: [...TOOLS, "manage"] } },
});

export const Scope = oneOf("root", "pinned-window");
export const ConsentMode = oneOf("prompt", "allowlist", "allow");
export const Allowlist = arr(str({ min: 1, max: 4096 }), { max: 200 });
export const PointerSettleMs = int({ min: 0, max: 1000 });
const originalFields = {
	scope: Scope,
	consentMode: ConsentMode,
	allowlist: Allowlist,
	allowSystemInput: bool(),
	inputGapEnabled: bool(),
};
export const OriginalSettings = obj(originalFields);
export const Settings = obj({ ...originalFields, pointerSettleMs: PointerSettleMs });
export type Settings = Static<typeof Settings>;
export const SettingsChange = obj({
	pointerSettleMs: opt(PointerSettleMs),
	scope: opt(Scope),
	consentMode: opt(ConsentMode),
	allowlist: opt(Allowlist),
	allowSystemInput: opt(bool()),
	inputGapEnabled: opt(bool()),
});
export type SettingsChange = Static<typeof SettingsChange>;
export const DEFAULT_SETTINGS = {
	pointerSettleMs: 100,
	scope: "root",
	consentMode: "prompt",
	allowlist: [],
	allowSystemInput: true,
	inputGapEnabled: true,
} satisfies Settings;

// Separate kind from the tools so the v1 stored tool switches need no migration.
// One configuration per place (override); secrets never belong here.
export const CuaSettings = cuaPlugin.thing("settings", {
	version: 2,
	make: { atLeast: { people: editor, agents: admin } },
	override: true,
	state: {
		pointerSettleMs: PointerSettleMs,
		scope: Scope,
		consentMode: ConsentMode,
		allowlist: Allowlist,
		allowSystemInput: bool(),
		inputGapEnabled: bool(),
	},
	methods: { configure: method(SettingsChange, Settings) },
	ticks: {
		read: {
			label: messages.message("tickRead"),
			gives: ["scope", "consentMode", "allowlist", "allowSystemInput", "inputGapEnabled", "pointerSettleMs"],
			atLeast: viewer,
		},
		use: { label: messages.message("tickUse"), for: "agents", gives: ["read"], atLeast: viewer },
		edit: {
			label: messages.message("tickEdit"),
			gives: ["read", "configure"],
			atLeast: { people: editor, agents: admin },
		},
	},
	input: SettingsChange,
	seed: { name: "Computer Use configuration", input: DEFAULT_SETTINGS },
});

export const AppApproval = cuaPlugin.request("app-access", {
	version: 1,
	input: obj({ kind: str(), appName: str(), selector: str() }),
	answer: obj({ allow: bool() }),
	answeredBy: { atLeast: admin },
	notice: false,
	lasts: 120000,
	title: "Allow desktop application access?",
	describe: ({ appName, selector }) =>
		`Allow CUA to interact with ${appName}? Target: ${selector}. Applies until reset or the session worker stops.`,
	waiting: "Waiting for desktop access approval in Inbox",
});
