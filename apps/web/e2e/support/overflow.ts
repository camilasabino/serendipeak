import type { Page } from '@playwright/test';

// How far the document scrolls sideways. Measured against the root box, not clientWidth: where
// scrollbars are hidden, clientWidth still counts the gutter that `scrollbar-gutter: stable`
// reserves, which reads as negative overflow and conceals real overflow narrower than it.
export function horizontalOverflowOf(page: Page): Promise<number> {
	return page.evaluate(() => {
		const root = document.documentElement;
		return root.scrollWidth - root.getBoundingClientRect().width;
	});
}
