import fr from "@/locales/fr";

export type Language = "en" | "fr";

const dictionaries: Partial<Record<Language, Record<string, string>>> = { fr };

function stored() {
	try {
		return localStorage.getItem("language");
	} catch {
		return null;
	}
}

export const languageChoice = stored();
export const language: Language = (languageChoice ?? navigator.language).toLowerCase().startsWith("fr") ? "fr" : "en";
const strings = dictionaries[language] ?? {};
document.documentElement.lang = language;

export function t(text: string, values?: Record<string, string | number>) {
	const translated = strings[text] ?? text;
	if (!values) return translated;
	return translated.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}
