import { Badge } from "@/components/ui/badge";
import { ImageIcon, SlidersHorizontalIcon } from "@/components/icons";
import { BookOpenIcon, ConnectIcon, CopyIcon, SparklesIcon } from "@/components/icons";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { toast } from "@/components/ui/toast";
import { api, errorMessage, type Provider, type Settings } from "@/lib/api";
import { type SettingsTab, useStore } from "@/lib/store";
import { setTheme, type Theme, useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { LearnSettings } from "@/settings/learn";
import { SettingsSection } from "@/settings/section";
import { SkillsSettings } from "@/settings/skills";

const tabs: { id: SettingsTab; label: string; icon: React.ComponentType<{ filled?: boolean }> }[] = [
	{ id: "general", label: "General", icon: SlidersHorizontalIcon },
	{ id: "images", label: "Image generation", icon: ImageIcon },
	{ id: "skills", label: "Skills", icon: BookOpenIcon },
	{ id: "learn", label: "Learn design", icon: SparklesIcon },
	{ id: "connect", label: "Connect agents", icon: ConnectIcon },
];

const providers: Record<Provider, string> = { claude: "Claude Code", codex: "Codex", opencode: "opencode" };

const themes: Record<Theme, string> = { light: "Light", dark: "Dark", system: "System" };

const imageProviders: Record<Settings["imageProvider"], string> = { codex: "Codex CLI (your ChatGPT plan)", openAi: "OpenAI API key" };

async function update(patch: Partial<Settings>) {
	const settings = useStore.getState().settings;
	if (!settings) return;
	const next = { ...settings, ...patch };
	useStore.setState({ settings: next });
	await api.saveSettings(next).catch((error) => toast.add({ title: "Could not save settings", description: errorMessage(error), type: "error" }));
}

function GeneralSettings() {
	const settings = useStore((state) => state.settings);
	const theme = useTheme();
	const [clis, setClis] = useState<Record<Provider, string | null> | null>(null);

	useEffect(() => {
		api.agentStatus().then(setClis);
	}, []);

	if (!settings) return null;

	return (
		<SettingsSection title="General" description="Appearance and the CLI that designs on the canvas. It signs in with your own Claude or ChatGPT account.">
			<FieldGroup className="max-w-md">
				<Field>
					<FieldLabel htmlFor="your-name">Your name</FieldLabel>
					<Input
						id="your-name"
						defaultValue={settings.name}
						onBlur={(event) => {
							const name = event.target.value.trim();
							if (!name) event.target.value = settings.name;
							else if (name !== settings.name) update({ name });
						}}
					/>
					<FieldDescription>Shown to collaborators next to your cursor.</FieldDescription>
				</Field>
				<Field>
					<FieldLabel>Theme</FieldLabel>
					<ToggleGroup
						variant="outline"
						spacing={0}
						value={[theme]}
						onValueChange={(value) => value[0] && setTheme(value[0] as Theme)}
						className="w-full"
					>
						{Object.entries(themes).map(([id, label]) => (
							<ToggleGroupItem key={id} value={id} className="flex-1">
								{label}
							</ToggleGroupItem>
						))}
					</ToggleGroup>
				</Field>
				<Field>
					<FieldLabel>Agent</FieldLabel>
					<Select value={settings.provider} onValueChange={(provider) => update({ provider: provider as Provider })}>
						<SelectTrigger className="w-full">
							<SelectValue>{providers[settings.provider]}</SelectValue>
						</SelectTrigger>
						<SelectContent>
							{Object.entries(providers).map(([id, label]) => (
								<SelectItem key={id} value={id}>
									{label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					<FieldDescription className="break-all">{clis?.[settings.provider] ?? "CLI not found. Install it and sign in."}</FieldDescription>
				</Field>
				<Field>
					<FieldLabel htmlFor="claude-model">Claude model</FieldLabel>
					<Input
						id="claude-model"
						defaultValue={settings.claudeModel ?? ""}
						placeholder="CLI default"
						onBlur={(event) => update({ claudeModel: event.target.value || null })}
					/>
				</Field>
				<Field>
					<FieldLabel htmlFor="codex-model">Codex model</FieldLabel>
					<Input
						id="codex-model"
						defaultValue={settings.codexModel ?? ""}
						placeholder="CLI default"
						onBlur={(event) => update({ codexModel: event.target.value || null })}
					/>
				</Field>
			</FieldGroup>
		</SettingsSection>
	);
}

function ConnectSettings() {
	const [executable, setExecutable] = useState("");

	useEffect(() => {
		api.executable().then(setExecutable);
	}, []);

	const commands = [
		{ label: "Claude Code", command: `claude mcp add --scope user ui-designer -- "${executable}" --mcp` },
		{ label: "Codex", command: `codex mcp add ui-designer -- "${executable}" --mcp` },
	];

	return (
		<SettingsSection
			title="Connect agents"
			description="Let Claude Code or Codex in your own projects read and edit these designs: exact HTML and Tailwind, screenshots, measured styles and images, to reproduce them pixel-perfect. Keep UI Designer open while they work."
		>
			<FieldGroup>
				{commands.map((item) => (
					<Field key={item.label}>
						<FieldLabel>{item.label}</FieldLabel>
						<div className="flex items-start gap-2">
							<code className="min-w-0 flex-1 rounded-lg bg-muted px-3 py-2 font-mono text-xs break-all select-text">{item.command}</code>
							<Button
								variant="outline"
								size="icon-sm"
								aria-label={`Copy the ${item.label} command`}
								onClick={() => writeText(item.command).then(() => toast.add({ title: "Command copied", type: "success" }))}
							>
								<CopyIcon />
							</Button>
						</div>
					</Field>
				))}
				<FieldDescription>
					Run the command once in a terminal. Then ask your agent, for example: "Reproduce the Home frame of my UI Designer project in this codebase,
					pixel-perfect."
				</FieldDescription>
			</FieldGroup>
		</SettingsSection>
	);
}

function ImageSettings() {
	const provider = useStore((state) => state.settings?.imageProvider ?? "codex");
	const [hasKey, setHasKey] = useState(false);
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		api.hasSecret("openai").then(setHasKey);
	}, []);

	async function save(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSaving(true);
		try {
			await api.setSecret("openai", String(new FormData(event.currentTarget).get("key")));
			setHasKey(await api.hasSecret("openai"));
			toast.add({ title: "OpenAI key saved to the keychain", type: "success" });
		} catch (error) {
			toast.add({ title: "Could not save the key", description: errorMessage(error), type: "error" });
		} finally {
			setSaving(false);
		}
	}

	return (
		<SettingsSection title="Image generation" description="Used when the agent generates images, whichever agent is designing.">
			<FieldGroup className="max-w-md">
				<Field>
					<FieldLabel>Generate images with</FieldLabel>
					<Select value={provider} onValueChange={(imageProvider) => update({ imageProvider: imageProvider as Settings["imageProvider"] })}>
						<SelectTrigger className="w-full">
							<SelectValue>{imageProviders[provider]}</SelectValue>
						</SelectTrigger>
						<SelectContent>
							{Object.entries(imageProviders).map(([id, label]) => (
								<SelectItem key={id} value={id}>
									{label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					<FieldDescription>
						{provider === "codex"
							? "Runs the Codex CLI's built-in image generation with your ChatGPT sign-in. No API key needed."
							: "Calls gpt-image-1 with your own API key, billed to your OpenAI account."}
					</FieldDescription>
				</Field>
				{provider === "openAi" && (
					<form onSubmit={save} className="animate-in fade-in-0 duration-200">
						<Field>
							<FieldLabel htmlFor="openai-key">OpenAI API key</FieldLabel>
							<Input id="openai-key" name="key" type="password" placeholder={hasKey ? "Saved in the keychain" : "sk-…"} />
							<FieldDescription>Save an empty field to remove the key.</FieldDescription>
							<Button type="submit" variant="outline" size="sm" disabled={saving} className="w-fit">
								{saving && <Spinner />}
								Save key
							</Button>
						</Field>
					</form>
				)}
			</FieldGroup>
		</SettingsSection>
	);
}

export function SettingsDialog() {
	const open = useStore((state) => state.settingsOpen);
	const tab = useStore((state) => state.settingsTab);

	return (
		<Dialog open={open} onOpenChange={(settingsOpen) => useStore.setState({ settingsOpen })}>
			<DialogContent className="h-[min(48rem,calc(100dvh-4rem))] grid-cols-[260px_minmax(0,1fr)] gap-0 overflow-hidden p-0 sm:max-w-5xl">
				<nav className="flex flex-col gap-0.5 border-r px-4 pt-8">
					<div className="flex items-center gap-2 px-3 pb-4">
						<span className="text-[22px] font-semibold tracking-tight">Settings</span>
						{import.meta.env.DEV && <Badge variant="secondary">DEV</Badge>}
					</div>
					{tabs.map((item) => (
						<button
							key={item.id}
							type="button"
							onClick={() => useStore.setState({ settingsTab: item.id })}
							className={cn(
								"flex h-10 items-center gap-3 rounded-xl px-3 text-left text-[14px] text-foreground transition-colors duration-150 ease-out hover:bg-muted [&_svg]:size-[18px] [&_svg]:text-muted-foreground",
								tab === item.id && "bg-muted font-medium [&_svg]:text-foreground",
							)}
						>
							<item.icon filled={tab === item.id} />
							{item.label}
						</button>
					))}
				</nav>
				<div className="min-h-0 overflow-y-auto">
					<div key={tab} className="px-12 pt-10 pb-12 animate-in fade-in-0 slide-in-from-bottom-1 duration-200 ease-out">
						<div className="max-w-2xl">
							{tab === "general" && <GeneralSettings />}
							{tab === "connect" && <ConnectSettings />}
							{tab === "images" && <ImageSettings />}
							{tab === "skills" && <SkillsSettings />}
							{tab === "learn" && <LearnSettings />}
						</div>
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}
