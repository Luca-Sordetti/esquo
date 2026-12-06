import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;
type FillableProps = IconProps & { filled?: boolean };

function Svg({ children, ...props }: IconProps) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
			{children}
		</svg>
	);
}

function fill(filled?: boolean) {
	return filled ? "currentColor" : undefined;
}

const cut = "stroke-muted";

export function HomeIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<path
				fill={fill(filled)}
				d="M4 10.3a1.5 1.5 0 0 1 .58-1.18l6.5-5.06a1.5 1.5 0 0 1 1.84 0l6.5 5.06A1.5 1.5 0 0 1 20 10.3v8.2a2 2 0 0 1-2 2h-3.5v-5a1 1 0 0 0-1-1h-3a1 1 0 0 0-1 1v5H6a2 2 0 0 1-2-2z"
			/>
		</Svg>
	);
}

export function AgentIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<path
				fill={fill(filled)}
				d="M12 4.5c4.7 0 8.5 3.13 8.5 7s-3.8 7-8.5 7c-1 0-1.97-.14-2.86-.4L4.5 19.5l1.3-3.5C4.68 14.8 3.5 13.2 3.5 11.5c0-3.87 3.8-7 8.5-7z"
			/>
		</Svg>
	);
}

export function SparklesIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<path fill={fill(filled)} d="M12 3.5c.4 3.9 2.6 6.1 6.5 6.5-3.9.4-6.1 2.6-6.5 6.5-.4-3.9-2.6-6.1-6.5-6.5 3.9-.4 6.1-2.6 6.5-6.5z" />
			<path fill={fill(filled)} d="M18.5 15.5c.15 1.4.85 2.1 2.25 2.25-1.4.15-2.1.85-2.25 2.25-.15-1.4-.85-2.1-2.25-2.25 1.4-.15 2.1-.85 2.25-2.25z" />
		</Svg>
	);
}

export function BookOpenIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<path fill={fill(filled)} d="M12 6.5C10.5 5.2 8.3 4.5 4.5 4.5v14c3.8 0 6 .7 7.5 2 1.5-1.3 3.7-2 7.5-2v-14c-3.8 0-6 .7-7.5 2z" />
			{filled ? <path className={cut} d="M12 7.5v11.5" /> : <path d="M12 6.5v14" />}
		</Svg>
	);
}

export function ConnectIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<rect fill={fill(filled)} x="4" y="4" width="6.5" height="6.5" rx="2" />
			<rect fill={fill(filled)} x="13.5" y="4" width="6.5" height="6.5" rx="2" />
			<rect fill={fill(filled)} x="4" y="13.5" width="6.5" height="6.5" rx="2" />
			<path d="M16.75 13.5v6.5M13.5 16.75H20" />
		</Svg>
	);
}

export function SettingsIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<path
				fill={fill(filled)}
				d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
			/>
			{filled ? <circle className="fill-muted stroke-muted" cx="12" cy="12" r="2.6" /> : <circle cx="12" cy="12" r="3" />}
		</Svg>
	);
}

export function SidebarIcon({ side, filled, ...props }: FillableProps & { side: "left" | "right" }) {
	const divider = side === "left" ? "M9 4.5v15" : "M15 4.5v15";
	const pane = side === "left" ? "M7 4.5h2v15H7a4 4 0 0 1-4-4v-7a4 4 0 0 1 4-4z" : "M15 4.5h2a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4h-2z";
	return (
		<Svg {...props}>
			{filled && <path fill="currentColor" d={pane} />}
			<rect x="3" y="4.5" width="18" height="15" rx="4" />
			<path d={divider} />
		</Svg>
	);
}

export function Undo2Icon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M9 15 4.5 10.5 9 6" />
			<path d="M4.5 10.5H15a4.5 4.5 0 0 1 0 9h-3" />
		</Svg>
	);
}

export function Redo2Icon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="m15 15 4.5-4.5L15 6" />
			<path d="M19.5 10.5H9a4.5 4.5 0 0 0 0 9h3" />
		</Svg>
	);
}

export function ChevronDownIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="m6 9.5 6 6 6-6" />
		</Svg>
	);
}

export function ChevronRightIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="m9.5 6 6 6-6 6" />
		</Svg>
	);
}

export function XIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
		</Svg>
	);
}

export function PlusIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M12 5v14M5 12h14" />
		</Svg>
	);
}

export function MinusIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M5 12h14" />
		</Svg>
	);
}

export function PlayIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M7.5 5.6v12.8a1 1 0 0 0 1.5.86l10.6-6.4a1 1 0 0 0 0-1.72L9 4.74a1 1 0 0 0-1.5.86z" />
		</Svg>
	);
}

export function ShareIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M12 3.5v11" />
			<path d="M8 7.5l4-4 4 4" />
			<path d="M8 10.5H6.5a2 2 0 0 0-2 2V18a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-5.5a2 2 0 0 0-2-2H16" />
		</Svg>
	);
}

export function FrameIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M8.5 4v16M15.5 4v16M4 8.5h16M4 15.5h16" />
		</Svg>
	);
}

export function CopyIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<rect x="8.5" y="8.5" width="11" height="11" rx="2.5" />
			<path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
		</Svg>
	);
}

function Thumb({ filled }: { filled?: boolean }) {
	return (
		<>
			<path
				fill={fill(filled)}
				d="M7.5 10.5 11 4.2a1.8 1.8 0 0 1 3.3 1.3L13.5 9h4.6a2 2 0 0 1 1.95 2.45l-1.6 6.5a2 2 0 0 1-1.95 1.55H5.5a1.5 1.5 0 0 1-1.5-1.5V12a1.5 1.5 0 0 1 1.5-1.5z"
			/>
			{filled ? <path className={cut} d="M7.5 11.5v7" /> : <path d="M7.5 10.5v9" />}
		</>
	);
}

export function ThumbsUpIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<Thumb filled={filled} />
		</Svg>
	);
}

export function ThumbsDownIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<g transform="rotate(180 12 12)">
				<Thumb filled={filled} />
			</g>
		</Svg>
	);
}

export function UsersIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<circle cx="9" cy="8" r="3" />
			<path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
			<path d="M16 5.3a3 3 0 0 1 0 5.4" />
			<path d="M17.5 14.5a5.5 5.5 0 0 1 3 4.5" />
		</Svg>
	);
}

export function MicIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<rect x="9" y="3.5" width="6" height="11" rx="3" />
			<path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" />
		</Svg>
	);
}

export function JoinIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<circle fill={fill(filled)} cx="9.5" cy="8" r="3.5" />
			<path fill={fill(filled)} d={filled ? "M3 19.5a6.5 6.5 0 0 1 13 0z" : "M3 19.5a6.5 6.5 0 0 1 13 0"} />
			<path d="M19 7.5v5" />
			<path d="M16.5 10h5" />
		</Svg>
	);
}

export function BrainIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<path fill={fill(filled)} d="M12 5.5A3 3 0 0 0 6.6 4.7 3 3 0 0 0 4.4 9 3.5 3.5 0 0 0 5 15.2 3 3 0 0 0 9 19.4a3 3 0 0 0 3-.9z" />
			<path fill={fill(filled)} d="M12 5.5a3 3 0 0 1 5.4-.8 3 3 0 0 1 2.2 4.3 3.5 3.5 0 0 1-.6 6.2 3 3 0 0 1-4 4.2 3 3 0 0 1-3-.9z" />
			{filled ? <path className={cut} d="M12 6.5v11" /> : <path d="M12 5.5v13" />}
		</Svg>
	);
}

export function ArrowUpIcon(props: IconProps) {
	return (
		<Svg strokeWidth={2} {...props}>
			<path d="M12 19V5.5M6.5 11 12 5.5 17.5 11" />
		</Svg>
	);
}

export function FileIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<path fill={fill(filled)} d="M7 3.5h6.5l5 5V19a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z" />
			{filled ? <path className={cut} d="M13.5 4.5V8a.5.5 0 0 0 .5.5h3.5" /> : <path d="M13.5 3.5V8a.5.5 0 0 0 .5.5h4.5" />}
		</Svg>
	);
}

export function ScanIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M4 8.5V6a2 2 0 0 1 2-2h2.5M15.5 4H18a2 2 0 0 1 2 2v2.5M20 15.5V18a2 2 0 0 1-2 2h-2.5M8.5 20H6a2 2 0 0 1-2-2v-2.5" />
		</Svg>
	);
}

export function SearchIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<circle cx="11" cy="11" r="6.5" />
			<path d="m16 16 4 4" />
		</Svg>
	);
}

export function MousePointerClickIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M9 9.2l10.4 4.2-4.4 1.5-1.5 4.4z" />
			<path d="M5.5 3.5l.7 2.2M3.5 5.5l2.2.7M3.8 10.2l2-1M10.2 3.8l-1 2" />
		</Svg>
	);
}

export function ComponentIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<path
				fill={fill(filled)}
				d="M10.94 4.56a1.5 1.5 0 0 1 2.12 0l6.38 6.38a1.5 1.5 0 0 1 0 2.12l-6.38 6.38a1.5 1.5 0 0 1-2.12 0l-6.38-6.38a1.5 1.5 0 0 1 0-2.12z"
			/>
		</Svg>
	);
}

export function RectangleHorizontalIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<rect fill={fill(filled)} x="3.5" y="6.5" width="17" height="11" rx="2.5" />
		</Svg>
	);
}

export function LayoutGridIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<rect x="4" y="4" width="6.5" height="6.5" rx="2" />
			<rect x="13.5" y="4" width="6.5" height="6.5" rx="2" />
			<rect x="4" y="13.5" width="6.5" height="6.5" rx="2" />
			<rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2" />
		</Svg>
	);
}

export function LinkIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1" />
			<path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" />
		</Svg>
	);
}

export function CheckIcon(props: IconProps) {
	return (
		<Svg strokeWidth={1.9} {...props}>
			<path d="m5 12.5 4.5 4.5L19 7.5" />
		</Svg>
	);
}

export function BookmarkIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<path fill={fill(filled)} d="M7 3.5h10a1.5 1.5 0 0 1 1.5 1.5v15.5L12 16.5l-6.5 4V5A1.5 1.5 0 0 1 7 3.5z" />
		</Svg>
	);
}

export function Trash2Icon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M4.5 6.5h15" />
			<path d="M9.5 6.5V5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 14.5 5v1.5" />
			<path d="M6.5 6.5l.8 11.6a2 2 0 0 0 2 1.9h5.4a2 2 0 0 0 2-1.9l.8-11.6" />
		</Svg>
	);
}

const folder = "M3.5 7.5a2 2 0 0 1 2-2h3.6a1.5 1.5 0 0 1 1.1.48l1.3 1.4a1.5 1.5 0 0 0 1.1.48h5.9a2 2 0 0 1 2 2v7.64a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z";
const page = "M7 3.5h6.5l5 5V19a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z";
const pageFold = "M13.5 3.5V8a.5.5 0 0 0 .5.5h4.5";
const bookmark = "M7 3.5h10a1.5 1.5 0 0 1 1.5 1.5v15.5L12 16.5l-6.5 4V5A1.5 1.5 0 0 1 7 3.5z";
const tray = "M4.5 15.5V18a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2.5";

export function ImageIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<rect fill={fill(filled)} x="3.5" y="5" width="17" height="14" rx="3" />
			{filled ? (
				<>
					<circle className="fill-muted" stroke="none" cx="9" cy="10" r="1.4" />
					<path className={cut} d="m19 15.5-2.7-2.7a1.5 1.5 0 0 0-2.1 0L8 19" />
				</>
			) : (
				<>
					<circle cx="9" cy="10" r="1.6" />
					<path d="m20.5 15.5-4.2-4.2a1.5 1.5 0 0 0-2.1 0L6.5 19" />
				</>
			)}
		</Svg>
	);
}

export function ImageOffIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M8 5h9.5a3 3 0 0 1 3 3v8.5M18.6 18.6A3 3 0 0 1 17.5 19h-11a3 3 0 0 1-3-3V8a3 3 0 0 1 1.4-2.5" />
			<path d="M6.5 19l5.5-5.5" />
			<path d="M4 4l16 16" />
		</Svg>
	);
}

export function ImagePlusIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M13 19H6.5a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3h11a3 3 0 0 1 3 3v4.5" />
			<circle cx="9" cy="10" r="1.6" />
			<path d="m15.5 12.3-1.2-1a1.5 1.5 0 0 0-2.1 0L6.5 17" />
			<path d="M18.5 15.5v5M16 18h5" />
		</Svg>
	);
}

export function SlidersHorizontalIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<path d="M4 7.5h8.5M17.5 7.5H20M4 16.5h2.5M11.5 16.5H20" />
			<circle fill={fill(filled)} cx="15" cy="7.5" r="2.5" />
			<circle fill={fill(filled)} cx="9" cy="16.5" r="2.5" />
		</Svg>
	);
}

export function BookmarkPlusIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d={bookmark} />
			<path d="M12 7.5v5M9.5 10h5" />
		</Svg>
	);
}

export function DownloadIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M12 4v10.5M8 10.5l4 4 4-4" />
			<path d={tray} />
		</Svg>
	);
}

export function FileCodeIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d={page} />
			<path d={pageFold} />
			<path d="m10 12.5-2 2 2 2M14 12.5l2 2-2 2" />
		</Svg>
	);
}

export function FileTextIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d={page} />
			<path d={pageFold} />
			<path d="M9 13h6M9 16.5h4" />
		</Svg>
	);
}

export function LibraryIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<rect x="3.5" y="4.5" width="4" height="15" rx="1.5" />
			<rect x="9" y="4.5" width="4" height="15" rx="1.5" />
			<rect x="14.3" y="5" width="4" height="14.5" rx="1.5" transform="rotate(-14 16.3 12.25)" />
		</Svg>
	);
}

export function SquareDashedIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<rect x="4" y="4" width="16" height="16" rx="3.5" strokeDasharray="2.5 3" />
		</Svg>
	);
}

export function TypeIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M5.5 7.5V6a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v1.5M12 5v14M9.5 19h5" />
		</Svg>
	);
}

export function FolderCodeIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d={folder} />
			<path d="M10.5 11 8.75 12.75 10.5 14.5M13.5 11l1.75 1.75-1.75 1.75" />
		</Svg>
	);
}

export function FolderOpenIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M3.5 17V7.5a2 2 0 0 1 2-2h3.6a1.5 1.5 0 0 1 1.1.48l1.3 1.4a1.5 1.5 0 0 0 1.1.48h4.4a2 2 0 0 1 2 2V11" />
			<path d="M5.6 18.5h11.3a2 2 0 0 0 1.85-1.25l1.9-4.6a1.2 1.2 0 0 0-1.1-1.65H8a2 2 0 0 0-1.85 1.25L3.5 17.5" />
		</Svg>
	);
}

export function FolderSearchIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d={folder} />
			<circle cx="11.5" cy="12.3" r="2.3" />
			<path d="m13.2 14 1.8 1.8" />
		</Svg>
	);
}

export function PencilIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M15.2 5.3a2.1 2.1 0 0 1 3 3L8.5 18l-4 1.5 1.5-4z" />
			<path d="M13.5 7l3.5 3.5" />
		</Svg>
	);
}

export function MessageSquarePlusIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M12 4.5c4.7 0 8.5 3.13 8.5 7s-3.8 7-8.5 7c-1 0-1.97-.14-2.86-.4L4.5 19.5l1.3-3.5C4.68 14.8 3.5 13.2 3.5 11.5c0-3.87 3.8-7 8.5-7z" />
			<path d="M12 8.75v5.5M9.25 11.5h5.5" />
		</Svg>
	);
}

export function LockIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<rect x="5" y="10.5" width="14" height="10" rx="3" />
			<path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
		</Svg>
	);
}

export function RocketIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M12 3.5c3 1.8 4.5 4.8 4.5 8.5v4.5h-9V12c0-3.7 1.5-6.7 4.5-8.5z" />
			<circle cx="12" cy="10" r="1.5" />
			<path d="M7.5 13 5 15v2.5l2.5-1M16.5 13l2.5 2v2.5l-2.5-1M10.5 19.5h3" />
		</Svg>
	);
}

export function SquareIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<rect fill="currentColor" x="6.5" y="6.5" width="11" height="11" rx="2.5" />
		</Svg>
	);
}

export function LoaderIcon(props: IconProps) {
	return (
		<Svg strokeWidth={1.9} {...props}>
			<path d="M12 3.5v3" />
			<path d="m18 6-2.1 2.1" opacity="0.88" />
			<path d="M20.5 12h-3" opacity="0.76" />
			<path d="m18 18-2.1-2.1" opacity="0.64" />
			<path d="M12 20.5v-3" opacity="0.52" />
			<path d="m6 18 2.1-2.1" opacity="0.4" />
			<path d="M3.5 12h3" opacity="0.3" />
			<path d="m6 6 2.1 2.1" opacity="0.2" />
		</Svg>
	);
}

export function CircleIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<circle cx="12" cy="12" r="7.5" />
		</Svg>
	);
}

export function ChevronUpIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="m6 14.5 6-6 6 6" />
		</Svg>
	);
}

export function UnlinkIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="m15.5 13.5 3.2-3.2a4 4 0 0 0-5.66-5.66l-1.5 1.5" />
			<path d="m8.5 10.5-3.2 3.2a4 4 0 0 0 5.66 5.66l1.5-1.5" />
			<path d="M8.5 3.5v2M3.5 8.5h2M15.5 20.5v-2M20.5 15.5h-2" />
		</Svg>
	);
}

export function LayoutTemplateIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<rect fill={fill(filled)} x="3.5" y="4" width="17" height="16" rx="3" />
			{filled ? <path className="stroke-bubble" d="M4.5 9.5h15M10 10.5V19" /> : <path d="M3.5 9.5h17M10 9.5V20" />}
		</Svg>
	);
}

export function SmartphoneIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<rect fill={fill(filled)} x="7" y="3" width="10" height="18" rx="3" />
			<path className={filled ? "stroke-bubble" : undefined} d="M11 18h2" />
		</Svg>
	);
}

export function MonitorIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<rect fill={fill(filled)} x="3" y="4.5" width="18" height="12" rx="2.5" />
			<path d="M9 20h6M12 16.5V20" />
		</Svg>
	);
}

export function LayoutDashboardIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg fill={fill(filled)} {...props}>
			<rect x="3.5" y="3.5" width="7" height="9" rx="2" />
			<rect x="13.5" y="3.5" width="7" height="5" rx="2" />
			<rect x="13.5" y="11.5" width="7" height="9" rx="2" />
			<rect x="3.5" y="15.5" width="7" height="5" rx="2" />
		</Svg>
	);
}

export function PresentationIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<rect fill={fill(filled)} x="3.5" y="4" width="17" height="12" rx="2.5" />
			<path d="M12 16v4M8.5 20h7" />
		</Svg>
	);
}

export function ScanSearchIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M4 8.5V6a2 2 0 0 1 2-2h2.5M15.5 4H18a2 2 0 0 1 2 2v2.5M20 15.5V18a2 2 0 0 1-2 2h-2.5M8.5 20H6a2 2 0 0 1-2-2v-2.5" />
			<circle cx="11.5" cy="11.5" r="3" />
			<path d="m13.7 13.7 2.3 2.3" />
		</Svg>
	);
}

export function PenToolIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M12 3.5 6.5 9.8l2 6.2h7l2-6.2z" />
			<path d="M12 3.5v6" />
			<circle cx="12" cy="11" r="1.4" />
			<path d="M8.5 20h7" />
		</Svg>
	);
}

export function PaletteIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M12 20.5a8.5 8.5 0 1 1 8.5-8.5c0 2.2-1.8 3.5-3.8 3.5h-1.6a1.6 1.6 0 0 0-1.2 2.7l.2.2a1.3 1.3 0 0 1-1 2.1z" />
			<circle fill="currentColor" stroke="none" cx="8" cy="11.5" r="1" />
			<circle fill="currentColor" stroke="none" cx="11" cy="7.8" r="1" />
			<circle fill="currentColor" stroke="none" cx="15.3" cy="8.8" r="1" />
		</Svg>
	);
}

export function EyeIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M2.5 12c2-4 5.4-6.5 9.5-6.5s7.5 2.5 9.5 6.5c-2 4-5.4 6.5-9.5 6.5S4.5 16 2.5 12z" />
			<circle cx="12" cy="12" r="3" />
		</Svg>
	);
}

export function CameraIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<rect x="3.5" y="7" width="17" height="12.5" rx="3" />
			<path d="M8.5 7l1.2-1.9a1.5 1.5 0 0 1 1.3-.7h2a1.5 1.5 0 0 1 1.3.7L15.5 7" />
			<circle cx="12" cy="13" r="3.2" />
		</Svg>
	);
}

export function FolderTreeIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<rect x="13.5" y="4" width="7" height="5" rx="1.5" />
			<rect x="13.5" y="15" width="7" height="5" rx="1.5" />
			<path d="M4.5 3.5v12.5a1.5 1.5 0 0 0 1.5 1.5h7.5M4.5 6.5h9" />
		</Svg>
	);
}

export function GlobeIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<circle cx="12" cy="12" r="8.5" />
			<path d="M3.5 12h17" />
			<path d="M12 3.5c2.3 2.4 3.5 5.2 3.5 8.5s-1.2 6.1-3.5 8.5c-2.3-2.4-3.5-5.2-3.5-8.5s1.2-6.1 3.5-8.5z" />
		</Svg>
	);
}

export function WrenchIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M14.6 6.4a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3-3a5.5 5.5 0 0 1-7.2 7.2l-6 6a2.1 2.1 0 0 1-3-3l6-6a5.5 5.5 0 0 1 7.2-7.2z" />
		</Svg>
	);
}

export function LocateFixedIcon({ filled, ...props }: FillableProps) {
	return (
		<Svg {...props}>
			<circle cx="12" cy="12" r="6" />
			<path d="M12 3.5V6M12 18v2.5M3.5 12H6M18 12h2.5" />
			<circle fill="currentColor" cx="12" cy="12" r={filled ? 3 : 1.5} />
		</Svg>
	);
}

export function MousePointer2Icon(props: IconProps) {
	return (
		<svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
			<path
				fill="currentColor"
				stroke="rgb(0 0 0 / 0.4)"
				strokeWidth={1.2}
				strokeLinejoin="round"
				d="M5 4.2a.6.6 0 0 1 .8-.75l13.4 5.4a.6.6 0 0 1-.06 1.13l-5.5 1.6a1.5 1.5 0 0 0-1 1l-1.6 5.5a.6.6 0 0 1-1.13.06z"
			/>
		</svg>
	);
}

export function MoonIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<path d="M19.5 14.2A7.5 7.5 0 0 1 9.8 4.5a7.5 7.5 0 1 0 9.7 9.7z" />
		</Svg>
	);
}

export function SunIcon(props: IconProps) {
	return (
		<Svg {...props}>
			<circle cx="12" cy="12" r="3.8" />
			<path d="M12 2.8v1.7M12 19.5v1.7M2.8 12h1.7M19.5 12h1.7M5.5 5.5l1.2 1.2M17.3 17.3l1.2 1.2M5.5 18.5l1.2-1.2M17.3 6.7l1.2-1.2" />
		</Svg>
	);
}
