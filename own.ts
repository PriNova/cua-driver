import { arr, bool, int, method, obj, opt, Server, SessionId, str } from "@earendil-works/pi-roam/v1";
import { Settings } from "./contract.ts";
import { cuaPlugin } from "./plugin.ts";
export const RUN_PARAMS = {
	code: str({ min: 1, max: 100000 }),
	description: str({ min: 1, max: 400 }),
	timeoutMs: opt(int({ min: 1000, max: 600000 })),
};
export const RunArgs = obj(RUN_PARAMS);
export const RunRpcArgs = obj({ ...RUN_PARAMS, settings: Settings });
export const RunResult = obj({
	ok: bool(),
	textOutputs: arr(str()),
	images: arr(obj({ data: str(), mimeType: str() })),
	error: opt(str()),
	timedOut: opt(bool()),
	truncatedText: bool(),
	droppedImages: int(),
	suppressedImages: opt(int()),
});
export const Desktop = cuaPlugin.remote("configured-desktop", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ session: SessionId }),
	state: {},
	methods: {
		configure: method(obj({ settings: Settings }), str()),
		reference: method(obj({ settings: Settings }), str()),
		run: method(RunRpcArgs, RunResult),
		reset: method(obj({ settings: Settings }), str()),
	},
});
