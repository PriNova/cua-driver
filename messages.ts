import { cuaPlugin } from "./plugin.ts";
export const messages = cuaPlugin.messages({
	en: {
		title: "Computer Use",
		settingsTitle: "Computer Use configuration",
		note: "Agents control this Windows desktop, not remote session machines. Enable only in trusted sessions. Sensitive apps always need an Admin approval in Inbox. Changing configuration clears this session's REPL variables, handles and approvals.",
		hidden: "Computer use is disabled here.",
		reference: "Read the CUA API",
		run: "Run desktop automation",
		reset: "Reset the CUA runtime",
		configNote:
			"These options apply to this place and below. Override here to change them for a workspace or session. Changing any option resets conversation runtimes and cached approvals; scripts already running are stopped.",
		scope: "Scope",
		scopeLine:
			"Root controls the full desktop. Pinned-window cannot pin a target in this page and refuses access until a target is configured.",
		root: "Full desktop (root)",
		pinned: "Pinned window (requires a pinned target)",
		consent: "Application consent",
		consentLine:
			"Prompt asks an Admin for each app. Allowlist permits listed apps only. Allow permits other apps; sensitive apps and the Run dialog still ask.",
		prompt: "Prompt for each app",
		allowlistMode: "Allow only listed apps",
		allow: "Allow apps (sensitive apps still ask)",
		allowlist: "App allowlist",
		allowlistLine:
			"Exact app names, executable names, paths, or AUMIDs. Matching follows the CLI's allowlist rules. Enter entries separated by commas.",
		input: "Foreground system input",
		inputLine: "Allow real keyboard and mouse input. Off restricts automation to background operations.",
		settle: "Pointer settling delay (ms)",
		settleSave: "Apply pointer delay",
		settleLine: "Wait before a key at a pointer position. Use 0–1000 ms; 0 skips the wait.",
		gap: "Pause while you use the desktop",
		gapLine: "Blocks foreground input while you are actively moving the mouse or typing.",
		add: "Add allowlist entries",
		remove: "Remove from allowlist",
		emptyAllowlist: "No allowlisted apps. In allowlist mode, app access is refused.",
		allowlistPlaceholder: "One app per line, or comma-separated",
		tickRead: "Read Computer Use configuration",
		tickUse: "Use Computer Use configuration",
		tickEdit: "Edit Computer Use configuration",
	},
});
