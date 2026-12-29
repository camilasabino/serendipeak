/** Focuses a stage button or, while its group is folded away, the button that unfolds it. */
export function focusStageControl(button: HTMLElement | null, options?: FocusOptions): void {
	const folded = button?.closest('[data-more-controls][hidden]');
	const target = folded
		? document.querySelector<HTMLElement>(`[aria-controls="${folded.id}"]`)
		: button;
	target?.focus(options);
}
