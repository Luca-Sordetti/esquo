from convert import icon, props, text, variant


def on(prop, value, classes):
    return " ".join(f"data-[{prop}={value}]:{item}" for item in classes.split())


def inside(prop, value, classes):
    return " ".join(f"in-data-[{prop}={value}]:{item}" for item in classes.split())


def kit(p, S, skip=()):
    out = []

    def add(name, width, usage, markup):
        if name not in skip:
            out.append((name, width, usage, markup))

    font, fg, muted, border, field = S["font"], S["fg"], S["muted"], S["border"], S["field"]
    control = f"{S['height']} {S['radius']} border {field} bg-transparent px-3 {S['text']} {fg} outline-none transition-[border-color,box-shadow] duration-150 ease-out placeholder:{muted} {S['focus']}"

    add(
        "Field",
        320,
        "Label, input and help text. Error swaps the border and help color; keep the label visible.",
        f"""<div data-id="{p}-field" props="{props({"label": text(f"{p}-field-label", "Email"), "help": text(f"{p}-field-help", "We'll only use it for receipts."), "state": variant(["default", "error", "disabled"])})}" class="flex w-80 flex-col gap-2 {font}">
  <label data-id="{p}-field-label" class="{S['text']} font-medium {fg} {inside('state', 'error', S['danger_text'])}" for="{p}-field-input">Email</label>
  <input data-id="{p}-field-input" id="{p}-field-input" class="w-full {control} {inside('state', 'error', S['danger_border'])} in-data-[state=disabled]:pointer-events-none in-data-[state=disabled]:opacity-50" placeholder="you@example.com" type="email" />
  <p data-id="{p}-field-help" class="{S['small']} {muted} {inside('state', 'error', S['danger_text'])}">We'll only use it for receipts.</p>
</div>""",
    )

    add(
        "Textarea",
        320,
        "Multi-line input for messages and notes, with the same states as Field.",
        f"""<div data-id="{p}-textarea" props="{props({"label": text(f"{p}-textarea-label", "Message"), "state": variant(["default", "error", "disabled"])})}" class="flex w-80 flex-col gap-2 {font}">
  <label data-id="{p}-textarea-label" class="{S['text']} font-medium {fg} {inside('state', 'error', S['danger_text'])}" for="{p}-textarea-input">Message</label>
  <textarea data-id="{p}-textarea-input" id="{p}-textarea-input" class="min-h-24 w-full resize-none {control.replace(S['height'] + ' ', '')} py-2 {inside('state', 'error', S['danger_border'])} in-data-[state=disabled]:opacity-50" placeholder="Tell us a little about your project"></textarea>
</div>""",
    )

    add(
        "Select",
        256,
        "Pick one option from a short list. The open state shows the listbox in place.",
        f"""<div data-id="{p}-select" props="{props({"label": text(f"{p}-select-label", "Plan"), "value": text(f"{p}-select-value", "Pro"), "state": variant(["closed", "open", "disabled"])})}" class="flex w-64 flex-col gap-2 {font}">
  <span data-id="{p}-select-label" class="{S['text']} font-medium {fg}">Plan</span>
  <button data-id="{p}-select-trigger" class="flex w-full items-center justify-between {control} {S['hover']} {inside('state', 'open', S['open_border'])} in-data-[state=disabled]:opacity-50" aria-expanded="false" aria-haspopup="listbox" type="button">
    <span data-id="{p}-select-value">Pro</span>
    {icon(f"{p}-select-chevron", "chevron", f"size-4 {muted} transition-transform duration-150 in-data-[state=open]:rotate-180")}
  </button>
  <div data-id="{p}-select-list" class="hidden flex-col {S['menu']} p-1 in-data-[state=open]:flex" role="listbox">
    <div data-id="{p}-select-opt-1" class="flex h-8 items-center px-2 {S['item_radius']} {S['text']} {fg} {S['hover']}" role="option">Free</div>
    <div data-id="{p}-select-opt-2" class="flex h-8 items-center justify-between px-2 {S['item_radius']} {S['selected']} {S['text']}" aria-selected="true" role="option">
      <span data-id="{p}-select-opt-2-label">Pro</span>
      {icon(f"{p}-select-check", "check", "size-4", "2")}
    </div>
    <div data-id="{p}-select-opt-3" class="flex h-8 items-center px-2 {S['item_radius']} {S['text']} {fg} {S['hover']}" role="option">Team</div>
  </div>
</div>""",
    )

    add(
        "Checkbox",
        160,
        "Independent on/off choices in forms and lists. Always pair the box with a label.",
        f"""<label data-id="{p}-checkbox" props="{props({"label": text(f"{p}-checkbox-label", "Remember me"), "checked": variant(["on", "off"]), "state": variant(["default", "disabled"])})}" class="inline-flex cursor-pointer items-center gap-2 {font} {S['text']} {fg} data-[state=disabled]:pointer-events-none data-[state=disabled]:opacity-50">
  <span data-id="{p}-checkbox-box" class="grid size-4 shrink-0 place-items-center {S['check_radius']} border {S['check_border']} {S['on_primary']} transition-colors duration-150 {inside('checked', 'on', S['primary_border'] + ' ' + S['primary'])}">
    {icon(f"{p}-checkbox-icon", "check", "size-3 in-data-[checked=off]:hidden", "3")}
  </span>
  <span data-id="{p}-checkbox-label">Remember me</span>
</label>""",
    )

    radio = lambda key, label: f"""<label data-id="{p}-radio-{key}" class="inline-flex cursor-pointer items-center gap-2">
    <span data-id="{p}-radio-{key}-ring" class="grid size-4 shrink-0 place-items-center rounded-full border {S['check_border']} transition-colors duration-150 {inside('value', key, S['primary_border'])}"><span data-id="{p}-radio-{key}-dot" class="hidden size-2 rounded-full {S['primary']} in-data-[value={key}]:block"></span></span>
    <span data-id="{p}-radio-{key}-label">{label}</span>
  </label>"""
    add(
        "Radio group",
        200,
        "One choice among a few visible options. Use Select past five options.",
        f"""<div data-id="{p}-radio" props="{props({"value": variant(["first", "second", "third"]), "first": text(f"{p}-radio-first-label", "Monthly"), "second": text(f"{p}-radio-second-label", "Yearly"), "third": text(f"{p}-radio-third-label", "Lifetime")})}" class="flex flex-col gap-3 {font} {S['text']} {fg}" role="radiogroup">
  {radio("first", "Monthly")}
  {radio("second", "Yearly")}
  {radio("third", "Lifetime")}
</div>""",
    )

    if "tones" in S:
        tones = S["tones"]
        add(
            "Badge",
            80,
            "Short status labels. Pick the tone from meaning, never for decoration.",
            f"""<span data-id="{p}-badge" props="{props({"label": text(f"{p}-badge-label", "Active"), "tone": variant(list(tones))})}" class="inline-flex h-6 items-center gap-1.5 {S['badge_radius']} px-2 {font} {S['small']} font-medium whitespace-nowrap {' '.join(on('tone', name, classes) for name, classes in tones.items())}"><span data-id="{p}-badge-dot" class="size-1.5 rounded-full bg-current"></span><span data-id="{p}-badge-label">Active</span></span>""",
        )

    add(
        "Avatar",
        48,
        "A person's initials or photo. Small in lists, medium in headers, large on profiles.",
        f"""<span data-id="{p}-avatar" props="{props({"initials": text(f"{p}-avatar-initials", "AM"), "size": variant(["md", "sm", "lg"])})}" class="grid size-10 shrink-0 place-items-center rounded-full {S['avatar']} {font} text-sm font-medium data-[size=sm]:size-8 data-[size=sm]:text-xs data-[size=lg]:size-14 data-[size=lg]:text-lg"><span data-id="{p}-avatar-initials">AM</span></span>""",
    )

    alerts = S["alerts"]
    danger = [name for name, (_, is_danger) in alerts.items() if is_danger]
    add(
        "Alert",
        420,
        "Inline messages tied to a page or form. Use a toast for transient feedback instead.",
        f"""<div data-id="{p}-alert" props="{props({"title": text(f"{p}-alert-title", "Heads up"), "description": text(f"{p}-alert-description", "Your trial ends in 3 days. Add a payment method to keep your projects."), "tone": variant(list(alerts))})}" class="flex w-[420px] gap-3 {S['panel_radius']} border p-4 {font} {' '.join(on('tone', name, classes) for name, (classes, _) in alerts.items())}" role="alert">
  {icon(f"{p}-alert-info", "info", "mt-0.5 size-4 shrink-0 " + " ".join(f"in-data-[tone={name}]:hidden" for name in danger))}
  {icon(f"{p}-alert-danger", "alert", "mt-0.5 hidden size-4 shrink-0 " + " ".join(f"in-data-[tone={name}]:block" for name in danger))}
  <div data-id="{p}-alert-body" class="flex flex-col gap-1">
    <p data-id="{p}-alert-title" class="{S['text']} font-medium">Heads up</p>
    <p data-id="{p}-alert-description" class="{S['text']} opacity-80">Your trial ends in 3 days. Add a payment method to keep your projects.</p>
  </div>
</div>""",
    )

    add(
        "Breadcrumb",
        260,
        "Shows where a page sits in the hierarchy. The last item is the current page.",
        f"""<nav data-id="{p}-breadcrumb" props="{props({"first": text(f"{p}-breadcrumb-1", "Home"), "second": text(f"{p}-breadcrumb-2", "Projects"), "current": text(f"{p}-breadcrumb-3", "Website redesign")})}" class="{font} {S['text']}" aria-label="Breadcrumb">
  <ol data-id="{p}-breadcrumb-list" class="flex items-center gap-1.5 {muted}">
    <li data-id="{p}-breadcrumb-item-1"><a data-id="{p}-breadcrumb-1" class="transition-colors hover:{S['fg']}" href="#">Home</a></li>
    <li data-id="{p}-breadcrumb-sep-1" aria-hidden="true">{icon(f"{p}-breadcrumb-chevron-1", "chevron-right", "size-3.5")}</li>
    <li data-id="{p}-breadcrumb-item-2"><a data-id="{p}-breadcrumb-2" class="transition-colors hover:{S['fg']}" href="#">Projects</a></li>
    <li data-id="{p}-breadcrumb-sep-2" aria-hidden="true">{icon(f"{p}-breadcrumb-chevron-2", "chevron-right", "size-3.5")}</li>
    <li data-id="{p}-breadcrumb-item-3"><span data-id="{p}-breadcrumb-3" class="font-medium {fg}" aria-current="page">Website redesign</span></li>
  </ol>
</nav>""",
    )

    add(
        "Sidebar item",
        240,
        "Navigation row for app sidebars. Only one item is active at a time.",
        f"""<a data-id="{p}-nav-item" props="{props({"label": text(f"{p}-nav-item-label", "Inbox"), "count": text(f"{p}-nav-item-count", "12"), "state": variant(["default", "active"]), "icon": variant(["inbox", "home", "user", "settings"])})}" class="flex h-9 w-60 items-center gap-2.5 {S['item_radius']} px-2.5 {font} {S['text']} {muted} transition-colors duration-150 {S['hover']} hover:{fg} {on('state', 'active', S['selected'] + ' font-medium')}" href="#">
  {''.join(icon(f"{p}-nav-item-{glyph}", glyph, f"hidden size-4 shrink-0 in-data-[icon={glyph}]:block") for glyph in ["inbox", "home", "user", "settings"])}
  <span data-id="{p}-nav-item-label" class="flex-1">Inbox</span>
  <span data-id="{p}-nav-item-count" class="{S['small']} tabular-nums">12</span>
</a>""",
    )

    nav = lambda key, label, count, state, glyph: f"""<instance data-id="{p}-sidebar-{key}" component="{p}-nav-item" props="{props({"label": label, "count": count, "state": state, "icon": glyph})}"></instance>"""
    add(
        "Sidebar",
        256,
        "App navigation built from Sidebar item instances.",
        f"""<aside data-id="{p}-sidebar" class="flex w-64 flex-col gap-1 border-r {border} {S['sidebar']} p-3 {font}">
  <p data-id="{p}-sidebar-title" class="px-2.5 pb-2 {S['small']} font-medium {muted}">Workspace</p>
  {nav("inbox", "Inbox", "12", "active", "inbox")}
  {nav("projects", "Projects", "8", "default", "home")}
  {nav("team", "Team", "4", "default", "user")}
  {nav("settings", "Settings", "", "default", "settings")}
</aside>""",
    )

    status = S["status"]
    row = lambda key, name, email, state, amount: f"""<tr data-id="{p}-table-{key}" class="border-t {border} transition-colors {S['hover']}">
      <td data-id="{p}-table-{key}-name" class="px-4 py-3 font-medium">{name}</td>
      <td data-id="{p}-table-{key}-email" class="px-4 py-3 {muted}">{email}</td>
      <td data-id="{p}-table-{key}-status-cell" class="px-4 py-3"><instance data-id="{p}-table-{key}-status" component="{status[0]}" props="{props(status[1] if state else status[2])}"></instance></td>
      <td data-id="{p}-table-{key}-amount" class="px-4 py-3 text-right tabular-nums">{amount}</td>
    </tr>"""
    add(
        "Table",
        640,
        "Dense data with a header row. Right-align numbers and keep status as badges.",
        f"""<div data-id="{p}-table" class="w-[640px] overflow-hidden {S['panel_radius']} border {border} {font} {S['text']} {fg}">
  <table data-id="{p}-table-el" class="w-full border-collapse text-left">
    <thead data-id="{p}-table-head" class="{S['table_head']}">
      <tr data-id="{p}-table-head-row">
        <th data-id="{p}-table-h-name" class="px-4 py-2.5 font-medium {muted}">Customer</th>
        <th data-id="{p}-table-h-email" class="px-4 py-2.5 font-medium {muted}">Email</th>
        <th data-id="{p}-table-h-status" class="px-4 py-2.5 font-medium {muted}">Status</th>
        <th data-id="{p}-table-h-amount" class="px-4 py-2.5 text-right font-medium {muted}">Amount</th>
      </tr>
    </thead>
    <tbody data-id="{p}-table-body">
      {row("r1", "Ava Martin", "ava@northwind.co", True, "$1,240.00")}
      {row("r2", "Liam Chen", "liam@acme.io", True, "$860.00")}
      {row("r3", "Noah Roux", "noah@studio.fr", False, "$312.50")}
    </tbody>
  </table>
</div>""",
    )

    add(
        "List item",
        360,
        "Rows in lists and pickers: avatar, two lines of text and a trailing affordance.",
        f"""<a data-id="{p}-list-item" props="{props({"title": text(f"{p}-list-item-title", "Ava Martin"), "subtitle": text(f"{p}-list-item-subtitle", "Product designer · Paris"), "state": variant(["default", "selected"])})}" class="flex w-[360px] items-center gap-3 {S['item_radius']} p-2.5 {font} transition-colors duration-150 {S['hover']} {on('state', 'selected', S['selected'])}" href="#">
  <instance data-id="{p}-list-item-avatar" component="{p}-avatar" props="{props({"initials": "AM"})}"></instance>
  <div data-id="{p}-list-item-text" class="flex min-w-0 flex-1 flex-col">
    <span data-id="{p}-list-item-title" class="truncate {S['text']} font-medium {fg}">Ava Martin</span>
    <span data-id="{p}-list-item-subtitle" class="truncate {S['small']} {muted}">Product designer · Paris</span>
  </div>
  {icon(f"{p}-list-item-chevron", "chevron-right", f"size-4 shrink-0 {muted}")}
</a>""",
    )

    percents = ["quarter", "half", "most", "full"]
    numbers = {"quarter": "25", "half": "50", "most": "75", "full": "100"}
    widths = {"quarter": "w-1/4", "half": "w-1/2", "most": "w-3/4", "full": "w-full"}
    add(
        "Progress",
        256,
        "Determinate progress for uploads and multi-step tasks.",
        f"""<div data-id="{p}-progress" props="{props({"label": text(f"{p}-progress-label", "Uploading assets"), "value": variant(percents, "half")})}" class="flex w-64 flex-col gap-2 {font} {S['text']}" role="progressbar" aria-valuemax="100" aria-valuemin="0">
  <div data-id="{p}-progress-row" class="flex justify-between">
    <span data-id="{p}-progress-label" class="{fg}">Uploading assets</span>
    {''.join(f'<span data-id="{p}-progress-{value}" class="hidden tabular-nums {muted} in-data-[value={value}]:inline">{numbers[value]}%</span>' for value in percents)}
  </div>
  <div data-id="{p}-progress-track" class="h-2 overflow-hidden rounded-full {S['track']}"><div data-id="{p}-progress-bar" class="h-full rounded-full {S['primary']} transition-[width] duration-300 ease-out {' '.join(f'in-data-[value={value}]:{widths[value]}' for value in percents)}"></div></div>
</div>""",
    )

    lefts = {"quarter": "left-1/4", "half": "left-1/2", "most": "left-3/4", "full": "left-full"}
    add(
        "Slider",
        256,
        "Pick a value on a continuous range, such as volume or opacity.",
        f"""<div data-id="{p}-slider" props="{props({"value": variant(percents, "half")})}" class="relative flex h-5 w-64 items-center" aria-label="Volume" role="slider" aria-valuemax="100" aria-valuemin="0">
  <div data-id="{p}-slider-track" class="h-1.5 w-full overflow-hidden rounded-full {S['track']}"><div data-id="{p}-slider-range" class="h-full {S['primary']} {' '.join(f'in-data-[value={value}]:{widths[value]}' for value in percents)}"></div></div>
  <span data-id="{p}-slider-thumb" class="absolute size-4 -translate-x-1/2 rounded-full border-2 {S['primary_border']} {S['thumb']} shadow-sm {' '.join(f'in-data-[value={value}]:{lefts[value]}' for value in percents)}"></span>
</div>""",
    )

    add(
        "Tooltip",
        160,
        "A short label for icon-only controls, shown on hover and focus.",
        f"""<div data-id="{p}-tooltip" props="{props({"label": text(f"{p}-tooltip-label", "Add to library")})}" class="inline-flex {S['tooltip']} px-2.5 py-1.5 {font} {S['small']} font-medium whitespace-nowrap" role="tooltip"><span data-id="{p}-tooltip-label">Add to library</span></div>""",
    )

    menu_item = lambda key, glyph, label, shortcut, extra="": f"""<button data-id="{p}-menu-{key}" class="flex h-8 w-full items-center gap-2 {S['item_radius']} px-2 text-left {S['text']} transition-colors {S['hover']} {extra}" role="menuitem" type="button">
    {icon(f"{p}-menu-{key}-icon", glyph, "size-4 shrink-0 opacity-70")}
    <span data-id="{p}-menu-{key}-label" class="flex-1">{label}</span>
    <kbd data-id="{p}-menu-{key}-kbd" class="{S['small']} {muted}">{shortcut}</kbd>
  </button>"""
    add(
        "Menu",
        224,
        "Contextual actions. Group related items and keep destructive actions last.",
        f"""<div data-id="{p}-menu" class="flex w-56 flex-col {S['menu']} p-1 {font} {fg}" role="menu">
  <p data-id="{p}-menu-label" class="px-2 py-1.5 {S['small']} font-medium {muted}">My account</p>
  {menu_item("profile", "user", "Profile", "⇧⌘P")}
  {menu_item("settings", "settings", "Settings", "⌘,")}
  {menu_item("new", "plus", "New team", "⌘T")}
  <div data-id="{p}-menu-separator" class="-mx-1 my-1 h-px {S['separator']}" role="separator"></div>
  {menu_item("logout", "x", "Log out", "⇧⌘Q", S['danger_text'])}
</div>""",
    )

    add(
        "Toast",
        356,
        "Transient feedback after an action, with at most one action.",
        f"""<div data-id="{p}-toast" props="{props({"title": text(f"{p}-toast-title", "Event created"), "description": text(f"{p}-toast-description", "Sunday, December 3 at 9:00 AM")})}" class="flex w-[356px] items-center gap-4 {S['toast']} p-4 {font}" role="status">
  <div data-id="{p}-toast-text" class="flex flex-1 flex-col gap-0.5">
    <p data-id="{p}-toast-title" class="{S['text']} font-medium">Event created</p>
    <p data-id="{p}-toast-description" class="{S['text']} opacity-75">Sunday, December 3 at 9:00 AM</p>
  </div>
  <button data-id="{p}-toast-action" class="{S['toast_action']}" type="button">Undo</button>
</div>""",
    )

    return out
