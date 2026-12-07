export const writeText = (text: string) => navigator.clipboard.writeText(text);
export const readText = () => navigator.clipboard.readText();
export const writeImage = async () => {};
export const readImage = async () => {
	throw new Error("Clipboard images are not available in the demo");
};
