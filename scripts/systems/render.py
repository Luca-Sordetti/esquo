import html, json, os, sys

VOID = {"input", "img", "br", "hr", "path", "rect", "circle", "line", "polyline", "polygon", "ellipse"}

def render(node, comps, props=None, texts=None):
    texts = texts or {}
    if node["tag"] == "instance":
        comp = comps[node["component"]]
        values = node.get("props", {})
        attrs, ts = {}, {}
        for key, d in comp.get("props", {}).items():
            v = values.get(key, d.get("default"))
            if d["type"] == "variant": attrs[f"data-{key}"] = v
            elif d["type"] == "text": ts[d["node"]] = v
        return render(comp, comps, attrs, ts)
    attrs = dict(node.get("attrs", {}))
    if props: attrs.update(props)
    if node.get("class"): attrs["class"] = node["class"]
    if node.get("props") and props is None:
        for key, d in node["props"].items():
            if d["type"] == "variant": attrs[f"data-{key}"] = d["default"]
    a = "".join(f' {k}="{html.escape(str(v))}"' for k, v in attrs.items())
    tag = node["tag"]
    if tag in VOID: return f"<{tag}{a}/>" if tag != "input" else f"<{tag}{a}>"
    inner = html.escape(texts.get(node.get("id"), node.get("text", ""))) if "text" in node or node.get("id") in texts else "".join(render(c, comps, None, texts) for c in node.get("children", []))
    return f"<{tag}{a}>{inner}</{tag}>"

out = []
for name in sys.argv[2:]:
    data = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "systems", f"{name}.json")))
    comps = {c["node"]["id"]: c["node"] for c in data["components"]}
    theme = "\n".join(f"{k}: {v};" for k, v in data["tokens"].items() if k.startswith("--"))
    fonts = "".join(f'<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family={k[7:].replace(" ", "+")}:{v}">' for k, v in data["tokens"].items() if k.startswith("google:"))
    items = "".join(f'<div class="m" data-id="{c["node"]["id"]}" style="width:{c["width"]}px">{render(c["node"], comps)}</div>' for c in data["components"])
    out.append(f'<!doctype html><html><head>{fonts}<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4.1.11"></script><style type="text/tailwindcss">@theme {{ {theme} }}</style><style>.m{{display:flow-root}}</style></head><body style="margin:0">{items}</body></html>')
    open(os.path.join(sys.argv[1], f"{name}.html"), "w").write(out[-1])
