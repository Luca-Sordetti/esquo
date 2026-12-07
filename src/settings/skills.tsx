import { DownloadIcon } from "@/components/icons";
import { PlusIcon, SearchIcon } from "@/components/icons";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useRetained } from "@/hooks/use-retained";
import { api, errorMessage, type Skill, type SkillHit } from "@/lib/api";
import { SettingsSection } from "@/settings/section";
import { t } from "@/lib/i18n";

type Editing = { name: string; content: string; skill: Skill | null };

const template = "---\nname: my-skill\ndescription: When to use this skill, in one line\n---\n\n# My skill\n";
const installs = new Intl.NumberFormat("en", { notation: "compact" });

export function SkillsSettings() {
	const [skills, setSkills] = useState<Skill[]>([]);
	const [editing, setEditing] = useState<Editing | null>(null);
	const [saving, setSaving] = useState(false);
	const [hits, setHits] = useState<SkillHit[] | null>(null);
	const [searching, setSearching] = useState(false);
	const [installing, setInstalling] = useState<string | null>(null);
	const shown = useRetained(editing);

	function load() {
		api.listSkills().then(setSkills);
	}

	useEffect(load, []);

	async function run(action: () => Promise<void>, failure: string) {
		setSaving(true);
		try {
			await action();
			setEditing(null);
			load();
		} catch (error) {
			toast.add({ title: failure, description: errorMessage(error), type: "error" });
		} finally {
			setSaving(false);
		}
	}

	async function search(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSearching(true);
		try {
			setHits(await api.searchSkills(String(new FormData(event.currentTarget).get("query"))));
		} catch (error) {
			toast.add({ title: t("Could not reach skills.sh"), description: errorMessage(error), type: "error" });
		} finally {
			setSearching(false);
		}
	}

	async function install(hit: SkillHit) {
		setInstalling(hit.id);
		try {
			const name = await api.installSkill(hit.source, hit.skillId);
			toast.add({ title: t("Installed {name}", { name }), description: t("The agent sees it from the next message."), type: "success" });
			load();
		} catch (error) {
			toast.add({ title: t("Could not install the skill"), description: errorMessage(error), type: "error" });
		} finally {
			setInstalling(null);
		}
	}

	return (
		<SettingsSection
			title={t("Skills")}
			description={t("Design guides the agent reads on demand. Its prompt only lists each skill's one-line description.")}
			actions={
				<Button
					variant="outline"
					className="h-9 rounded-full px-3.5 text-[13px] font-medium"
					onClick={() => setEditing({ name: "", content: template, skill: null })}
				>
					<PlusIcon />
					{t("New skill")}
				</Button>
			}
		>
			<Tabs defaultValue="installed">
				<TabsList>
					<TabsTrigger value="installed">{t("Installed")}</TabsTrigger>
					<TabsTrigger value="browse">{t("Browse skills.sh")}</TabsTrigger>
				</TabsList>

				<TabsContent value="installed" className="flex flex-col pt-2 animate-in fade-in-0 duration-200">
					{skills.map((skill) => (
						<div key={skill.name} className="flex items-start gap-6 border-b py-4">
							<button
								type="button"
								className="min-w-0 flex-1 text-left"
								onClick={async () => setEditing({ name: skill.name, content: await api.skillSource(skill.name), skill })}
							>
								<div className="flex items-center gap-2">
									<span className="truncate text-[15px] font-medium">{skill.name}</span>
									{skill.customized && skill.builtin && (
										<span className="inline-flex h-5 items-center rounded-full bg-bubble px-2 text-[11px] font-medium">{t("Edited")}</span>
									)}
									{skill.customized && !skill.builtin && (
										<span className="inline-flex h-5 items-center rounded-full bg-lime px-2 text-[11px] font-medium text-[#18181b]">
											{t("Added")}
										</span>
									)}
								</div>
								<p className="mt-0.5 line-clamp-2 text-[13px] text-muted-foreground">{skill.description}</p>
							</button>
							<Switch
								className="mt-0.5"
								checked={skill.enabled}
								aria-label={t("Use {skill}", { skill: skill.name })}
								onCheckedChange={(enabled) => api.setSkillEnabled(skill.name, enabled).then(load)}
							/>
						</div>
					))}
				</TabsContent>

				<TabsContent value="browse" className="flex flex-col gap-3 pt-4 animate-in fade-in-0 duration-200">
					<form onSubmit={search} className="flex gap-2">
						<Input name="query" required placeholder={t("Search skills, e.g. frontend design, brand, accessibility")} />
						<Button type="submit" variant="outline" disabled={searching}>
							{searching ? <Spinner /> : <SearchIcon />}
							{t("Search")}
						</Button>
					</form>
					{hits?.length === 0 && <p className="text-sm text-muted-foreground">{t("No skills found.")}</p>}
					<div className="flex flex-col">
						{hits?.map((hit) => {
							const installed = skills.some((skill) => skill.name === hit.skillId && skill.customized);
							return (
								<div key={hit.id} className="flex items-center gap-6 border-b py-4 animate-in fade-in-0 duration-200">
									<div className="min-w-0 flex-1">
										<div className="truncate text-[15px] font-medium">{hit.name}</div>
										<p className="mt-0.5 truncate text-[13px] text-muted-foreground">
											{t("{source} · {count} installs", { source: hit.source, count: installs.format(hit.installs) })}
										</p>
									</div>
									<Button
										variant="outline"
										disabled={installing !== null}
										className="h-9 rounded-full px-3.5 text-[13px] font-medium"
										onClick={() => install(hit)}
									>
										{installing === hit.id ? <Spinner /> : <DownloadIcon />}
										{installed ? t("Update") : t("Install")}
									</Button>
								</div>
							);
						})}
					</div>
				</TabsContent>
			</Tabs>

			<Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
				<DialogContent className="sm:max-w-3xl">
					<DialogHeader>
						<DialogTitle>{shown?.skill ? shown.skill.name : t("New skill")}</DialogTitle>
						<DialogDescription>
							{t("YAML frontmatter with name and description, then the guide the agent reads when it needs it.")}
						</DialogDescription>
					</DialogHeader>
					{shown && !shown.skill && (
						<Field>
							<FieldLabel htmlFor="skill-name">{t("Folder name")}</FieldLabel>
							<Input
								id="skill-name"
								value={shown.name}
								pattern="[a-z0-9-]+"
								required
								placeholder="my-skill"
								onChange={(event) => setEditing({ ...shown, name: event.target.value })}
							/>
						</Field>
					)}
					<Textarea
						value={shown?.content ?? ""}
						onChange={(event) => shown && setEditing({ ...shown, content: event.target.value })}
						className="h-[55vh] resize-none font-mono text-xs select-text"
					/>
					<DialogFooter>
						{shown?.skill?.customized && (
							<Button
								variant="outline"
								disabled={saving}
								className="mr-auto"
								onClick={() => run(() => api.removeSkill(shown.name), t("Could not remove the skill"))}
							>
								{shown.skill.builtin ? t("Reset to built-in") : t("Delete")}
							</Button>
						)}
						<Button
							disabled={saving || !shown?.name}
							onClick={() => shown && run(() => api.saveSkill(shown.name, shown.content), t("Could not save the skill"))}
						>
							{saving && <Spinner />}
							{t("Save")}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</SettingsSection>
	);
}
