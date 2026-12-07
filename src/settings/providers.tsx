import { useCallback, useEffect, useState } from "react";
import { ChevronDownIcon, LoaderIcon, PlusIcon } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { api, errorMessage, type Provider, type ProviderConfig, type ProviderStatus } from "@/lib/api";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { PROVIDERS, ProviderLogo } from "@/components/provider-logo";
import { SettingsSection } from "@/settings/section";
import { t } from "@/lib/i18n";

let reload = 0;

async function configure(provider: Provider, patch: ProviderConfig | null) {
	const settings = useStore.getState().settings;
	if (!settings) return;
	const providers = { ...settings.providers };
	if (patch) providers[provider] = { ...providers[provider], ...patch };
	else delete providers[provider];
	const next = { ...settings, providers };
	useStore.setState({ settings: next });
	try {
		await api.saveSettings(next);
		const request = ++reload;
		const models = await api.agentModels();
		if (request === reload) useStore.setState({ models });
	} catch (error) {
		toast.add({ title: t("Could not save the provider"), description: errorMessage(error), type: "error" });
	}
}

export function ProvidersSettings() {
	const configs = useStore((state) => state.settings?.providers ?? {});
	const [statuses, setStatuses] = useState<ProviderStatus[] | null>(null);
	const [checking, setChecking] = useState(false);
	const [open, setOpen] = useState<Provider | null>(null);

	const check = useCallback(async () => {
		setChecking(true);
		try {
			setStatuses(await api.providerStatus());
		} catch (error) {
			toast.add({ title: t("Could not check the providers"), description: errorMessage(error), type: "error" });
		} finally {
			setChecking(false);
		}
	}, []);

	useEffect(() => {
		check();
	}, [check]);

	const shown = statuses?.filter((status) => status.path || configs[status.id]?.added || configs[status.id]?.path) ?? [];
	const missing = statuses?.filter((status) => !shown.includes(status)) ?? [];

	return (
		<SettingsSection
			title={t("Providers")}
			description={t("The agent CLIs that design on the canvas, each signed in with your own account. Installed ones are detected automatically.")}
			actions={
				<>
					<span className="text-xs text-muted-foreground">{checking ? t("Checking…") : t("Checked just now")}</span>
					<Button variant="outline" size="sm" disabled={checking} onClick={check}>
						{checking && <LoaderIcon className="animate-spin" />}
						{t("Refresh")}
					</Button>
				</>
			}
		>
			{statuses === null ? (
				<div className="flex h-24 items-center justify-center text-muted-foreground">
					<LoaderIcon className="size-5 animate-spin" />
				</div>
			) : (
				<div className="flex flex-col gap-3">
					<div className="divide-y overflow-hidden rounded-xl border">
						{shown.length === 0 && (
							<p className="px-4 py-6 text-center text-sm text-muted-foreground">
								{t("No agent CLI found. Install Claude Code, Codex, opencode or Antigravity and sign in.")}
							</p>
						)}
						{shown.map((status) => {
							const provider = PROVIDERS[status.id];
							const config = configs[status.id];
							const enabled = Boolean(status.path) && config?.enabled !== false;
							const expanded = open === status.id;
							const [pathBefore, pathAfter] = t("Leave empty to use the {cli} found on your PATH.").split("{cli}");
							return (
								<div key={status.id}>
									<div className="flex items-center gap-3 px-4 py-3">
										<button
											type="button"
											onClick={() => setOpen(expanded ? null : status.id)}
											className="flex min-w-0 flex-1 items-center gap-3 text-left"
										>
											<span className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-background">
												<ProviderLogo provider={status.id} className="size-4.5" />
											</span>
											<span className="flex min-w-0 flex-col gap-0.5">
												<span className="flex items-center gap-2 text-sm font-medium">
													{provider.name}
													{status.version && (
														<Badge variant="secondary" className="font-normal">
															v{status.version}
														</Badge>
													)}
												</span>
												<span className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
													<span
														className={cn(
															"size-1.5 shrink-0 rounded-full",
															status.signedIn ? "bg-emerald-500" : "bg-amber-500",
															!status.path && "bg-muted-foreground",
														)}
													/>
													{status.path ? status.status : t("Not found. Set the path to its CLI below.")}
												</span>
											</span>
											<ChevronDownIcon
												className={cn(
													"ml-auto size-4 shrink-0 text-muted-foreground transition-transform duration-150",
													expanded && "rotate-180",
												)}
											/>
										</button>
										<Switch
											checked={enabled}
											disabled={!status.path}
											onCheckedChange={(checked) => configure(status.id, { enabled: checked })}
											aria-label={t("Enable {provider}", { provider: provider.name })}
										/>
									</div>
									{expanded && (
										<div className="flex flex-col gap-4 border-t bg-muted/40 px-4 py-4 animate-in fade-in-0 duration-150">
											<Field>
												<FieldLabel htmlFor={`path-${status.id}`}>{t("Binary path")}</FieldLabel>
												<Input
													id={`path-${status.id}`}
													defaultValue={config?.path ?? ""}
													placeholder={status.path ?? t("/path/to/{cli}", { cli: provider.cli })}
													onBlur={async (event) => {
														const path = event.target.value.trim() || null;
														if (path === (config?.path ?? null)) return;
														await configure(status.id, { path });
														check();
													}}
												/>
												<FieldDescription>
													{pathBefore}
													<code>{provider.cli}</code>
													{pathAfter}
												</FieldDescription>
											</Field>
											{config?.added && (
												<Button
													variant="outline"
													size="sm"
													className="w-fit"
													onClick={async () => {
														await configure(status.id, null);
														setOpen(null);
														check();
													}}
												>
													{t("Remove provider")}
												</Button>
											)}
										</div>
									)}
								</div>
							);
						})}
					</div>
					{missing.length > 0 && (
						<DropdownMenu>
							<DropdownMenuTrigger render={<Button variant="outline" size="sm" className="w-fit" />}>
								<PlusIcon />
								{t("Add provider")}
							</DropdownMenuTrigger>
							<DropdownMenuContent align="start" className="w-52">
								{missing.map((status) => (
									<DropdownMenuItem
										key={status.id}
										onClick={() => {
											configure(status.id, { added: true });
											setOpen(status.id);
										}}
									>
										<ProviderLogo provider={status.id} />
										{PROVIDERS[status.id].name}
									</DropdownMenuItem>
								))}
							</DropdownMenuContent>
						</DropdownMenu>
					)}
				</div>
			)}
		</SettingsSection>
	);
}
