import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import * as Y from "yjs";

const source = process.argv[2] ?? join(homedir(), "Documents/Esquo/Acme website.esquo");
const out = join(import.meta.dirname, "public/project");

const doc = new Y.Doc();
if (existsSync(join(source, "snapshot.bin"))) Y.applyUpdate(doc, readFileSync(join(source, "snapshot.bin")));
const log = existsSync(join(source, "updates.log")) ? readFileSync(join(source, "updates.log")) : Buffer.alloc(0);
for (let cursor = 0; cursor + 4 <= log.length;) {
	const size = log.readUInt32LE(cursor);
	if (cursor + 4 + size > log.length) break;
	Y.applyUpdate(doc, log.subarray(cursor + 4, cursor + 4 + size));
	cursor += 4 + size;
}

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "chats"), { recursive: true });
writeFileSync(join(out, "state.bin"), Y.encodeStateAsUpdate(doc));
cpSync(join(source, "preview.json"), join(out, "preview.json"));
if (existsSync(join(source, "assets"))) cpSync(join(source, "assets"), join(out, "assets"), { recursive: true });

const chats = readdirSync(join(source, "chats"))
	.filter((file) => file.endsWith(".json"))
	.map((file) => {
		const chat = { ...JSON.parse(readFileSync(join(source, "chats", file), "utf8")), resume: {} };
		writeFileSync(join(out, "chats", file), JSON.stringify(chat));
		return { id: chat.id, title: chat.title, updated: chat.updated };
	})
	.sort((a, b) => b.updated - a.updated);

const { id, name } = JSON.parse(readFileSync(join(source, "project.json"), "utf8"));
writeFileSync(join(out, "project.json"), JSON.stringify({ id, name, chats }));
console.log(`Synced ${name}: ${chats.length} chats, ${readFileSync(join(out, "state.bin")).length} bytes of state`);
