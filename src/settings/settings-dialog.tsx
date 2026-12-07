import { Badge } from "@/components/ui/badge";
import { ImageIcon, SlidersHorizontalIcon } from "@/components/icons";
import { AgentIcon, BookOpenIcon, ConnectIcon, CopyIcon, SparklesIcon } from "@/components/icons";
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
import { ProvidersSettings } from "@/settings/providers";
import { SettingsSection } from "@/settings/section";
import { SkillsSettings } from "@/settings/skills";
import { ServersSettings } from "@/settings/servers";
import { ServerIcon } from "lucide-react";
import { version } from "../../package.json";
import { relaunch } from "@tauri-apps/plugin-process";
import { languageChoice, t } from "@/lib/i18n";

const tabs: { id: SettingsTab; label: string; icon: React.ComponentType<{ filled?: boolean }> }[] = [
	{ id: "general", label: t("General"), icon: SlidersHorizontalIcon },
	{ id: "providers", label: t("Providers"), icon: AgentIcon },
	{ id: "servers", label: t("MCP servers"), icon: () => <ServerIcon /> },
	{ id: "images", label: t("Image generation"), icon: ImageIcon },
	{ id: "skills", label: t("Skills"), icon: BookOpenIcon },
	{ id: "learn", label: t("Learn design"), icon: SparklesIcon },
	{ id: "connect", label: t("Connect agents"), icon: ConnectIcon },
];

const themes: Record<Theme, string> = { light: t("Light"), dark: t("Dark"), system: t("System") };

const languages: Record<string, string> = { system: t("System"), en: "English", fr: "Français" };

const imageProviders: Record<Settings["imageProvider"], string> = { codex: t("Codex CLI (your ChatGPT plan)"), openAi: t("OpenAI API key") };

async function update(patch: Partial<Settings>) {
	const settings = useStore.getState().settings;
	if (!settings) return;
	const next = { ...settings, ...patch };
	useStore.setState({ settings: next });
	await api.saveSettings(next).catch((error) => toast.add({ title: t("Could not save settings"), description: errorMessage(error), type: "error" }));
}

function GeneralSettings() {
	const settings = useStore((state) => state.settings);
	const theme = useTheme();
	const [choice, setChoice] = useState(languageChoice ?? "system");
	if (!settings) return null;

	return (
		<SettingsSection title={t("General")} description={t("Your name and the appearance of the app.")}>
			<FieldGroup className="max-w-md">
				<Field>
					<FieldLabel htmlFor="your-name">{t("Your name")}</FieldLabel>
					<Input
						id="your-name"
						defaultValue={settings.name}
						onBlur={(event) => {
							const name = event.target.value.trim();
							if (!name) event.target.value = settings.name;
							else if (name !== settings.name) update({ name });
						}}
					/>
					<FieldDescription>{t("Shown to collaborators next to your cursor.")}</FieldDescription>
				</Field>
				<Field>
					<FieldLabel>{t("Theme")}</FieldLabel>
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
					<FieldLabel>{t("Language")}</FieldLabel>
					<Select
						value={choice}
						onValueChange={(value) => {
							if (!value || value === choice) return;
							try {
								if (value === "system") localStorage.removeItem("language");
								else localStorage.setItem("language", String(value));
							} catch {
								return;
							}
							setChoice(String(value));
							update({ language: value === "system" ? null : String(value) });
							toast.add({
								title: t("Restart Esquo to change the language"),
								timeout: 0,
								actionProps: { children: t("Restart"), onClick: () => relaunch() },
							});
						}}
					>
						<SelectTrigger className="w-full">
							<SelectValue>{languages[choice]}</SelectValue>
						</SelectTrigger>
						<SelectContent>
							{Object.entries(languages).map(([id, label]) => (
								<SelectItem key={id} value={id}>
									{label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					<FieldDescription>{t("System follows your computer's language, with English when it is not available.")}</FieldDescription>
				</Field>
			</FieldGroup>
		</SettingsSection>
	);
}

function ConnectSettings() {
	const [executable, setExecutable] = useState("");
	const [connecting, setConnecting] = useState<Provider | null>(null);

	useEffect(() => {
		api.executable().then(setExecutable);
	}, []);

	const separator = navigator.userAgent.includes("Windows") ? '"--"' : "--";
	const agents: { id: Provider; label: string; command: string }[] = [
		{ id: "claude", label: "Claude Code", command: `claude mcp add --scope user esquo ${separator} "${executable}" --mcp` },
		{ id: "codex", label: "Codex", command: `codex mcp add esquo ${separator} "${executable}" --mcp` },
	];

	async function connect(agent: (typeof agents)[number]) {
		setConnecting(agent.id);
		try {
			await api.connectAgent(agent.id);
			toast.add({ title: t("Esquo added to {agent}", { agent: agent.label }), description: t("Restart running sessions to load it."), type: "success" });
		} catch (error) {
			toast.add({ title: t("Could not add Esquo to {agent}", { agent: agent.label }), description: errorMessage(error), type: "error" });
		} finally {
			setConnecting(null);
		}
	}

	return (
		<SettingsSection
			title={t("Connect agents")}
			description={t(
				"Let Claude Code or Codex in your own projects read and edit these designs: exact HTML and Tailwind, screenshots, measured styles and images, to reproduce them pixel-perfect. Keep Esquo open while they work.",
			)}
		>
			<FieldGroup>
				{agents.map((agent) => (
					<Field key={agent.id}>
						<div className="flex items-center justify-between gap-2">
							<FieldLabel>{agent.label}</FieldLabel>
							<Button variant="outline" size="sm" disabled={connecting !== null} onClick={() => connect(agent)}>
								{connecting === agent.id && <Spinner />}
								{t("Add to {agent}", { agent: agent.label })}
							</Button>
						</div>
						<div className="flex items-start gap-2">
							<code className="min-w-0 flex-1 rounded-lg bg-muted px-3 py-2 font-mono text-xs text-muted-foreground break-all select-text">
								{agent.command}
							</code>
							<Button
								variant="ghost"
								size="icon-sm"
								aria-label={t("Copy the {agent} command", { agent: agent.label })}
								onClick={() => writeText(agent.command).then(() => toast.add({ title: t("Command copied"), type: "success" }))}
							>
								<CopyIcon />
							</Button>
						</div>
					</Field>
				))}
				<FieldDescription>
					{t(
						'Add Esquo in one click, or run the command yourself in a terminal. Then ask your agent, for example: "Reproduce the Home frame of my Esquo project in this codebase, pixel-perfect."',
					)}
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
			toast.add({ title: t("OpenAI key saved to the keychain"), type: "success" });
		} catch (error) {
			toast.add({ title: t("Could not save the key"), description: errorMessage(error), type: "error" });
		} finally {
			setSaving(false);
		}
	}

	return (
		<SettingsSection title={t("Image generation")} description={t("Used when the agent generates images, whichever agent is designing.")}>
			<FieldGroup className="max-w-md">
				<Field>
					<FieldLabel>{t("Generate images with")}</FieldLabel>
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
							? t("Runs the Codex CLI's built-in image generation with your ChatGPT sign-in. No API key needed.")
							: t("Calls gpt-image-1 with your own API key, billed to your OpenAI account.")}
					</FieldDescription>
				</Field>
				{provider === "openAi" && (
					<form onSubmit={save} className="animate-in fade-in-0 duration-200">
						<Field>
							<FieldLabel htmlFor="openai-key">{t("OpenAI API key")}</FieldLabel>
							<Input id="openai-key" name="key" type="password" placeholder={hasKey ? t("Saved in the keychain") : "sk-…"} />
							<FieldDescription>{t("Save an empty field to remove the key.")}</FieldDescription>
							<Button type="submit" variant="outline" size="sm" disabled={saving} className="w-fit">
								{saving && <Spinner />}
								{t("Save key")}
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
						<span className="text-[22px] font-semibold tracking-tight">{t("Settings")}</span>
						<Badge variant="secondary">v{version}</Badge>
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
							{tab === "providers" && <ProvidersSettings />}
							{tab === "servers" && <ServersSettings />}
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
