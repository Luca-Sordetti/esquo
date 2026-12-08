import { useState } from "react";
import { create } from "zustand";
import { send } from "@/agent/chat";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { useRetained } from "@/hooks/use-retained";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

type Image = { extension: string; data: string };

export type BrandKit = {
	url: string | null;
	name: string;
	background: string;
	foreground: string;
	primary: string | null;
	accent: string | null;
	palette: string[];
	fonts: { body: string | null; heading: string | null };
	logo: Image | null;
	icon: Image | null;
};

const ROLES = [
	{ key: "background", label: t("Background") },
	{ key: "foreground", label: t("Text") },
	{ key: "primary", label: t("Primary") },
	{ key: "accent", label: t("Accent") },
] as const;

const GENERIC =
	/^(-apple-system|blinkmacsystemfont|system-ui|ui-sans-serif|ui-serif|ui-monospace|sans-serif|serif|monospace|arial|helvetica|helvetica neue|times new roman|segoe ui|inherit)$/i;

const MIME: Record<string, string> = { svg: "image/svg+xml", jpg: "image/jpeg" };

const dataUrl = (image: Image) => `data:${MIME[image.extension] ?? `image/${image.extension}`};base64,${image.data}`;

const rgb = (hex: string) => [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));

function chroma(hex: string) {
	const [r, g, b] = rgb(hex).map((channel) => channel / 255);
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const light = (max + min) / 2;
	if (light > 0.94 || light < 0.08 || max === min) return 0;
	return (max - min) / (1 - Math.abs(2 * light - 1));
}

const distance = (a: string, b: string) => Math.hypot(...rgb(a).map((channel, index) => channel - rgb(b)[index]));

function onColor(hex: string) {
	const [r, g, b] = rgb(hex).map((channel) => {
		const value = channel / 255;
		return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? "#0a0a0a" : "#ffffff";
}

async function logoPalette(url: string) {
	const image = new window.Image();
	image.src = url;
	await image.decode();
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 64;
	const context = canvas.getContext("2d", { willReadFrequently: true });
	if (!context) return [];
	context.drawImage(image, 0, 0, 64, 64);
	const pixels = context.getImageData(0, 0, 64, 64).data;
	const buckets = new Map<string, number>();
	for (let index = 0; index < pixels.length; index += 4) {
		if (pixels[index + 3] < 128) continue;
		const hex = `#${[0, 1, 2].map((offset) => ((pixels[index + offset] >> 3) << 3).toString(16).padStart(2, "0")).join("")}`;
		if (chroma(hex) < 0.18) continue;
		buckets.set(hex, (buckets.get(hex) ?? 0) + 1);
	}
	const palette: string[] = [];
	for (const [hex] of [...buckets].sort((a, b) => b[1] - a[1])) {
		if (palette.every((other) => distance(other, hex) > 60)) palette.push(hex);
		if (palette.length === 6) break;
	}
	return palette;
}

async function fromLogo(file: File): Promise<BrandKit> {
	const extension = file.name.split(".").pop()?.toLowerCase().replace("jpeg", "jpg") ?? "png";
	const bytes = new Uint8Array(await file.arrayBuffer());
	let binary = "";
	for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
	const logo = { extension, data: btoa(binary) };
	const palette = await logoPalette(dataUrl(logo));
	return {
		url: null,
		name: file.name.replace(/\.[^.]+$/, "") || "Brand",
		background: "#ffffff",
		foreground: "#0a0a0a",
		primary: palette[0] ?? null,
		accent: palette[1] ?? null,
		palette,
		fonts: { body: null, heading: null },
		logo,
		icon: null,
	};
}

export async function applyBrand(projectId: string, kit: BrandKit) {
	const assets: string[] = [];
	for (const [name, image] of [
		["logo", kit.logo],
		["icon", kit.icon],
	] as const) {
		if (!image) continue;
		const bytes = Uint8Array.from(atob(image.data), (char) => char.charCodeAt(0));
		assets.push(await api.pasteAsset(projectId, new Blob([bytes]), image.extension, name, "brand"));
	}
	const tokens: Record<string, string> = { "--color-background": kit.background, "--color-foreground": kit.foreground };
	if (kit.primary) Object.assign(tokens, { "--color-primary": kit.primary, "--color-primary-foreground": onColor(kit.primary) });
	if (kit.accent) Object.assign(tokens, { "--color-accent": kit.accent, "--color-accent-foreground": onColor(kit.accent) });
	const families = [
		["--font-sans", kit.fonts.body],
		["--font-display", kit.fonts.heading],
	].filter((entry): entry is [string, string] => Boolean(entry[1] && !GENERIC.test(entry[1].trim())));
	if (families.length) {
		const fonts = await api.googleFonts().catch(() => []);
		for (const [token, family] of families) {
			const base = family
				.trim()
				.replace(/[-\s]*(variable|var|vf)$/i, "")
				.replace(/([a-z])([A-Z])/g, "$1 $2");
			const names = [family.trim(), base, base.replace(/\s+(sans|text|display)$/i, "")].map((name) => name.toLowerCase());
			const font = names.map((name) => fonts.find((item) => item.family.toLowerCase() === name)).find(Boolean);
			const fallback = font?.category === "Serif" ? "ui-serif, Georgia, serif" : "ui-sans-serif, system-ui, sans-serif";
			tokens[token] = `'${font?.family ?? family.trim()}', ${fallback}`;
			if (font) tokens[`google:${font.family}`] = font.spec;
		}
	}
	await api.applyOps(projectId, [{ op: "set_tokens", tokens }]);
	const source = kit.url ? `from ${kit.url}` : `from the uploaded logo`;
	const files = assets.length ? ` Brand files: ${assets.join(", ")} (use the logo in headers, footers and app icons).` : "";
	return `\n\n[Brand kit "${kit.name}" ${source}: the base tokens are set (${Object.keys(tokens)
		.filter((name) => name.startsWith("--"))
		.join(
			", ",
		)}).${files} Complete the token set following the design-system skill's token rules (hover and subtle steps, muted, border, surface) from these colors, and use token classes everywhere.]`;
}

export function BrandDialog({ open: isOpen, action, onClose, onUse }: { open: boolean; action: string; onClose: () => void; onUse: (kit: BrandKit) => void }) {
	const [url, setUrl] = useState("");
	const [loading, setLoading] = useState(false);
	const [kit, setKit] = useState<BrandKit | null>(null);
	const retained = useRetained(kit);
	const shown = isOpen ? kit : retained;

	async function read(load: () => Promise<BrandKit>) {
		setLoading(true);
		try {
			const result = await load();
			const others = result.palette.filter((color) => color !== result.primary);
			setKit({ ...result, accent: result.accent ?? others[0] ?? null });
		} catch (error) {
			toast.add({ title: t("Could not read the brand"), description: errorMessage(error), type: "error" });
		} finally {
			setLoading(false);
		}
	}

	function close() {
		onClose();
		setTimeout(() => {
			setKit(null);
			setUrl("");
		}, 200);
	}

	const swatches = shown ? [...new Set([...shown.palette, shown.background, shown.foreground, "#ffffff", "#0a0a0a"])] : [];

	return (
		<Dialog open={isOpen} onOpenChange={(next) => !next && close()}>
			<DialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>{t("Brand kit")}</DialogTitle>
					<DialogDescription>
						{t("Read the colors, fonts and logo of a website or a logo file, then set them as the project’s design tokens.")}
					</DialogDescription>
				</DialogHeader>
				{!shown && (
					<form
						className="flex flex-col gap-4"
						onSubmit={(event) => {
							event.preventDefault();
							read(async () => {
								const result = await api.brandExtract(url);
								return { ...result, accent: null };
							});
						}}
					>
						<Field>
							<FieldLabel htmlFor="brand-url">{t("Website")}</FieldLabel>
							<div className="flex gap-2">
								<Input
									id="brand-url"
									required
									placeholder="stripe.com"
									value={url}
									disabled={loading}
									onChange={(event) => setUrl(event.target.value)}
								/>
								<Button type="submit" disabled={loading}>
									{loading && <Spinner />}
									{t("Read")}
								</Button>
							</div>
						</Field>
						<div className="flex items-center gap-3 text-xs text-muted-foreground">
							<span className="h-px flex-1 bg-border" />
							{t("or")}
							<span className="h-px flex-1 bg-border" />
						</div>
						<Button type="button" variant="outline" disabled={loading} render={<label />} nativeButton={false}>
							{t("Use a logo file…")}
							<input
								type="file"
								accept=".svg,.png,.jpg,.jpeg,.webp"
								className="hidden"
								onChange={(event) => {
									const file = event.target.files?.[0];
									event.target.value = "";
									if (file) read(() => fromLogo(file));
								}}
							/>
						</Button>
					</form>
				)}
				{shown && (
					<div className="flex flex-col gap-5">
						<div className="flex items-center gap-4">
							<div
								className="flex h-16 w-32 shrink-0 items-center justify-center rounded-lg border p-2"
								style={{ background: shown.background, color: shown.foreground }}
							>
								{shown.logo ? (
									<img src={dataUrl(shown.logo)} alt="" className="max-h-full max-w-full object-contain" />
								) : (
									<span className="text-xs">{t("No logo")}</span>
								)}
							</div>
							<div className="flex min-w-0 flex-col gap-1">
								<Input
									aria-label={t("Brand name")}
									value={shown.name}
									onChange={(event) => setKit({ ...shown, name: event.target.value })}
									className="h-8 font-medium"
								/>
								{shown.url && <span className="truncate text-xs text-muted-foreground">{shown.url}</span>}
							</div>
						</div>
						<div className="flex flex-col gap-2">
							{ROLES.map((role) => {
								const value = shown[role.key];
								return (
									<div key={role.key} className="flex items-center gap-3">
										<span className="w-24 shrink-0 text-sm">{role.label}</span>
										<label
											className="relative size-7 shrink-0 cursor-pointer overflow-hidden rounded-md border"
											style={{ background: value ?? "transparent" }}
										>
											<input
												type="color"
												value={value ?? "#000000"}
												onChange={(event) => setKit({ ...shown, [role.key]: event.target.value })}
												className="absolute inset-0 opacity-0"
												aria-label={t("{role} color", { role: role.label })}
											/>
										</label>
										<span className="w-16 font-mono text-xs text-muted-foreground">{value ?? t("None")}</span>
										<div className="flex flex-wrap gap-1">
											{swatches.map((color) => (
												<button
													key={color}
													type="button"
													aria-label={color}
													onClick={() => setKit({ ...shown, [role.key]: color })}
													className={cn(
														"size-5 rounded-full border transition-transform hover:scale-110",
														value === color && "ring-2 ring-ring ring-offset-1",
													)}
													style={{ background: color }}
												/>
											))}
										</div>
									</div>
								);
							})}
						</div>
						<div className="grid grid-cols-2 gap-3">
							<Field>
								<FieldLabel htmlFor="brand-body">{t("Body font")}</FieldLabel>
								<Input
									id="brand-body"
									placeholder={t("System font")}
									value={shown.fonts.body ?? ""}
									onChange={(event) => setKit({ ...shown, fonts: { ...shown.fonts, body: event.target.value || null } })}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor="brand-heading">{t("Heading font")}</FieldLabel>
								<Input
									id="brand-heading"
									placeholder={t("Same as body")}
									value={shown.fonts.heading ?? ""}
									onChange={(event) => setKit({ ...shown, fonts: { ...shown.fonts, heading: event.target.value || null } })}
								/>
							</Field>
						</div>
					</div>
				)}
				<DialogFooter>
					{shown ? (
						<>
							<Button variant="outline" onClick={() => setKit(null)}>
								{t("Back")}
							</Button>
							<Button
								onClick={() => {
									onUse(shown);
									close();
								}}
							>
								{action}
							</Button>
						</>
					) : (
						<Button variant="outline" onClick={close}>
							{t("Cancel")}
						</Button>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

export const useBrandDialog = create<{ open: boolean }>(() => ({ open: false }));

export function ProjectBrandDialog({ projectId }: { projectId: string }) {
	const isOpen = useBrandDialog((state) => state.open);
	return (
		<BrandDialog
			open={isOpen}
			action={t("Apply to project")}
			onClose={() => useBrandDialog.setState({ open: false })}
			onUse={async (kit) => {
				try {
					const note = await applyBrand(projectId, kit);
					toast.add({
						title: t("Applied the {name} brand", { name: kit.name }),
						description: t("Its base tokens are in the Design tab and its logo in assets/brand."),
						type: "success",
						actionProps: {
							children: t("Finish with agent"),
							onClick: () => send([{ type: "text", text: `Use the brand kit.${note}` }], { solo: true }),
						},
					});
				} catch (error) {
					toast.add({ title: t("Could not apply the brand"), description: errorMessage(error), type: "error" });
				}
			}}
		/>
	);
}
