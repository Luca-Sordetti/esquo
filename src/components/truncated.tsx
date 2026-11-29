import { useLayoutEffect, useRef, useState } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export function Truncated({ text, className }: { text: string; className?: string }) {
	const ref = useRef<HTMLSpanElement>(null);
	const [clipped, setClipped] = useState(false);

	useLayoutEffect(() => {
		const element = ref.current;
		if (!element) return;
		const measure = () => setClipped(element.scrollWidth > element.clientWidth + 1);
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, [text]);

	return (
		<Tooltip disabled={!clipped}>
			<TooltipTrigger delay={400} render={<span ref={ref} className={cn("min-w-0 truncate", className)} />}>
				{text}
			</TooltipTrigger>
			<TooltipContent className="max-w-sm break-words">{text}</TooltipContent>
		</Tooltip>
	);
}
