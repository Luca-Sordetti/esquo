import html
import os
import json
import re
from html.parser import HTMLParser

VOID = {"input", "img", "br", "hr", "path", "rect", "circle", "line", "polyline", "polygon", "ellipse"}
CAMEL = {"viewbox": "viewBox", "preserveaspectratio": "preserveAspectRatio"}


class Builder(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = [{"children": [], "texts": []}]

    def handle_starttag(self, tag, attrs):
        node = {"tag": tag, "class": "", "attrs": {}, "children": [], "texts": []}
        for name, value in attrs:
            name = CAMEL.get(name, name)
            value = "" if value is None else value
            if name == "data-id":
                node["id"] = value
            elif name == "class":
                node["class"] = value
            elif name in ("props", "overrides"):
                node[name] = json.loads(value)
            elif name == "component" and tag == "instance":
                node["component"] = value
            else:
                node["attrs"][name] = value
        self.stack[-1]["children"].append(node)
        if tag in VOID:
            return
        self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID:
            self.stack.pop()

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        node = self.stack.pop()
        assert node["tag"] == tag, (node["tag"], tag)

    def handle_data(self, data):
        if data.strip():
            self.stack[-1]["texts"].append(data)


def clean(node):
    texts = node.pop("texts")
    if texts:
        if node["children"]:
            raise ValueError(f"Mixed text and elements in <{node['tag']}>: {texts}")
        node["text"] = re.sub(r"\s+", " ", "".join(texts)).strip()
    node["children"] = [clean(child) for child in node["children"]]
    for key in ("children", "attrs"):
        if not node[key]:
            del node[key]
    if not node["class"]:
        del node["class"]
    return node


def parse(markup):
    builder = Builder()
    builder.feed(markup.strip())
    roots = builder.stack[0]["children"]
    assert len(roots) == 1, len(roots)
    return clean(roots[0])


def tokens_from_outline(text):
    tokens = {}
    for line in text.strip().splitlines():
        match = re.match(r"^(--[\w-]+): (.*?)(?: \(dark: (.*)\))?$", line.strip())
        if not match:
            raise ValueError(line)
        name, light, dark = match.groups()
        tokens[name] = light
        if dark and dark != light:
            tokens[f"dark:{name}"] = dark
    return tokens


def write(path, system_id, name, tokens, components):
    seen = set()

    def ids(node):
        if "id" in node:
            assert node["id"] not in seen, node["id"]
            seen.add(node["id"])
        for child in node.get("children", []):
            ids(child)

    out = []
    for component_name, width, markup in components:
        node = parse(markup)
        assert node.get("id"), component_name
        ids(node)
        out.append({"name": component_name, "width": width, "node": node})
    data = {"id": system_id, "name": name, "project": "", "created": 0, "tokens": tokens, "components": out}
    with open(path, "w") as file:
        json.dump(data, file, ensure_ascii=False, indent="\t")
        file.write("\n")
    print(path, len(tokens), "tokens", len(out), "components")


def props(value):
    return json.dumps(value, ensure_ascii=False).replace("&", "&amp;").replace('"', "&quot;")


def variant(options, default=None):
    return {"type": "variant", "options": options, "default": default or options[0]}


def text(node, default):
    return {"type": "text", "node": node, "default": default}


def svg(id, cls, paths, width="1.8", fill="none"):
    inner = "".join(f'<path data-id="{id}-{index}" d="{d}"></path>' for index, d in enumerate(paths))
    return f'<svg data-id="{id}" class="{cls}" aria-hidden="true" fill="{fill}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="{width}" viewBox="0 0 24 24">{inner}</svg>'


ICONS = {
    "check": ["m5 12.5 4.5 4.5L19 7.5"],
    "chevron": ["m6 9 6 6 6-6"],
    "chevron-right": ["m9 6 6 6-6 6"],
    "chevron-left": ["m15 6-6 6 6 6"],
    "info": ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M12 11v5M12 8h.01"],
    "alert": ["M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z", "M12 9v4M12 17h.01"],
    "home": ["M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"],
    "search": ["M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z", "m21 21-4.3-4.3"],
    "menu": ["M4 6h16M4 12h16M4 18h16"],
    "heart": ["M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"],
    "plus": ["M12 5v14M5 12h14"],
    "user": ["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M4 21a8 8 0 0 1 16 0"],
    "settings": ["M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"],
    "inbox": ["M22 12h-6l-2 3h-4l-2-3H2", "M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z"],
    "more": ["M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM19 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z"],
    "x": ["M18 6 6 18M6 6l12 12"],
}


def icon(id, name, cls, width="1.8", fill="none"):
    return svg(id, cls, ICONS[name], width, fill)


def docs(prefix, title, intro, tokens, components, theme):
    esc = html.escape
    muted = theme["muted"]
    label = f"text-xs font-medium {muted}"
    colors = [(name[8:], value) for name, value in tokens.items() if name.startswith("--color-")]
    swatches = "".join(
        f'<div class="flex flex-col gap-2"><div class="h-16 rounded-lg border {theme["border"]} bg-{name}"></div>'
        f'<div class="flex flex-col"><span class="text-sm font-medium">{esc(name)}</span><span class="font-mono text-xs {muted}">{esc(value)}</span></div></div>'
        for name, value in colors
    )
    type_rows = "".join(
        f'<div class="grid grid-cols-[200px_1fr] items-baseline gap-8 border-t {theme["border"]} py-4"><span class="font-mono text-xs {muted}">{esc(note)}</span><span class="{cls}">{esc(sample)}</span></div>'
        for cls, note, sample in theme["type"]
    )
    radii = [(name[9:], value) for name, value in tokens.items() if name.startswith("--radius-")]
    radius_cells = "".join(
        f'<div class="flex flex-col gap-2"><div class="size-20 rounded-{name} border-2 {theme["border"]} {theme["subtle"]}"></div>'
        f'<span class="text-sm font-medium">{esc(name)}</span><span class="font-mono text-xs {muted}">{esc(value)}</span></div>'
        for name, value in radii
    )
    shadows = [name[9:] for name in tokens if name.startswith("--shadow-")]
    shadow_cells = "".join(
        f'<div class="flex flex-col gap-3"><div class="h-24 w-40 rounded-xl {theme["surface"]} shadow-{name}"></div><span class="text-sm font-medium">{esc(name)}</span></div>'
        for name in shadows
    )
    elevation = f'<div class="flex flex-col gap-6"><h2 class="text-2xl font-semibold">Elevation</h2><div class="flex flex-wrap gap-10 {theme["subtle"]} rounded-2xl p-10">{shadow_cells}</div></div>' if shadows else ""
    blocks = []
    for name, node, usage, width in components:
        fill = "w-full" in node.get("class", "").split()
        size = f" w-[{width}px]" if fill else ""
        definition = node.get("props", {})
        variants = [(key, value) for key, value in definition.items() if value["type"] == "variant"]
        if variants:
            rows = []
            for key, value in variants:
                cells = "".join(
                    f'<div class="flex flex-col items-start gap-2{size}"><span class="{label}">{esc(option)}</span>'
                    f'<instance component="{node["id"]}" props="{props({key: option})}"></instance></div>'
                    for option in value["options"]
                )
                rows.append(f'<div class="flex flex-col gap-3"><span class="font-mono text-xs {muted}">{esc(key)}</span><div class="flex flex-wrap items-start gap-6">{cells}</div></div>')
            right = "".join(rows)
        else:
            right = f'<div class="flex{size}"><instance component="{node["id"]}"></instance></div>'
        blocks.append(
            f'<div class="grid grid-cols-[260px_1fr] gap-12 border-t {theme["border"]} pt-8">'
            f'<div class="flex flex-col gap-1.5"><h3 class="text-base font-semibold">{esc(name)}</h3><p class="text-sm {muted}">{esc(usage)}</p></div>'
            f'<div class="flex min-w-0 flex-col gap-6">{right}</div></div>'
        )
    return f"""<section data-id="{prefix}-docs" class="flex w-[1440px] flex-col gap-20 p-16 {theme['bg']} {theme['fg']} {theme['font']}">
<header class="flex max-w-3xl flex-col gap-3"><span class="{label}">Design system</span><h1 class="text-5xl font-semibold tracking-tight">{esc(title)}</h1><p class="text-lg {muted}">{esc(intro)}</p></header>
<div class="flex flex-col gap-6"><h2 class="text-2xl font-semibold">Colors</h2><div class="grid grid-cols-6 gap-x-6 gap-y-8">{swatches}</div></div>
<div class="flex flex-col gap-2"><h2 class="pb-4 text-2xl font-semibold">Typography</h2>{type_rows}</div>
<div class="flex flex-col gap-6"><h2 class="text-2xl font-semibold">Radius</h2><div class="flex flex-wrap gap-10">{radius_cells}</div></div>
{elevation}
<div class="flex flex-col gap-10"><h2 class="text-2xl font-semibold">Components</h2>{''.join(blocks)}</div>
</section>"""


def build(path, system_id, name, intro, tokens, components, theme):
    seen = set()

    def ids(node):
        if "id" in node:
            assert node["id"] not in seen, node["id"]
            seen.add(node["id"])
        for child in node.get("children", []):
            ids(child)

    measured_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "heights.json")
    measured = json.load(open(measured_path)).get(system_id, {}) if os.path.exists(measured_path) else {}
    out = []
    parsed = []
    for component_name, width, usage, markup in components:
        node = parse(markup)
        assert node.get("id"), component_name
        ids(node)
        out.append({"name": component_name, "width": max(width, 120), "height": measured.get(node["id"], 0), "node": node})
        parsed.append((component_name, node, usage, width))
    section = parse(docs(system_id, name, intro, tokens, parsed, theme))
    data = {
        "id": system_id,
        "name": name,
        "project": "",
        "created": 0,
        "tokens": tokens,
        "components": out,
        "sections": [{"name": "Design system", "width": 1440, "node": section}],
    }
    with open(path, "w") as file:
        json.dump(data, file, ensure_ascii=False, indent="\t")
        file.write("\n")
    print(path, len(tokens), "tokens", len(out), "components", len(json.dumps(section)) // 1024, "KB docs")
