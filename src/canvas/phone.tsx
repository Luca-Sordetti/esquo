import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { previewRoot, shareScreens } from "@/canvas/actions";
import { CopyIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useRetained } from "@/hooks/use-retained";
import { api, errorMessage } from "@/lib/api";
import { useStore } from "@/lib/store";
import { t } from "@/lib/i18n";

type Mode = "wifi" | "anywhere";
type Code = { url: string; qr: string } | { error: string };

const usePhone = create<{ root: string | null }>(() => ({ root: null }));

export function viewOnPhone() {
	const root = previewRoot();
	if (root) usePhone.setState({ root });
}

export function PhoneDialog() {
	const root = usePhone((state) => state.root);
	const shown = useRetained(root);
	const project = useStore((state) => state.project);
	const name = useStore((state) => (shown ? state.snapshot.nodes.get(shown)?.name : undefined));
	const [mode, setMode] = useState<Mode>("wifi");
	const [code, setCode] = useState<Code | null>(null);
	const [publishing, setPublishing] = useState(false);
	const [published, setPublished] = useState(0);

	useEffect(() => {
		if (!root || !project) return;
		let current = true;
		setCode(null);
		const load = async (): Promise<Code> => {
			if (mode === "wifi") return api.phonePreview(project.id, root);
			const share = await api.shareState(project.id);
			if (!share) return { error: t("Publish a share link first. Anyone with it can view every screen.") };
			const url = new URL(encodeURIComponent(root), share.url).href;
			return { url, qr: await api.qrCode(url) };
		};
		load()
			.catch((error) => ({ error: errorMessage(error) }))
			.then((result) => current && setCode(result));
		return () => {
			current = false;
		};
	}, [root, project, mode, published]);

	async function publish() {
		setPublishing(true);
		if (await shareScreens()) setPublished((count) => count + 1);
		setPublishing(false);
	}

	return (
		<Dialog open={root !== null} onOpenChange={(open) => !open && usePhone.setState({ root: null })}>
			<DialogContent className="sm:max-w-sm">
				<DialogHeader>
					<DialogTitle>{t("View on phone")}</DialogTitle>
					<DialogDescription>
						{name
							? t("Scan with the phone's camera to open {name}. Edits reload on the phone.", { name })
							: t("Scan with the phone's camera to open this screen. Edits reload on the phone.")}
					</DialogDescription>
				</DialogHeader>
				<ToggleGroup value={[mode]} onValueChange={(value) => value[0] && setMode(value[0] as Mode)} variant="outline" size="sm">
					<ToggleGroupItem value="wifi">{t("Same Wi-Fi")}</ToggleGroupItem>
					<ToggleGroupItem value="anywhere">{t("Anywhere")}</ToggleGroupItem>
				</ToggleGroup>
				<div className="mx-auto flex size-56 items-center justify-center rounded-lg border bg-white p-3">
					{code === null && <Spinner />}
					{code && "qr" in code && <div className="size-full [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: code.qr }} />}
					{code && "error" in code && (
						<div className="flex flex-col items-center gap-3 text-center text-xs text-neutral-600">
							{code.error}
							{mode === "anywhere" && (
								<Button size="sm" disabled={publishing} onClick={publish}>
									{publishing && <Spinner />}
									{t("Publish link")}
								</Button>
							)}
						</div>
					)}
				</div>
				<div className="flex h-8 items-center gap-2">
					<span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{code && "url" in code ? code.url : ""}</span>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={t("Copy link")}
						disabled={!code || !("url" in code)}
						onClick={() => code && "url" in code && writeText(code.url).then(() => toast.add({ title: t("Link copied"), type: "success" }))}
					>
						<CopyIcon />
					</Button>
				</div>
				<p className="text-xs text-muted-foreground">
					{mode === "wifi"
						? t("The phone must be on the same network. If macOS asks, allow incoming connections for Esquo.")
						: t("Opens the published link, which updates when you share again or with Live updates on.")}
				</p>
			</DialogContent>
		</Dialog>
	);
}
