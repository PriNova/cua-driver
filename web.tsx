import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CheckRow, DescriptionIcon, requestForm, thingPage } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { AppApproval, CuaSettings, CuaTools, TOOLS } from "./contract.ts";
import { CuaSettingsMake, CuaSettingsPanel } from "./cua-settings.tsx";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	requestForm(self, AppApproval);
	switchesPage(self, CuaTools, {
		makeRow: CheckRow,
		title: messages.message("title"),
		icon: DescriptionIcon,
		switches: TOOLS,
		note: messages.message("note"),
		hiddenLine: messages.message("hidden"),
		labels: {
			reference: { label: messages.message("reference") },
			run: { label: messages.message("run") },
			reset: { label: messages.message("reset") },
		},
	});
	thingPage(self, CuaSettings, {
		title: messages.message("settingsTitle"),
		icon: DescriptionIcon,
		views: [],
		configuration: true,
		hiddenLine: messages.message("hidden"),
		make: { component: CuaSettingsMake },
		settings: { component: CuaSettingsPanel },
	});
});
