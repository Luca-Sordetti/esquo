const memory = new Map<string, string>();
const storage: Storage = {
	get length() {
		return memory.size;
	},
	key: (index) => [...memory.keys()][index] ?? null,
	getItem: (key) => memory.get(key) ?? null,
	setItem: (key, value) => void memory.set(key, String(value)),
	removeItem: (key) => void memory.delete(key),
	clear: () => memory.clear(),
};
Object.defineProperty(window, "localStorage", { value: storage, configurable: true });

const theme = new URLSearchParams(location.search).get("theme");
if (theme === "light" || theme === "dark") storage.setItem("theme", theme);
