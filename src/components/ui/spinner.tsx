import { cn } from "cn"
import { LoaderIcon as Loader2Icon } from "@/components/icons"
import { t } from "@/lib/i18n"

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <Loader2Icon data-slot="spinner" role="status" aria-label={t("Loading")} className={cn("size-4 animate-spin", className)} {...props} />
  )
}

export { Spinner }
