import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useRetained } from "@/hooks/use-retained";
import { api, errorMessage } from "@/lib/api";
import { useStore } from "@/lib/store";
import { t } from "@/lib/i18n";

export function SignalDialog() {
	const draft = useStore((state) => state.signalDraft);
	const setDraft = useStore((state) => state.setSignalDraft);
	const [saving, setSaving] = useState(false);
	const shown = useRetained(draft);

	async function save(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const project = useStore.getState().project;
		if (!draft || !project) return;
		setSaving(true);
		try {
			await api.addSignal(project.id, draft.nodeId, draft.verdict, String(new FormData(event.currentTarget).get("reason")));
			useStore.setState((state) => ({ tasteVersion: state.tasteVersion + 1 }));
			setDraft(null);
			toast.add({ title: t("Reaction saved"), description: t("Distill reactions in Learn design to turn them into memories."), type: "success" });
		} catch (error) {
			toast.add({ title: t("Could not save the reaction"), description: errorMessage(error), type: "error" });
		} finally {
			setSaving(false);
		}
	}

	return (
		<Dialog open={draft !== null} onOpenChange={(open) => !open && setDraft(null)}>
			<DialogContent className="sm:max-w-md">
				<form onSubmit={save} className="flex flex-col gap-4">
					<DialogHeader>
						<DialogTitle>{shown?.verdict === "like" ? t("What do you like about it?") : t("What should change?")}</DialogTitle>
						<DialogDescription>{t("A short reason makes the lesson specific. You can leave it empty.")}</DialogDescription>
					</DialogHeader>
					<Textarea key={shown?.nodeId} name="reason" rows={3} autoFocus placeholder={t("The tight headline spacing and the single accent color")} />
					<DialogFooter>
						<Button type="submit" disabled={saving}>
							{saving && <Spinner />}
							{t("Save reaction")}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
