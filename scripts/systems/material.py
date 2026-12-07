import sys

from convert import build, props, text, variant
from kit import kit

light = {
    "primary": "#6750a4",
    "on-primary": "#ffffff",
    "primary-container": "#eaddff",
    "on-primary-container": "#21005d",
    "secondary": "#625b71",
    "on-secondary": "#ffffff",
    "secondary-container": "#e8def8",
    "on-secondary-container": "#1d192b",
    "tertiary": "#7d5260",
    "on-tertiary": "#ffffff",
    "tertiary-container": "#ffd8e4",
    "on-tertiary-container": "#31111d",
    "error": "#b3261e",
    "on-error": "#ffffff",
    "error-container": "#f9dedc",
    "on-error-container": "#410e0b",
    "surface": "#fef7ff",
    "on-surface": "#1d1b20",
    "on-surface-variant": "#49454f",
    "surface-container-lowest": "#ffffff",
    "surface-container-low": "#f7f2fa",
    "surface-container": "#f3edf7",
    "surface-container-high": "#ece6f0",
    "surface-container-highest": "#e6e0e9",
    "outline": "#79747e",
    "outline-variant": "#cac4d0",
}
dark = {
    "primary": "#d0bcff",
    "on-primary": "#381e72",
    "primary-container": "#4f378b",
    "on-primary-container": "#eaddff",
    "secondary": "#ccc2dc",
    "on-secondary": "#332d41",
    "secondary-container": "#4a4458",
    "on-secondary-container": "#e8def8",
    "tertiary": "#efb8c8",
    "on-tertiary": "#492532",
    "tertiary-container": "#633b48",
    "on-tertiary-container": "#ffd8e4",
    "error": "#f2b8b5",
    "on-error": "#601410",
    "error-container": "#8c1d18",
    "on-error-container": "#f9dedc",
    "surface": "#141218",
    "on-surface": "#e6e0e9",
    "on-surface-variant": "#cac4d0",
    "surface-container-lowest": "#0f0d13",
    "surface-container-low": "#1d1b20",
    "surface-container": "#211f26",
    "surface-container-high": "#2b2930",
    "surface-container-highest": "#36343b",
    "outline": "#938f99",
    "outline-variant": "#49454f",
}
tokens = {}
for name, value in light.items():
    tokens[f"--color-{name}"] = value
    tokens[f"dark:--color-{name}"] = dark[name]
tokens.update(
    {
        "--font-sans": "'Roboto', ui-sans-serif, system-ui, sans-serif",
        "google:Roboto": "wght@100..900",
        "--radius-xs": "4px",
        "--radius-sm": "8px",
        "--radius-md": "12px",
        "--radius-lg": "16px",
        "--radius-xl": "28px",
        "--shadow-level1": "0 1px 2px rgb(0 0 0 / 0.3), 0 1px 3px 1px rgb(0 0 0 / 0.15)",
        "--shadow-level2": "0 1px 2px rgb(0 0 0 / 0.3), 0 2px 6px 2px rgb(0 0 0 / 0.15)",
        "--shadow-level3": "0 1px 3px rgb(0 0 0 / 0.3), 0 4px 8px 3px rgb(0 0 0 / 0.15)",
    }
)


BUTTON = f"""<button data-id="m3-button" props="{props({"label": text("m3-button-label", "Button"), "style": variant(["filled", "tonal", "outlined", "text", "elevated"]), "state": variant(["enabled", "disabled"])})}" class="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-primary px-6 font-sans text-sm font-medium tracking-[0.1px] text-on-primary transition-[box-shadow,background-color] duration-200 ease-out hover:shadow-level1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-[style=tonal]:bg-secondary-container data-[style=tonal]:text-on-secondary-container data-[style=outlined]:border data-[style=outlined]:border-outline data-[style=outlined]:bg-transparent data-[style=outlined]:text-primary data-[style=outlined]:hover:bg-primary/8 data-[style=outlined]:hover:shadow-none data-[style=text]:bg-transparent data-[style=text]:px-3 data-[style=text]:text-primary data-[style=text]:hover:bg-primary/8 data-[style=text]:hover:shadow-none data-[style=elevated]:bg-surface-container-low data-[style=elevated]:text-primary data-[style=elevated]:shadow-level1 data-[style=elevated]:hover:shadow-level2 data-[state=disabled]:pointer-events-none data-[state=disabled]:bg-on-surface/12 data-[state=disabled]:text-on-surface/38 data-[state=disabled]:shadow-none" type="button"><span data-id="m3-button-label">Button</span></button>"""

FAB = f"""<button data-id="m3-fab" props="{props({"size": variant(["regular", "small", "large"])})}" class="grid size-14 place-items-center rounded-lg bg-primary-container text-on-primary-container shadow-level3 transition-shadow duration-200 ease-out hover:shadow-level2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-[size=small]:size-10 data-[size=small]:rounded-md data-[size=large]:size-24 data-[size=large]:rounded-xl" aria-label="Create" type="button">
  <svg data-id="m3-fab-icon" class="size-6 in-data-[size=large]:size-9" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" viewBox="0 0 24 24">
    <path data-id="m3-fab-path" d="M12 5v14M5 12h14"></path>
  </svg>
</button>"""

FIELD = f"""<div data-id="m3-field" props="{props({"label": text("m3-field-label", "Email"), "supporting": text("m3-field-supporting", "We never share your email"), "state": variant(["enabled", "focused", "error"])})}" class="flex w-72 flex-col gap-1 font-sans">
  <div data-id="m3-field-box" class="relative">
    <input data-id="m3-field-input" class="h-14 w-full rounded-xs border border-outline bg-transparent px-4 text-base text-on-surface outline-none transition-colors duration-150 ease-out placeholder:text-on-surface-variant focus:border-2 focus:border-primary in-data-[state=focused]:border-2 in-data-[state=focused]:border-primary in-data-[state=error]:border-2 in-data-[state=error]:border-error" aria-label="Email" placeholder="name@example.com" type="email" />
    <span data-id="m3-field-label" class="absolute -top-2 left-3 bg-surface px-1 text-xs text-on-surface-variant in-data-[state=focused]:text-primary in-data-[state=error]:text-error">Email</span>
  </div>
  <p data-id="m3-field-supporting" class="px-4 text-xs text-on-surface-variant in-data-[state=error]:text-error">We never share your email</p>
</div>"""

CHIP = f"""<button data-id="m3-chip" props="{props({"label": text("m3-chip-label", "Filter"), "state": variant(["default", "selected"])})}" class="inline-flex h-8 items-center gap-2 rounded-sm border border-outline-variant px-4 font-sans text-sm font-medium text-on-surface-variant transition-colors duration-150 ease-out hover:bg-on-surface-variant/8 data-[state=selected]:border-transparent data-[state=selected]:bg-secondary-container data-[state=selected]:pl-2 data-[state=selected]:text-on-secondary-container" aria-pressed="false" type="button">
  <svg data-id="m3-chip-check" class="hidden size-[18px] in-data-[state=selected]:block" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24">
    <path data-id="m3-chip-check-path" d="m5 12.5 4.5 4.5L19 7.5"></path>
  </svg>
  <span data-id="m3-chip-label">Filter</span>
</button>"""

SWITCH = f"""<button data-id="m3-switch" props="{props({"checked": variant(["on", "off"])})}" class="inline-flex h-8 w-[52px] shrink-0 items-center rounded-full border-2 border-primary bg-primary px-0.5 transition-colors duration-200 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-[checked=off]:border-outline data-[checked=off]:bg-surface-container-highest" aria-checked="true" aria-label="Wi-Fi" role="switch" type="button"><span data-id="m3-switch-handle" class="block size-6 translate-x-5 rounded-full bg-on-primary transition-[transform,width,height,background-color] duration-200 ease-out in-data-[checked=off]:ml-1 in-data-[checked=off]:size-4 in-data-[checked=off]:translate-x-0 in-data-[checked=off]:bg-outline"></span></button>"""

CARD = f"""<div data-id="m3-card" props="{props({"style": variant(["elevated", "filled", "outlined"]), "title": text("m3-card-title", "Weekend in Lisbon"), "body": text("m3-card-body", "Three days of tiled streets, pastéis de nata and sunsets over the Tagus.")})}" class="flex w-[340px] flex-col gap-4 rounded-md bg-surface-container-low p-4 font-sans text-on-surface shadow-level1 data-[style=filled]:bg-surface-container-highest data-[style=filled]:shadow-none data-[style=outlined]:border data-[style=outlined]:border-outline-variant data-[style=outlined]:bg-surface data-[style=outlined]:shadow-none">
  <div data-id="m3-card-text" class="flex flex-col gap-1">
    <h3 data-id="m3-card-title" class="text-xl leading-7">Weekend in Lisbon</h3>
    <p data-id="m3-card-body" class="text-sm leading-5 tracking-[0.25px] text-on-surface-variant">Three days of tiled streets, pastéis de nata and sunsets over the Tagus.</p>
  </div>
  <div data-id="m3-card-actions" class="flex justify-end gap-2">
    <instance data-id="m3-card-secondary" component="m3-button" props="{props({"label": "Share", "style": "outlined"})}"></instance>
    <instance data-id="m3-card-primary" component="m3-button" props="{props({"label": "Book"})}"></instance>
  </div>
</div>"""

DIALOG = f"""<section data-id="m3-dialog" props="{props({"headline": text("m3-dialog-headline", "Reset settings?"), "supporting": text("m3-dialog-supporting", "This will reset your app preferences back to their default settings.")})}" class="flex w-[312px] flex-col gap-4 rounded-xl bg-surface-container-high p-6 font-sans text-on-surface shadow-level3" aria-labelledby="m3-dialog-headline" aria-modal="true" role="dialog">
  <h2 data-id="m3-dialog-headline" class="text-2xl leading-8">Reset settings?</h2>
  <p data-id="m3-dialog-supporting" class="text-sm leading-5 tracking-[0.25px] text-on-surface-variant">This will reset your app preferences back to their default settings.</p>
  <div data-id="m3-dialog-actions" class="flex justify-end gap-2 pt-2">
    <instance data-id="m3-dialog-cancel" component="m3-button" props="{props({"label": "Cancel", "style": "text"})}"></instance>
    <instance data-id="m3-dialog-confirm" component="m3-button" props="{props({"label": "Accept", "style": "text"})}"></instance>
  </div>
</section>"""

S = {
    "font": "font-sans",
    "fg": "text-on-surface",
    "muted": "text-on-surface-variant",
    "border": "border-outline-variant",
    "field": "border-outline",
    "height": "h-14",
    "radius": "rounded-xs",
    "item_radius": "rounded-full",
    "panel_radius": "rounded-md",
    "badge_radius": "rounded-sm",
    "check_radius": "rounded-[2px]",
    "check_border": "border-2 border-on-surface-variant",
    "text": "text-sm tracking-[0.25px]",
    "small": "text-xs tracking-[0.4px]",
    "focus": "focus:border-2 focus:border-primary",
    "open_border": "border-2 border-primary",
    "danger_text": "text-error",
    "danger_border": "border-2 border-error",
    "hover": "hover:bg-on-surface/8",
    "selected": "bg-secondary-container text-on-secondary-container",
    "primary": "bg-primary",
    "primary_border": "border-primary",
    "on_primary": "text-on-primary",
    "menu": "rounded-xs bg-surface-container text-on-surface shadow-level2",
    "avatar": "bg-primary-container text-on-primary-container",
    "tones": {
        "primary": "bg-primary-container text-on-primary-container",
        "secondary": "bg-secondary-container text-on-secondary-container",
        "tertiary": "bg-tertiary-container text-on-tertiary-container",
        "error": "bg-error-container text-on-error-container",
    },
    "alerts": {
        "info": ("border-transparent bg-secondary-container text-on-secondary-container", False),
        "error": ("border-transparent bg-error-container text-on-error-container", True),
    },
    "sidebar": "bg-surface-container-low",
    "status": ("m3-badge", {"label": "Paid", "tone": "primary"}, {"label": "Pending", "tone": "tertiary"}),
    "table_head": "bg-surface-container",
    "track": "bg-secondary-container",
    "thumb": "bg-primary",
    "tooltip": "rounded-xs bg-on-surface text-surface",
    "separator": "bg-outline-variant",
    "toast": "rounded-xs bg-on-surface text-surface shadow-level3",
    "toast_action": "inline-flex h-9 shrink-0 items-center rounded-full px-3 text-sm font-medium text-primary-container transition-colors hover:bg-surface/10",
}

THEME = {
    "bg": "bg-surface",
    "fg": "text-on-surface",
    "font": "font-sans",
    "muted": "text-on-surface-variant",
    "border": "border-outline-variant",
    "subtle": "bg-surface-container",
    "surface": "bg-surface-container-low",
    "type": [
        ("text-[57px] leading-16 tracking-[-0.25px]", "Display large · 57/64", "Display large"),
        ("text-[45px] leading-[52px]", "Display medium · 45/52", "Display medium"),
        ("text-[32px] leading-10", "Headline large · 32/40", "Headline large"),
        ("text-2xl leading-8", "Headline small · 24/32", "Headline small"),
        ("text-[22px] leading-7", "Title large · 22/28", "Title large"),
        ("text-base font-medium leading-6 tracking-[0.15px]", "Title medium · 16/24", "Title medium"),
        ("text-base leading-6 tracking-[0.5px]", "Body large · 16/24", "Body large keeps long text comfortable to read."),
        ("text-sm leading-5 tracking-[0.25px]", "Body medium · 14/20", "Body medium is the default for most UI text."),
        ("text-sm font-medium leading-5 tracking-[0.1px]", "Label large · 14/20", "Label large"),
        ("text-xs font-medium leading-4 tracking-[0.5px]", "Label medium · 12/16", "Label medium"),
    ],
}

build(
    sys.argv[1],
    "material",
    "Material 3",
    "Google's open design system: tonal color roles, rounded shapes and elevation through surface containers.",
    tokens,
    [
        ("Button", 120, "Filled for the main action, tonal and outlined for secondary ones, text for the least emphasis.", BUTTON),
        ("FAB", 96, "The primary action of a screen, floating above content.", FAB),
        ("Text field", 288, "Outlined text entry with a floating label and supporting text.", FIELD),
        ("Filter chip", 120, "Toggle filters on a set of content.", CHIP),
        ("Switch", 120, "Toggle a single setting on or off.", SWITCH),
        *kit("m3", S, skip=("Field",)),
        ("Card", 340, "Content and actions about a single subject.", CARD),
        ("Dialog", 312, "Important prompts that block the app until answered.", DIALOG),
    ],
    THEME,
)
