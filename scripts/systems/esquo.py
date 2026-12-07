import sys

from convert import build, tokens_from_outline
from kit import kit

TOKENS = """
--color-blue: #2f7cf6 (dark: #3b82f6)
--color-blue-hover: #1f6ae0 (dark: #2563d9)
--color-bubble: #eef1fb (dark: #1b2436)
--color-danger: #dc2626 (dark: #f87171)
--color-danger-soft: #fef2f2 (dark: #2a1517)
--color-field: #e4e4e7 (dark: #34343a)
--color-hover: #f4f4f6 (dark: #202024)
--color-ink: #18181b (dark: #f2f2f4)
--color-ink-muted: #71717a (dark: #a1a1aa)
--color-line: #ebebef (dark: #2a2a2f)
--color-on-accent: #ffffff (dark: #ffffff)
--color-scrim: rgb(24 24 27 / 0.4) (dark: rgb(0 0 0 / 0.6))
--color-selected: #e8f0fe (dark: #1c2a44)
--color-selected-ink: #1a5bc4 (dark: #93bbff)
--color-success: #16a34a (dark: #4ade80)
--color-surface: #ffffff (dark: #161618)
--color-warning: #d97706 (dark: #fbbf24)
--font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace
--font-sans: 'Inter', ui-sans-serif, system-ui, sans-serif
--font-ui: 'Inter', ui-sans-serif, system-ui, sans-serif
--radius-2xl: 18px
--radius-lg: 10px
--radius-md: 8px
--radius-sm: 6px
--radius-xl: 14px
--shadow-dialog: 0 24px 64px rgb(24 24 27 / 0.18), 0 0 0 1px rgb(24 24 27 / 0.06) (dark: 0 24px 64px rgb(0 0 0 / 0.6), 0 0 0 1px rgb(255 255 255 / 0.08))
--shadow-pop: 0 8px 24px rgb(24 24 27 / 0.12), 0 0 0 1px rgb(24 24 27 / 0.06) (dark: 0 8px 24px rgb(0 0 0 / 0.5), 0 0 0 1px rgb(255 255 255 / 0.08))
--text-body: 15px
--text-caption: 12px
--text-display: 32px
--text-label: 13px
--text-title: 22px
--text-ui: 14px
"""

tokens = tokens_from_outline(TOKENS)
tokens["google:Inter"] = "wght@100..900"
tokens["google:JetBrains Mono"] = "wght@100..800"

BUTTON = """<button data-id="cmp-button" props="{&quot;label&quot;:{&quot;default&quot;:&quot;Save&quot;,&quot;node&quot;:&quot;cmp-button-label&quot;,&quot;type&quot;:&quot;text&quot;},&quot;size&quot;:{&quot;default&quot;:&quot;md&quot;,&quot;options&quot;:[&quot;md&quot;,&quot;sm&quot;],&quot;type&quot;:&quot;variant&quot;},&quot;state&quot;:{&quot;default&quot;:&quot;default&quot;,&quot;options&quot;:[&quot;default&quot;,&quot;disabled&quot;],&quot;type&quot;:&quot;variant&quot;},&quot;tone&quot;:{&quot;default&quot;:&quot;primary&quot;,&quot;options&quot;:[&quot;primary&quot;,&quot;outline&quot;,&quot;ghost&quot;,&quot;danger&quot;],&quot;type&quot;:&quot;variant&quot;}}" class="inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-blue-hover px-4 font-ui text-label font-semibold text-on-accent transition-[color,background-color,transform,filter] duration-150 ease-out hover:brightness-95 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue motion-reduce:transition-none data-[tone=outline]:border data-[tone=outline]:border-line data-[tone=outline]:bg-surface data-[tone=outline]:font-medium data-[tone=outline]:text-ink data-[tone=outline]:hover:bg-hover data-[tone=outline]:hover:brightness-100 data-[tone=ghost]:bg-transparent data-[tone=ghost]:font-medium data-[tone=ghost]:text-ink data-[tone=ghost]:hover:bg-hover data-[tone=ghost]:hover:brightness-100 data-[tone=danger]:border data-[tone=danger]:border-line data-[tone=danger]:bg-surface data-[tone=danger]:font-medium data-[tone=danger]:text-danger data-[tone=danger]:hover:bg-danger-soft data-[tone=danger]:hover:brightness-100 data-[size=sm]:h-8 data-[size=sm]:px-3 data-[state=disabled]:pointer-events-none data-[state=disabled]:opacity-50" type="button"><span data-id="cmp-button-label">Save</span></button>"""

ICON_BUTTON = """<button data-id="cmp-icon-button" props="{&quot;state&quot;:{&quot;default&quot;:&quot;default&quot;,&quot;options&quot;:[&quot;default&quot;,&quot;pressed&quot;,&quot;disabled&quot;],&quot;type&quot;:&quot;variant&quot;}}" class="grid size-8 place-items-center rounded-lg text-ink-muted transition-colors duration-150 ease-out hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-blue data-[state=pressed]:bg-hover data-[state=pressed]:text-ink data-[state=disabled]:opacity-50" aria-label="Toggle panel" type="button">
  <svg data-id="cmp-icon-button-svg" class="size-[18px]" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24">
    <rect data-id="cmp-icon-button-rect" height="15" rx="4" width="18" x="3" y="4.5"></rect>
    <path data-id="cmp-icon-button-line" d="M15 4.5v15"></path>
    <path data-id="cmp-icon-button-fill" class="hidden in-data-[state=pressed]:block" d="M15 4.5h2a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4h-2z" fill="currentColor"></path>
  </svg>
</button>"""

INPUT = """<input data-id="cmp-input" props="{&quot;state&quot;:{&quot;default&quot;:&quot;default&quot;,&quot;options&quot;:[&quot;default&quot;,&quot;focus&quot;,&quot;error&quot;],&quot;type&quot;:&quot;variant&quot;}}" class="h-9 w-full rounded-lg border border-field bg-surface px-3 font-ui text-ui text-ink outline-none transition-[border-color,box-shadow] duration-150 ease-out placeholder:text-ink-muted focus:border-blue focus:ring-2 focus:ring-blue/30 data-[state=focus]:border-blue data-[state=focus]:ring-2 data-[state=focus]:ring-blue/30 data-[state=error]:border-danger dark:[color-scheme:dark]" aria-label="Field" placeholder="Placeholder" type="text" />"""

SWITCH = """<button data-id="cmp-switch" props="{&quot;checked&quot;:{&quot;default&quot;:&quot;on&quot;,&quot;options&quot;:[&quot;on&quot;,&quot;off&quot;],&quot;type&quot;:&quot;variant&quot;}}" class="relative inline-flex h-6 w-10 shrink-0 items-center rounded-full bg-blue p-0.5 transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue data-[checked=off]:bg-field" aria-checked="true" aria-label="Toggle" role="switch" type="button"><span data-id="cmp-switch-knob" class="size-5 translate-x-4 rounded-full bg-on-accent shadow-pop transition-transform duration-200 ease-out motion-reduce:transition-none in-data-[checked=off]:translate-x-0"></span></button>"""

SEGMENTED = """<div data-id="cmp-segmented" props="{&quot;active&quot;:{&quot;default&quot;:&quot;first&quot;,&quot;options&quot;:[&quot;first&quot;,&quot;second&quot;,&quot;third&quot;],&quot;type&quot;:&quot;variant&quot;},&quot;first&quot;:{&quot;default&quot;:&quot;Light&quot;,&quot;node&quot;:&quot;cmp-segmented-1&quot;,&quot;type&quot;:&quot;text&quot;},&quot;second&quot;:{&quot;default&quot;:&quot;Dark&quot;,&quot;node&quot;:&quot;cmp-segmented-2&quot;,&quot;type&quot;:&quot;text&quot;},&quot;third&quot;:{&quot;default&quot;:&quot;System&quot;,&quot;node&quot;:&quot;cmp-segmented-3&quot;,&quot;type&quot;:&quot;text&quot;}}" class="flex h-9 w-full items-center gap-0.5 rounded-full bg-hover p-1 font-ui" role="tablist">
  <button data-id="cmp-segmented-1" class="h-full flex-1 rounded-full px-3 text-label font-medium text-ink transition-colors duration-150 ease-out hover:bg-surface/60 in-data-[active=first]:bg-surface in-data-[active=first]:shadow-pop dark:in-data-[active=first]:shadow-none" role="tab" type="button">Light</button>
  <button data-id="cmp-segmented-2" class="h-full flex-1 rounded-full px-3 text-label font-medium text-ink transition-colors duration-150 ease-out hover:bg-surface/60 in-data-[active=second]:bg-surface in-data-[active=second]:shadow-pop dark:in-data-[active=second]:shadow-none" role="tab" type="button">Dark</button>
  <button data-id="cmp-segmented-3" class="h-full flex-1 rounded-full px-3 text-label font-medium text-ink transition-colors duration-150 ease-out hover:bg-surface/60 in-data-[active=third]:bg-surface in-data-[active=third]:shadow-pop dark:in-data-[active=third]:shadow-none" role="tab" type="button">System</button>
</div>"""

PILL = """<button data-id="cmp-pill" props="{&quot;label&quot;:{&quot;default&quot;:&quot;Landing page&quot;,&quot;node&quot;:&quot;cmp-pill-label&quot;,&quot;type&quot;:&quot;text&quot;},&quot;state&quot;:{&quot;default&quot;:&quot;default&quot;,&quot;options&quot;:[&quot;default&quot;,&quot;selected&quot;],&quot;type&quot;:&quot;variant&quot;}}" class="inline-flex h-9 items-center gap-2 rounded-full border border-line bg-surface px-3.5 font-ui text-ui text-ink transition-colors duration-150 ease-out hover:bg-hover data-[state=selected]:border-transparent data-[state=selected]:bg-bubble data-[state=selected]:font-medium" aria-pressed="false" type="button">
  <svg data-id="cmp-pill-icon" class="size-[18px] text-ink-muted in-data-[state=selected]:hidden" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24">
    <rect data-id="cmp-pill-icon-rect" height="16" rx="3" width="17" x="3.5" y="4"></rect>
    <path data-id="cmp-pill-icon-path" d="M3.5 9.5h17M10 9.5V20"></path>
  </svg>
  <svg data-id="cmp-pill-icon-on" class="hidden size-[18px] text-ink in-data-[state=selected]:block" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24">
    <rect data-id="cmp-pill-icon-on-rect" fill="currentColor" height="16" rx="3" width="17" x="3.5" y="4"></rect>
    <path data-id="cmp-pill-icon-on-path" class="stroke-bubble" d="M4.5 9.5h15M10 10.5V19"></path>
  </svg>
  <span data-id="cmp-pill-label">Landing page</span>
</button>"""

TOAST = """<div data-id="cmp-toast" props="{&quot;description&quot;:{&quot;default&quot;:&quot;Your changes are saved.&quot;,&quot;node&quot;:&quot;cmp-toast-desc&quot;,&quot;type&quot;:&quot;text&quot;},&quot;has-description&quot;:{&quot;default&quot;:true,&quot;node&quot;:&quot;cmp-toast-desc&quot;,&quot;type&quot;:&quot;boolean&quot;},&quot;title&quot;:{&quot;default&quot;:&quot;Saved&quot;,&quot;node&quot;:&quot;cmp-toast-title&quot;,&quot;type&quot;:&quot;text&quot;},&quot;type&quot;:{&quot;default&quot;:&quot;success&quot;,&quot;options&quot;:[&quot;success&quot;,&quot;error&quot;],&quot;type&quot;:&quot;variant&quot;}}" class="flex w-80 items-start gap-2.5 rounded-xl border border-line bg-surface px-4 py-3 font-ui text-ink shadow-pop" role="status">
  <svg data-id="cmp-toast-ok" class="mt-0.5 size-4 shrink-0 text-success in-data-[type=error]:hidden" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9" viewBox="0 0 24 24">
    <path data-id="cmp-toast-ok-path" d="m5 12.5 4.5 4.5L19 7.5"></path>
  </svg>
  <svg data-id="cmp-toast-error" class="mt-0.5 hidden size-4 shrink-0 text-danger in-data-[type=error]:block" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24">
    <circle data-id="cmp-toast-error-circle" cx="12" cy="12" r="8.5"></circle>
    <path data-id="cmp-toast-error-path" d="M12 7.5v5.5M12 16.5v.01"></path>
  </svg>
  <div data-id="cmp-toast-body" class="min-w-0">
    <p data-id="cmp-toast-title" class="text-ui font-medium">Saved</p>
    <p data-id="cmp-toast-desc" class="mt-0.5 text-label text-ink-muted">Your changes are saved.</p>
  </div>
</div>"""

MENU = """<div data-id="cmp-menu" class="flex w-[248px] flex-col rounded-xl bg-surface p-1.5 font-ui text-ink shadow-pop" aria-label="Actions" role="menu">
  <button data-id="cmp-menu-1" class="flex items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors duration-150 ease-out hover:bg-hover focus-visible:bg-hover focus-visible:outline-none" role="menuitem" type="button">
    <svg data-id="cmp-menu-1-icon" class="size-[18px] shrink-0 text-ink-muted" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24">
      <path data-id="cmp-menu-1-path" d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"></path>
    </svg>
    <span data-id="cmp-menu-1-text" class="flex flex-col"><span data-id="cmp-menu-1-label" class="text-label font-medium">Rename</span><span data-id="cmp-menu-1-hint" class="text-caption text-ink-muted">Change the name</span></span>
  </button>
  <button data-id="cmp-menu-2" class="flex items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors duration-150 ease-out hover:bg-hover focus-visible:bg-hover focus-visible:outline-none" role="menuitem" type="button">
    <svg data-id="cmp-menu-2-icon" class="size-[18px] shrink-0 text-ink-muted" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24">
      <rect data-id="cmp-menu-2-rect" height="12" rx="3" width="12" x="8" y="8"></rect>
      <path data-id="cmp-menu-2-path" d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"></path>
    </svg>
    <span data-id="cmp-menu-2-text" class="flex flex-col"><span data-id="cmp-menu-2-label" class="text-label font-medium">Duplicate</span><span data-id="cmp-menu-2-hint" class="text-caption text-ink-muted">Make a copy</span></span>
  </button>
  <div data-id="cmp-menu-separator" class="mx-2 my-1 h-px bg-line" role="separator"></div>
  <button data-id="cmp-menu-3" class="flex items-center gap-3 rounded-lg px-2.5 py-2 text-left text-danger transition-colors duration-150 ease-out hover:bg-danger-soft focus-visible:bg-danger-soft focus-visible:outline-none" role="menuitem" type="button">
    <svg data-id="cmp-menu-3-icon" class="size-[18px] shrink-0" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24">
      <path data-id="cmp-menu-3-path" d="M4.5 7h15M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path>
    </svg>
    <span data-id="cmp-menu-3-text" class="flex flex-col"><span data-id="cmp-menu-3-label" class="text-label font-medium">Delete</span><span data-id="cmp-menu-3-hint" class="text-caption text-danger">Can't be undone</span></span>
  </button>
</div>"""

DIALOG = """<section data-id="cmp-dialog" props="{&quot;description&quot;:{&quot;default&quot;:&quot;Its pages, components and assets are removed. This can't be undone.&quot;,&quot;node&quot;:&quot;cmp-dialog-desc&quot;,&quot;type&quot;:&quot;text&quot;},&quot;title&quot;:{&quot;default&quot;:&quot;Delete this project?&quot;,&quot;node&quot;:&quot;cmp-dialog-title&quot;,&quot;type&quot;:&quot;text&quot;}}" class="flex w-[440px] flex-col gap-5 rounded-2xl bg-surface p-6 font-ui text-ink shadow-dialog" aria-labelledby="cmp-dialog-title" aria-modal="true" role="dialog">
  <div data-id="cmp-dialog-text" class="flex flex-col gap-1.5">
    <h2 data-id="cmp-dialog-title" class="text-body font-semibold">Delete this project?</h2>
    <p data-id="cmp-dialog-desc" class="text-ui text-ink-muted">Its pages, components and assets are removed. This can't be undone.</p>
  </div>
  <div data-id="cmp-dialog-actions" class="flex justify-end gap-2">
    <instance data-id="cmp-dialog-cancel" component="cmp-button" props="{&quot;label&quot;:&quot;Cancel&quot;,&quot;tone&quot;:&quot;outline&quot;}"></instance>
    <instance data-id="cmp-dialog-confirm" component="cmp-button" props="{&quot;label&quot;:&quot;Delete&quot;,&quot;tone&quot;:&quot;danger&quot;}"></instance>
  </div>
</section>"""

S = {
    "font": "font-ui",
    "fg": "text-ink",
    "muted": "text-ink-muted",
    "border": "border-line",
    "field": "border-field",
    "height": "h-9",
    "radius": "rounded-lg",
    "item_radius": "rounded-lg",
    "panel_radius": "rounded-xl",
    "badge_radius": "rounded-full",
    "check_radius": "rounded-[5px]",
    "check_border": "border-field",
    "text": "text-ui",
    "small": "text-caption",
    "focus": "bg-surface focus:border-blue focus:ring-2 focus:ring-blue/30",
    "open_border": "border-blue ring-2 ring-blue/30",
    "danger_text": "text-danger",
    "danger_border": "border-danger",
    "hover": "hover:bg-hover",
    "selected": "bg-selected text-selected-ink",
    "primary": "bg-blue",
    "primary_border": "border-blue",
    "on_primary": "text-on-accent",
    "menu": "rounded-xl bg-surface text-ink shadow-pop",
    "avatar": "bg-bubble text-selected-ink",
    "tones": {
        "neutral": "bg-hover text-ink-muted",
        "accent": "bg-selected text-selected-ink",
        "success": "bg-success/12 text-success",
        "warning": "bg-warning/12 text-warning",
        "danger": "bg-danger-soft text-danger",
    },
    "alerts": {
        "info": ("border-line bg-surface text-ink", False),
        "success": ("border-success/30 bg-success/8 text-success", False),
        "warning": ("border-warning/30 bg-warning/8 text-warning", True),
        "danger": ("border-danger/30 bg-danger-soft text-danger", True),
    },
    "sidebar": "bg-surface",
    "status": ("cmp-badge", {"label": "Paid", "tone": "success"}, {"label": "Pending", "tone": "neutral"}),
    "table_head": "bg-hover/60",
    "track": "bg-field",
    "thumb": "bg-surface",
    "tooltip": "rounded-md bg-ink text-surface",
    "separator": "bg-line",
    "toast": "",
    "toast_action": "",
}

THEME = {
    "bg": "bg-surface",
    "fg": "text-ink",
    "font": "font-ui",
    "muted": "text-ink-muted",
    "border": "border-line",
    "subtle": "bg-hover",
    "surface": "bg-surface",
    "type": [
        ("text-display font-semibold tracking-tight", "display · 32 / semibold", "Design with your own agent"),
        ("text-title font-semibold", "title · 22 / semibold", "Design systems"),
        ("text-body", "body · 15 / regular", "Esquo turns a prompt into real HTML and Tailwind screens on an infinite canvas."),
        ("text-ui", "ui · 14 / regular", "Controls, menus and panels"),
        ("text-label font-medium", "label · 13 / medium", "Button and field labels"),
        ("text-caption text-ink-muted", "caption · 12", "Helper text and metadata"),
        ("font-mono text-label", "mono · JetBrains Mono 13", "esquo --mcp"),
    ],
}

build(
    sys.argv[1],
    "esquo",
    "Esquo",
    "Calm, compact desktop UI: rounded pills, one blue accent and soft shadows instead of heavy borders.",
    tokens,
    [
        ("Button", 120, "Primary for the main action of a view; outline and ghost for the rest, danger only to confirm destruction.", BUTTON),
        ("Icon button", 120, "Toolbar actions with an icon only. Always give it an accessible label.", ICON_BUTTON),
        ("Input", 320, "Single-line text entry.", INPUT),
        ("Switch", 120, "Settings that apply immediately.", SWITCH),
        ("Segmented tabs", 320, "Pick one of two to four modes.", SEGMENTED),
        ("Pill", 150, "Selectable chips for kinds and filters.", PILL),
        *kit("cmp", S, skip=("Menu", "Toast")),
        ("Toast", 320, "Transient feedback after an action.", TOAST),
        ("Menu", 248, "Context menus and dropdowns, with shortcuts on the right.", MENU),
        ("Dialog", 440, "Confirmations and short forms.", DIALOG),
    ],
    THEME,
)
