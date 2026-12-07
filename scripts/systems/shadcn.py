import json
import sys

from convert import build, props, text, variant
from kit import kit

light = {
    "background": "oklch(1 0 0)",
    "foreground": "oklch(0.145 0 0)",
    "card": "oklch(1 0 0)",
    "card-foreground": "oklch(0.145 0 0)",
    "popover": "oklch(1 0 0)",
    "popover-foreground": "oklch(0.145 0 0)",
    "primary": "oklch(0.205 0 0)",
    "primary-foreground": "oklch(0.985 0 0)",
    "secondary": "oklch(0.97 0 0)",
    "secondary-foreground": "oklch(0.205 0 0)",
    "muted": "oklch(0.97 0 0)",
    "muted-foreground": "oklch(0.556 0 0)",
    "accent": "oklch(0.97 0 0)",
    "accent-foreground": "oklch(0.205 0 0)",
    "destructive": "oklch(0.577 0.245 27.325)",
    "border": "oklch(0.922 0 0)",
    "input": "oklch(0.922 0 0)",
    "ring": "oklch(0.708 0 0)",
}
dark = {
    "background": "oklch(0.145 0 0)",
    "foreground": "oklch(0.985 0 0)",
    "card": "oklch(0.205 0 0)",
    "card-foreground": "oklch(0.985 0 0)",
    "popover": "oklch(0.205 0 0)",
    "popover-foreground": "oklch(0.985 0 0)",
    "primary": "oklch(0.922 0 0)",
    "primary-foreground": "oklch(0.205 0 0)",
    "secondary": "oklch(0.269 0 0)",
    "secondary-foreground": "oklch(0.985 0 0)",
    "muted": "oklch(0.269 0 0)",
    "muted-foreground": "oklch(0.708 0 0)",
    "accent": "oklch(0.269 0 0)",
    "accent-foreground": "oklch(0.985 0 0)",
    "destructive": "oklch(0.704 0.191 22.216)",
    "border": "oklch(1 0 0 / 10%)",
    "input": "oklch(1 0 0 / 15%)",
    "ring": "oklch(0.556 0 0)",
}
tokens = {}
for name, value in light.items():
    tokens[f"--color-{name}"] = value
    tokens[f"dark:--color-{name}"] = dark[name]
tokens.update(
    {
        "--font-sans": "'Geist', ui-sans-serif, system-ui, sans-serif",
        "--font-mono": "'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
        "google:Geist": "wght@100..900",
        "google:Geist Mono": "wght@100..900",
        "--radius-sm": "6px",
        "--radius-md": "8px",
        "--radius-lg": "10px",
        "--radius-xl": "14px",
    }
)


BUTTON = f"""<button data-id="sh-button" props="{props({"label": text("sh-button-label", "Button"), "variant": variant(["default", "secondary", "outline", "ghost", "destructive", "link"]), "size": variant(["default", "sm", "lg"]), "state": variant(["default", "disabled"])})}" class="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 font-sans text-sm font-medium whitespace-nowrap text-primary-foreground shadow-xs transition-all outline-none hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[variant=secondary]:bg-secondary data-[variant=secondary]:text-secondary-foreground data-[variant=secondary]:hover:bg-secondary/80 data-[variant=outline]:border data-[variant=outline]:border-border data-[variant=outline]:bg-background data-[variant=outline]:text-foreground data-[variant=outline]:hover:bg-accent data-[variant=outline]:hover:text-accent-foreground dark:data-[variant=outline]:border-input dark:data-[variant=outline]:bg-input/30 dark:data-[variant=outline]:hover:bg-input/50 data-[variant=ghost]:bg-transparent data-[variant=ghost]:text-foreground data-[variant=ghost]:shadow-none data-[variant=ghost]:hover:bg-accent data-[variant=ghost]:hover:text-accent-foreground dark:data-[variant=ghost]:hover:bg-accent/50 data-[variant=destructive]:bg-destructive data-[variant=destructive]:text-white data-[variant=destructive]:hover:bg-destructive/90 dark:data-[variant=destructive]:bg-destructive/60 data-[variant=link]:bg-transparent data-[variant=link]:text-primary data-[variant=link]:underline-offset-4 data-[variant=link]:shadow-none data-[variant=link]:hover:underline data-[size=sm]:h-8 data-[size=sm]:gap-1.5 data-[size=sm]:px-3 data-[size=lg]:h-10 data-[size=lg]:px-6 data-[state=disabled]:pointer-events-none data-[state=disabled]:opacity-50" type="button"><span data-id="sh-button-label">Button</span></button>"""

BADGE = f"""<span data-id="sh-badge" props="{props({"label": text("sh-badge-label", "Badge"), "variant": variant(["default", "secondary", "destructive", "outline"])})}" class="inline-flex w-fit shrink-0 items-center justify-center gap-1 rounded-md border border-transparent bg-primary px-2 py-0.5 font-sans text-xs font-medium whitespace-nowrap text-primary-foreground data-[variant=secondary]:bg-secondary data-[variant=secondary]:text-secondary-foreground data-[variant=destructive]:bg-destructive data-[variant=destructive]:text-white dark:data-[variant=destructive]:bg-destructive/60 data-[variant=outline]:border-border data-[variant=outline]:bg-transparent data-[variant=outline]:text-foreground"><span data-id="sh-badge-label">Badge</span></span>"""

INPUT = f"""<input data-id="sh-input" props="{props({"state": variant(["default", "focus", "invalid", "disabled"])})}" class="h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 font-sans text-sm text-foreground shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30 data-[state=focus]:border-ring data-[state=focus]:ring-[3px] data-[state=focus]:ring-ring/50 data-[state=invalid]:border-destructive data-[state=invalid]:ring-[3px] data-[state=invalid]:ring-destructive/20 dark:data-[state=invalid]:ring-destructive/40 data-[state=disabled]:pointer-events-none data-[state=disabled]:opacity-50" aria-label="Email" placeholder="Email" type="email" />"""

SWITCH = f"""<button data-id="sh-switch" props="{props({"checked": variant(["on", "off"])})}" class="inline-flex h-[1.15rem] w-8 shrink-0 items-center rounded-full border border-transparent bg-primary shadow-xs transition-all outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[checked=off]:bg-input dark:data-[checked=off]:bg-input/80" aria-checked="true" aria-label="Airplane mode" role="switch" type="button"><span data-id="sh-switch-thumb" class="pointer-events-none block size-4 translate-x-[calc(100%-2px)] rounded-full bg-background ring-0 transition-transform dark:bg-primary-foreground in-data-[checked=off]:translate-x-0 dark:in-data-[checked=off]:bg-foreground"></span></button>"""

TRIGGER = "inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap text-foreground transition-[color,box-shadow] dark:text-muted-foreground {active}"


def active(name):
    return f"in-data-[active={name}]:bg-background in-data-[active={name}]:shadow-sm dark:in-data-[active={name}]:border-input dark:in-data-[active={name}]:bg-input/30 dark:in-data-[active={name}]:text-foreground"


TABS = f"""<div data-id="sh-tabs" props="{props({"active": variant(["first", "second", "third"]), "first": text("sh-tabs-1", "Account"), "second": text("sh-tabs-2", "Password"), "third": text("sh-tabs-3", "Team")})}" class="inline-flex h-9 w-fit items-center justify-center rounded-lg bg-muted p-[3px] font-sans text-muted-foreground" role="tablist">
  <button data-id="sh-tabs-1" class="{TRIGGER.format(active=active("first"))}" role="tab" type="button">Account</button>
  <button data-id="sh-tabs-2" class="{TRIGGER.format(active=active("second"))}" role="tab" type="button">Password</button>
  <button data-id="sh-tabs-3" class="{TRIGGER.format(active=active("third"))}" role="tab" type="button">Team</button>
</div>"""

CARD = f"""<div data-id="sh-card" props="{props({"title": text("sh-card-title", "Create project"), "description": text("sh-card-description", "Deploy your new project in one click.")})}" class="flex w-[350px] flex-col gap-6 rounded-xl border border-border bg-card py-6 font-sans text-card-foreground shadow-sm">
  <div data-id="sh-card-header" class="grid gap-1.5 px-6">
    <div data-id="sh-card-title" class="leading-none font-semibold">Create project</div>
    <div data-id="sh-card-description" class="text-sm text-muted-foreground">Deploy your new project in one click.</div>
  </div>
  <div data-id="sh-card-content" class="flex flex-col gap-2 px-6">
    <label data-id="sh-card-label" class="text-sm leading-none font-medium">Name</label>
    <instance data-id="sh-card-input" component="sh-input"></instance>
  </div>
  <div data-id="sh-card-footer" class="flex items-center justify-between px-6">
    <instance data-id="sh-card-cancel" component="sh-button" props="{props({"label": "Cancel", "variant": "outline"})}"></instance>
    <instance data-id="sh-card-deploy" component="sh-button" props="{props({"label": "Deploy"})}"></instance>
  </div>
</div>"""

DIALOG = f"""<section data-id="sh-dialog" props="{props({"title": text("sh-dialog-title", "Are you absolutely sure?"), "description": text("sh-dialog-description", "This action cannot be undone. This will permanently delete your account.")})}" class="grid w-[512px] gap-4 rounded-lg border border-border bg-background p-6 font-sans text-foreground shadow-lg" aria-labelledby="sh-dialog-title" aria-modal="true" role="dialog">
  <div data-id="sh-dialog-header" class="flex flex-col gap-2 text-left">
    <h2 data-id="sh-dialog-title" class="text-lg leading-none font-semibold">Are you absolutely sure?</h2>
    <p data-id="sh-dialog-description" class="text-sm text-muted-foreground">This action cannot be undone. This will permanently delete your account.</p>
  </div>
  <div data-id="sh-dialog-footer" class="flex justify-end gap-2">
    <instance data-id="sh-dialog-cancel" component="sh-button" props="{props({"label": "Cancel", "variant": "outline"})}"></instance>
    <instance data-id="sh-dialog-confirm" component="sh-button" props="{props({"label": "Continue"})}"></instance>
  </div>
</section>"""

S = {
    "font": "font-sans",
    "fg": "text-foreground",
    "muted": "text-muted-foreground",
    "border": "border-border",
    "field": "border-input",
    "height": "h-9",
    "radius": "rounded-md",
    "item_radius": "rounded-sm",
    "panel_radius": "rounded-lg",
    "badge_radius": "rounded-md",
    "check_radius": "rounded-[4px]",
    "check_border": "border-input",
    "text": "text-sm",
    "small": "text-xs",
    "focus": "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30",
    "open_border": "border-ring ring-[3px] ring-ring/50",
    "danger_text": "text-destructive",
    "danger_border": "border-destructive ring-[3px] ring-destructive/20",
    "hover": "hover:bg-accent hover:text-accent-foreground",
    "selected": "bg-accent text-accent-foreground",
    "primary": "bg-primary",
    "primary_border": "border-primary",
    "on_primary": "text-primary-foreground",
    "menu": "rounded-md border border-border bg-popover text-popover-foreground shadow-md",
    "avatar": "bg-muted text-muted-foreground",
    "alerts": {
        "default": ("border-border bg-card text-card-foreground", False),
        "destructive": ("border-border bg-card text-destructive", True),
    },
    "sidebar": "bg-background",
    "status": ("sh-badge", {"label": "Paid", "variant": "secondary"}, {"label": "Pending", "variant": "outline"}),
    "table_head": "bg-muted/50",
    "track": "bg-primary/20",
    "thumb": "bg-background",
    "tooltip": "rounded-md bg-primary text-primary-foreground",
    "separator": "bg-border",
    "toast": "rounded-lg border border-border bg-popover text-popover-foreground shadow-lg",
    "toast_action": "inline-flex h-8 shrink-0 items-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90",
}

THEME = {
    "bg": "bg-background",
    "fg": "text-foreground",
    "font": "font-sans",
    "muted": "text-muted-foreground",
    "border": "border-border",
    "subtle": "bg-muted",
    "surface": "bg-card",
    "type": [
        ("text-4xl font-extrabold tracking-tight", "h1 · 36 / extrabold", "Taxing Laughter: The Joke Tax Chronicles"),
        ("text-3xl font-semibold tracking-tight", "h2 · 30 / semibold", "The People of the Kingdom"),
        ("text-2xl font-semibold tracking-tight", "h3 · 24 / semibold", "The Joke Tax"),
        ("text-xl font-semibold tracking-tight", "h4 · 20 / semibold", "People stopped telling jokes"),
        ("text-base leading-7", "p · 16 / regular", "The king, seeing how much happier his subjects were, realized the error of his ways and repealed the joke tax."),
        ("text-sm font-medium", "small · 14 / medium", "Email address"),
        ("text-sm text-muted-foreground", "muted · 14", "Enter your email address."),
        ("font-mono text-sm", "code · Geist Mono 14", "npx shadcn@latest add button"),
    ],
}

build(
    sys.argv[1],
    "shadcn",
    "shadcn/ui",
    "Neutral, accessible components with quiet borders, one primary color and generous focus rings.",
    tokens,
    [
        ("Button", 120, "Actions. One default button per view; secondary, outline and ghost for the rest.", BUTTON),
        ("Badge", 80, "Short labels for status and counts.", BADGE),
        ("Input", 320, "Single-line text entry. Pair with a label.", INPUT),
        ("Switch", 120, "Settings that apply immediately.", SWITCH),
        ("Tabs", 320, "Switch between views of the same context.", TABS),
        *kit("sh", S),
        ("Card", 350, "Groups related content and actions.", CARD),
        ("Dialog", 512, "Interrupts to confirm or collect input. Keep it short.", DIALOG),
    ],
    THEME,
)
