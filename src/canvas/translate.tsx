import { useState } from "react";
import { send } from "@/agent/chat";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Toggle } from "@/components/ui/toggle";
import { useRetained } from "@/hooks/use-retained";
import { useStore } from "@/lib/store";
import { t } from "@/lib/i18n";

const LANGUAGES = [
	"French",
	"German",
	"Spanish",
	"Italian",
	"Portuguese (Brazil)",
	"Dutch",
	"Japanese",
	"Chinese (Simplified)",
	"Korean",
	"Arabic",
	"Hebrew",
	"Pseudo-locale",
];

export function TranslateDialog({ roots, onClose }: { roots: string[] | null; onClose: () => void }) {
	const shown = useRetained(roots);
	const [picked, setPicked] = useState<string[]>([]);
	const [other, setOther] = useState("");
	const languages = [
		...picked,
		...other
			.split(",")
			.map((name) => name.trim())
			.filter(Boolean),
	];

	function translate() {
		const { snapshot } = useStore.getState();
		const targets = (shown ?? []).flatMap((id) => {
			const node = snapshot.nodes.get(id);
			return node ? [node] : [];
		});
		if (targets.length === 0 || languages.length === 0) return;
		send(
			[
				{ type: "text", text: "Read the localize skill and translate " },
				...targets.flatMap((node, index) => [
					...(index > 0 ? [{ type: "text" as const, text: ", " }] : []),
					{ type: "chip" as const, kind: "node" as const, id: node.id, name: node.name || `<${node.tag}>` },
				]),
				{ type: "text", text: ` into ${languages.join(", ")}: one copy per language under each screen.` },
			],
			{ solo: true },
		);
		setPicked([]);
		setOther("");
		onClose();
	}

	return (
		<Dialog open={roots !== null} onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>{t("Translate")}</DialogTitle>
					<DialogDescription>
						{shown && shown.length > 1
							? t(
									"The agent adds a copy of the {count} frames per language, right-to-left for Arabic and Hebrew, and fixes text that no longer fits. Pseudo-locale lengthens every text to test the layout before translating.",
									{ count: shown.length },
								)
							: t(
									"The agent adds a copy of the frame per language, right-to-left for Arabic and Hebrew, and fixes text that no longer fits. Pseudo-locale lengthens every text to test the layout before translating.",
								)}
					</DialogDescription>
				</DialogHeader>
				<div className="flex flex-wrap gap-1.5">
					{LANGUAGES.map((language) => (
						<Toggle
							key={language}
							variant="outline"
							size="sm"
							pressed={picked.includes(language)}
							onPressedChange={(pressed) =>
								setPicked((current) => (pressed ? [...current, language] : current.filter((item) => item !== language)))
							}
						>
							{t(language)}
						</Toggle>
					))}
				</div>
				<Field>
					<FieldLabel htmlFor="translate-other">{t("Other languages")}</FieldLabel>
					<Input id="translate-other" placeholder={t("Polish, Turkish")} value={other} onChange={(event) => setOther(event.target.value)} />
				</Field>
				<DialogFooter>
					<Button variant="outline" onClick={onClose}>
						{t("Cancel")}
					</Button>
					<Button disabled={languages.length === 0} onClick={translate}>
						{t("Translate")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
