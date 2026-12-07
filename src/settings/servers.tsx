import { useEffect, useState } from "react";
import { LoaderIcon, PlusIcon, Trash2Icon } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { api, errorMessage, type McpServer } from "@/lib/api";
import { useStore } from "@/lib/store";
import { SettingsSection } from "@/settings/section";
import { t } from "@/lib/i18n";

const sources: Record<McpServer["sources"][number], string> = { claude: "Claude Code", codex: "Codex", opencode: "opencode", custom: t("Added") };

export function ServersSettings() {
	const [servers, setServers] = useState<McpServer[] | null>(null);
	const [adding, setAdding] = useState(false);
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		api.listMcpServers()
			.then(setServers)
			.catch((error) => {
				setServers([]);
				toast.add({ title: t("Could not read the MCP servers"), description: errorMessage(error), type: "error" });
			});
	}, []);

	async function toggle(server: McpServer, enabled: boolean) {
		const settings = useStore.getState().settings;
		if (!settings) return;
		const mcpEnabled = enabled ? [...settings.mcpEnabled, server.name] : settings.mcpEnabled.filter((name) => name !== server.name);
		const next = { ...settings, mcpEnabled };
		useStore.setState({ settings: next });
		setServers((current) => current?.map((item) => (item.name === server.name ? { ...item, enabled } : item)) ?? null);
		await api.saveSettings(next).catch((error) => toast.add({ title: t("Could not save settings"), description: errorMessage(error), type: "error" }));
	}

	async function remove(server: McpServer) {
		try {
			useStore.setState({ settings: await api.removeMcpServer(server.name) });
			setServers(await api.listMcpServers());
		} catch (error) {
			toast.add({ title: t("Could not remove the server"), description: errorMessage(error), type: "error" });
		}
	}

	async function add(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		setSaving(true);
		try {
			useStore.setState({ settings: await api.addMcpServer(String(form.get("name")), String(form.get("target")), String(form.get("values"))) });
			setServers(await api.listMcpServers());
			setAdding(false);
			toast.add({ title: t("Server added"), type: "success" });
		} catch (error) {
			toast.add({ title: t("Could not add the server"), description: errorMessage(error), type: "error" });
		} finally {
			setSaving(false);
		}
	}

	return (
		<SettingsSection
			title={t("MCP servers")}
			description={t(
				"Give the design agent your own tools. Servers set up in Claude Code, Codex or opencode are listed here; switch one on and every agent gets it next to the canvas.",
			)}
			actions={
				<Button variant="outline" size="sm" onClick={() => setAdding(true)}>
					<PlusIcon />
					{t("Add server")}
				</Button>
			}
		>
			{servers === null ? (
				<div className="flex h-24 items-center justify-center text-muted-foreground">
					<LoaderIcon className="size-5 animate-spin" />
				</div>
			) : (
				<div className="flex flex-col gap-3">
					<div className="divide-y overflow-hidden rounded-xl border">
						{servers.length === 0 && (
							<p className="px-4 py-6 text-center text-sm text-muted-foreground">{t("No MCP server found in Claude Code, Codex or opencode.")}</p>
						)}
						{servers.map((server) => (
							<div key={server.name} className="flex items-center gap-3 px-4 py-3">
								<div className="flex min-w-0 flex-1 flex-col gap-0.5">
									<span className="flex items-center gap-2 text-sm font-medium">
										{server.name}
										{server.sources.map((source) => (
											<Badge key={source} variant="secondary" className="font-normal">
												{sources[source]}
											</Badge>
										))}
									</span>
									<span className="truncate font-mono text-xs text-muted-foreground">{server.target}</span>
								</div>
								{server.sources.includes("custom") && (
									<Button
										variant="ghost"
										size="icon-sm"
										aria-label={t("Remove {name}", { name: server.name })}
										onClick={() => remove(server)}
									>
										<Trash2Icon />
									</Button>
								)}
								<Switch
									checked={server.enabled}
									onCheckedChange={(checked) => toggle(server, checked)}
									aria-label={t("Enable {name}", { name: server.name })}
								/>
							</div>
						))}
					</div>
					<FieldDescription>
						{t(
							"Servers that need a sign-in use the one from the CLI they come from. The agent uses their tools without asking, so only switch on servers you trust.",
						)}
					</FieldDescription>
				</div>
			)}

			<Dialog open={adding} onOpenChange={setAdding}>
				<DialogContent className="sm:max-w-lg">
					<form className="flex flex-col gap-4" onSubmit={add}>
						<DialogHeader>
							<DialogTitle>{t("Add MCP server")}</DialogTitle>
							<DialogDescription>{t("A command that starts a local server, or the URL of a remote one.")}</DialogDescription>
						</DialogHeader>
						<FieldGroup>
							<Field>
								<FieldLabel htmlFor="server-name">{t("Name")}</FieldLabel>
								<Input id="server-name" name="name" required pattern="[A-Za-z0-9_\-]+" placeholder="github" />
							</Field>
							<Field>
								<FieldLabel htmlFor="server-target">{t("Command or URL")}</FieldLabel>
								<Input
									id="server-target"
									name="target"
									required
									className="font-mono"
									placeholder="npx -y @modelcontextprotocol/server-github"
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor="server-values">{t("Environment variables or headers")}</FieldLabel>
								<Textarea id="server-values" name="values" rows={3} className="font-mono select-text" placeholder="GITHUB_TOKEN=…" />
								<FieldDescription>
									{t("One per line, as KEY=value. Environment variables for a command, HTTP headers for a URL.")}
								</FieldDescription>
							</Field>
						</FieldGroup>
						<DialogFooter>
							<Button type="submit" disabled={saving}>
								{saving && <Spinner />}
								{t("Add server")}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>
		</SettingsSection>
	);
}
