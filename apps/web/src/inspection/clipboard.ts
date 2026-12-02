/** Writes the text to the clipboard; rejects where the browser has none or refuses. */
export function writeToClipboard(text: string): Promise<void> {
	return typeof navigator.clipboard?.writeText === 'function'
		? navigator.clipboard.writeText(text)
		: Promise.reject(new Error('The clipboard is not available'));
}
