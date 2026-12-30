import { flushSync } from 'react-dom';
import { DETAILS_PANEL_ID } from './detailsCopy';

/** What a reader may be looking at in the sheet, in the order it is read. */
const READABLE = 'h1, h2, p, figure, dl > div, li';

/** Set on the root while the sheet changes, so panelTransition.css names nothing at other times. */
const TRANSITION_ATTRIBUTE = 'data-panel-transition';

/**
 * Notes what the reader has at the top of a scrolled sheet, and returns what puts it back there once
 * the sheet has been laid out again at another width. The editorial text is preferred over whatever
 * stands beside it, and a paragraph read halfway stays halfway.
 */
export function holdReadingPosition(sheet: HTMLElement): () => void {
	if (sheet.scrollTop === 0) {
		return () => {};
	}
	const view = sheet.getBoundingClientRect();
	const shows = (element: Element) => {
		const box = element.getBoundingClientRect();
		return box.height > 0 && box.bottom > view.top + 1 && box.top < view.bottom;
	};
	const anchor =
		[...sheet.querySelectorAll('[data-story] p')].find(shows) ??
		[...sheet.querySelectorAll(READABLE)].find(shows);
	if (!anchor) {
		return () => {};
	}
	const box = anchor.getBoundingClientRect();
	const offset = box.top - view.top;
	const read = offset < 0 ? -offset / box.height : 0;

	return () => {
		const moved = anchor.getBoundingClientRect();
		const wanted = read > 0 ? -read * moved.height : offset;
		sheet.scrollTop += moved.top - sheet.getBoundingClientRect().top - wanted;
	};
}

/**
 * Applies a change to how much of the window the sheet takes. The page is laid out once, at its new
 * widths, so both maps are sized once; what glides between the two is a picture of each, where the
 * browser can take one and the reader has not asked for less motion.
 */
export function changeDetails(update: () => void): void {
	const sheet = document.getElementById(DETAILS_PANEL_ID);
	const restore = sheet ? holdReadingPosition(sheet) : undefined;
	const apply = () => {
		flushSync(update);
		restore?.();
	};
	if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
		apply();
		return;
	}
	const root = document.documentElement;
	root.setAttribute(TRANSITION_ATTRIBUTE, '');
	const transition = document.startViewTransition(apply);
	const done = () => root.removeAttribute(TRANSITION_ATTRIBUTE);
	// A newer change skips this one, which rejects `ready`; the newer one still ends in `finished`.
	transition.ready.catch(() => {});
	void transition.finished.then(done, done);
}
