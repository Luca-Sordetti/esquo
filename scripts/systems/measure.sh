#!/bin/sh
set -e
cd "$(dirname "$0")"
pages=$(mktemp -d)
python3 render.py "$pages" esquo shadcn material
dev-browser --headless -t 90 > heights.json <<JS
const page = await browser.getPage("measure");
const out = {};
for (const name of ["esquo", "shadcn", "material"]) {
	await page.goto("file://$pages/" + name + ".html");
	await page.waitForFunction(() => document.querySelector("style[type='text/tailwindcss']") && document.fonts.ready);
	await new Promise((resolve) => setTimeout(resolve, 1500));
	out[name] = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".m")].map((element) => [element.dataset.id, Math.ceil(element.getBoundingClientRect().height)])));
}
console.log(JSON.stringify(out));
JS
rm -rf "$pages"
for name in esquo shadcn material; do python3 "$name.py" "../../systems/$name.json"; done
