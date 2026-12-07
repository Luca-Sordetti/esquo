import { listen } from "@tauri-apps/api/event";
import type { Editor } from "@tiptap/react";
import { useEffect, useRef, useState } from "react";
import { MicIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

type VoiceEvent = { kind: "text"; text: string; done: boolean } | { kind: "error"; message: string } | { kind: "end" };
type Phase = "idle" | "starting" | "listening" | "stopping";

let available: Promise<boolean> | null = null;

export function VoiceButton({ editor }: { editor: Editor | null }) {
	const [supported, setSupported] = useState(false);
	const [phase, setPhase] = useState<Phase>("idle");
	const current = useRef<Phase>("idle");
	const range = useRef<{ from: number; to: number; prefix: string } | null>(null);
	const holding = useRef(false);
	const control = useRef({ start: () => undefined as void, stop: () => undefined as void });

	const move = (next: Phase) => {
		current.current = next;
		setPhase(next);
	};

	useEffect(() => {
		available ??= api.voiceAvailable().catch(() => false);
		available.then(setSupported);
	}, []);

	control.current.start = async () => {
		if (!editor || current.current !== "idle") return;
		editor.commands.focus();
		const { from, to } = editor.state.selection;
		const before = editor.state.doc.textBetween(Math.max(0, from - 1), from, "\n", "￼");
		range.current = { from, to, prefix: before && !/\s/.test(before) ? " " : "" };
		move("starting");
		try {
			await api.voiceStart();
			if ((current.current as Phase) === "stopping") api.voiceStop();
			else move("listening");
		} catch (error) {
			range.current = null;
			move("idle");
			toast.add({ title: t("Could not start dictation"), description: errorMessage(error), type: "error" });
		}
	};
	control.current.stop = () => {
		if (current.current === "listening") api.voiceStop();
		if (current.current === "starting" || current.current === "listening") move("stopping");
	};

	useEffect(() => {
		if (!editor) return;
		const unlisten = listen<VoiceEvent>("voice", ({ payload }) => {
			if (payload.kind === "error") return toast.add({ title: t("Dictation stopped"), description: payload.message, type: "error" });
			if (payload.kind === "end") {
				range.current = null;
				return move("idle");
			}
			const dictated = range.current;
			if (!dictated) return;
			const text = payload.text ? dictated.prefix + payload.text : "";
			editor.view.dispatch(editor.state.tr.insertText("", dictated.from, dictated.to).setMeta("addToHistory", false));
			if (payload.done) {
				range.current = null;
				if (text) editor.view.dispatch(editor.state.tr.insertText(text, dictated.from));
				return;
			}
			if (text) editor.view.dispatch(editor.state.tr.insertText(text, dictated.from).setMeta("addToHistory", false));
			range.current = { ...dictated, to: dictated.from + text.length };
		});
		return () => {
			unlisten.then((stopListening) => stopListening());
		};
	}, [editor]);

	useEffect(() => {
		if (!supported) return;
		const down = (event: KeyboardEvent) => {
			if (event.key === "Escape" && (current.current === "starting" || current.current === "listening")) {
				event.preventDefault();
				event.stopPropagation();
				return control.current.stop();
			}
			if (event.code !== "Space" || !event.altKey || event.metaKey || event.ctrlKey) return;
			event.preventDefault();
			event.stopPropagation();
			if (event.repeat || current.current !== "idle") return;
			holding.current = true;
			control.current.start();
		};
		const up = (event: KeyboardEvent) => {
			if (!holding.current || (event.code !== "Space" && event.key !== "Alt")) return;
			event.preventDefault();
			holding.current = false;
			control.current.stop();
		};
		const blur = () => {
			if (!holding.current) return;
			holding.current = false;
			control.current.stop();
		};
		window.addEventListener("keydown", down, true);
		window.addEventListener("keyup", up, true);
		window.addEventListener("blur", blur);
		return () => {
			window.removeEventListener("keydown", down, true);
			window.removeEventListener("keyup", up, true);
			window.removeEventListener("blur", blur);
		};
	}, [supported]);

	useEffect(() => () => control.current.stop(), []);

	if (!supported) return null;
	const recording = phase === "listening";
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						type="button"
						variant="ghost"
						size="icon"
						aria-pressed={recording}
						className={cn(
							"rounded-full text-muted-foreground",
							recording && "bg-destructive/10 text-destructive hover:bg-destructive/20 hover:text-destructive",
						)}
						onMouseDown={(event) => event.preventDefault()}
						onClick={() => (phase === "idle" ? control.current.start() : control.current.stop())}
					/>
				}
			>
				{phase === "starting" ? <Spinner /> : <MicIcon className={cn("size-4.5", recording && "animate-pulse")} />}
				<span className="sr-only">{recording ? t("Stop dictation") : t("Dictate")}</span>
			</TooltipTrigger>
			<TooltipContent side="top">{recording ? t("Stop dictation (Esc)") : t("Dictate (hold ⌥Space)")}</TooltipContent>
		</Tooltip>
	);
}
