import { Stack } from "@earendil-works/elanor-react";
import type { ThingId } from "@earendil-works/pi-roam/v1";
import {
	ActionRow,
	ErrorLine,
	InputRow,
	type MakeProps,
	PickRow,
	RowHeading,
	RowList,
	RowNote,
	SwitchRow,
	type ThingSettingsProps,
	useAction,
	useMakeState,
	useMessageText,
	useOverriddenStart,
	useWatch,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { CuaSettings, DEFAULT_SETTINGS, type Settings, type SettingsChange } from "./contract.ts";
import { messages } from "./messages.ts";

const READ = ["scope", "consentMode", "allowlist", "allowSystemInput", "inputGapEnabled", "pointerSettleMs"] as const;
const SCOPES = [
	{ value: "root", key: "root" },
	{ value: "pinned-window", key: "pinned" },
] as const;
const CONSENT = [
	{ value: "prompt", key: "prompt" },
	{ value: "allowlist", key: "allowlistMode" },
	{ value: "allow", key: "allow" },
] as const;

function fresh(): Settings {
	return { ...DEFAULT_SETTINGS, allowlist: [] };
}

function entries(text: string): string[] {
	return text
		.split(/[\r\n,]+/)
		.map((s) => s.trim())
		.filter(Boolean);
}

function Controls({
	values,
	change,
	blocked,
	editing,
}: {
	readonly values: Settings;
	readonly change?: (patch: SettingsChange) => void;
	readonly blocked?: boolean;
	readonly editing?: boolean;
}) {
	const text = useMessageText();
	const [draft, setDraft] = useState("");
	const [delay, setDelay] = useState<string>();
	const current = String(values.pointerSettleMs);
	const valid = delay !== undefined && /^\d+$/.test(delay) && Number(delay) <= 1000;
	const applyDelay = () => {
		if (!valid) return;
		pick({ pointerSettleMs: Number(delay) });
		setDelay(undefined);
	};
	const off = change === undefined || blocked === true;
	const pick = (patch: SettingsChange) => {
		if (!off) change?.(patch);
	};
	const add = () => {
		const incoming = entries(draft);
		if (incoming.length === 0) return;
		const merged = [...new Set([...values.allowlist, ...incoming.map((s) => s.slice(0, 4096))])].slice(0, 200);
		pick({ allowlist: merged });
		setDraft("");
	};
	return (
		<Stack gap="xxSmall">
			<RowNote>{text(messages.message("configNote"))}</RowNote>
			<RowHeading>{text(messages.message("scope"))}</RowHeading>
			<RowList>
				<PickRow
					label={text(messages.message("scope"))}
					description={text(messages.message("scopeLine"))}
					options={SCOPES.map(({ value, key }) => ({ value, label: text(messages.message(key)) }))}
					value={values.scope}
					onPick={off ? undefined : (value) => pick({ scope: value })}
				/>
			</RowList>
			<RowHeading>{text(messages.message("consent"))}</RowHeading>
			<RowList>
				<PickRow
					label={text(messages.message("consent"))}
					description={text(messages.message("consentLine"))}
					options={CONSENT.map(({ value, key }) => ({ value, label: text(messages.message(key)) }))}
					value={values.consentMode}
					onPick={off ? undefined : (value) => pick({ consentMode: value })}
				/>
			</RowList>
			<RowHeading>{text(messages.message("allowlist"))}</RowHeading>
			<RowNote>{text(messages.message("allowlistLine"))}</RowNote>
			<RowList>
				{values.allowlist.length === 0 ? (
					<RowNote>{text(messages.message("emptyAllowlist"))}</RowNote>
				) : (
					values.allowlist.map((entry, index) => (
						<ActionRow
							key={entry}
							danger
							label={`${text(messages.message("remove"))}: ${entry}`}
							disabled={off}
							onChoose={
								off ? () => {} : () => pick({ allowlist: values.allowlist.filter((_, i) => i !== index) })
							}
						/>
					))
				)}
				{editing && !off ? (
					<>
						<InputRow
							label={text(messages.message("add"))}
							value={draft}
							placeholder={text(messages.message("allowlistPlaceholder"))}
							onChange={setDraft}
							onSubmit={add}
						/>
						<ActionRow
							label={text(messages.message("add"))}
							onChoose={add}
							disabled={draft.trim().length === 0}
						/>
					</>
				) : null}
			</RowList>
			<RowHeading>Desktop input</RowHeading>
			<RowList>
				<SwitchRow
					label={text(messages.message("input"))}
					description={text(messages.message("inputLine"))}
					checked={values.allowSystemInput}
					onChange={off ? undefined : (value) => pick({ allowSystemInput: value })}
				/>
				<SwitchRow
					label={text(messages.message("gap"))}
					description={text(messages.message("gapLine"))}
					checked={values.inputGapEnabled}
					onChange={off ? undefined : (value) => pick({ inputGapEnabled: value })}
				/>
				<RowNote>{text(messages.message("settleLine"))}</RowNote>
				{off ? (
					<RowNote>
						{text(messages.message("settle"))}: {current}
					</RowNote>
				) : (
					<>
						<InputRow
							label={text(messages.message("settle"))}
							value={delay ?? current}
							onChange={setDelay}
							onSubmit={applyDelay}
						/>
						<ActionRow
							label={text(messages.message("settleSave"))}
							onChoose={applyDelay}
							disabled={!valid || delay === current}
						/>
					</>
				)}
			</RowList>
		</Stack>
	);
}

export function CuaSettingsPanel({ held, readOnly }: ThingSettingsProps<typeof CuaSettings>) {
	const can = held.can.read;
	const scope = useWatch(can?.scope);
	const consentMode = useWatch(can?.consentMode);
	const allowlist = useWatch(can?.allowlist);
	const allowSystemInput = useWatch(can?.allowSystemInput);
	const pointerSettleMs = useWatch(can?.pointerSettleMs);
	const inputGapEnabled = useWatch(can?.inputGapEnabled);
	const action = useAction(held);
	const edit = readOnly ? undefined : held.can.edit;
	if (
		scope === undefined ||
		consentMode === undefined ||
		allowlist === undefined ||
		allowSystemInput === undefined ||
		pointerSettleMs === undefined ||
		inputGapEnabled === undefined
	)
		return null;
	const values: Settings = { scope, consentMode, allowlist, allowSystemInput, inputGapEnabled, pointerSettleMs };
	return (
		<Stack aria-busy={action.pending} gap="xxSmall">
			<Controls
				values={values}
				editing={edit !== undefined}
				change={
					edit === undefined
						? undefined
						: (patch) => {
								void action.run((ctx) => edit.configure(patch, ctx));
							}
				}
			/>
			<ErrorLine text={action.error} />
		</Stack>
	);
}

function MakeForm(props: MakeProps<SettingsChange> & { readonly start: Settings }) {
	const { start, ...rest } = props;
	return <Draft {...rest} start={start} />;
}

function Draft({ blocked, onState, prefill, start }: MakeProps<SettingsChange> & { readonly start: Settings }) {
	const [values, setValues] = useState<Settings>(() => ({
		...start,
		...prefill,
		allowlist: [...(prefill?.allowlist ?? start.allowlist)],
	}));
	useMakeState(onState, () => ({ kind: "ready", input: values }), [values]);
	return (
		<Controls
			values={values}
			blocked={blocked}
			editing
			change={(patch) => setValues((current) => ({ ...current, ...patch }))}
		/>
	);
}

export function CuaSettingsMake({ overrides, ...props }: MakeProps<SettingsChange>) {
	return overrides === undefined ? (
		<MakeForm {...props} start={fresh()} />
	) : (
		<FromThing {...props} thing={overrides} />
	);
}

function FromThing(props: MakeProps<SettingsChange> & { readonly thing: ThingId }) {
	const { thing, ...rest } = props;
	const { start } = useOverriddenStart(
		CuaSettings,
		rest.workspace,
		thing,
		READ,
		(data) => ({
			scope: data.scope,
			consentMode: data.consentMode,
			allowlist: [...data.allowlist],
			allowSystemInput: data.allowSystemInput,
			inputGapEnabled: data.inputGapEnabled,
			pointerSettleMs: data.pointerSettleMs,
		}),
		fresh(),
	);
	return start === undefined ? null : <MakeForm {...rest} start={start} />;
}

export function CuaSettingsPage(props: ThingSettingsProps<typeof CuaSettings>) {
	return <CuaSettingsPanel {...props} />;
}
