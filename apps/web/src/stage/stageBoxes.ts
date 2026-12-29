import type { ScreenBox } from './globe/atlasMarkers';

export const OPEN_HELP = '[data-navigation-help]:not([hidden])';
/** Panels opened over the stage that carry no `data-stage-obstacle` of their own. */
export const OPEN_PANELS = `${OPEN_HELP}, .maplibre-legend-control-with-toggle:not(.maplibre-legend-control-collapsed) .maplibre-legend-control-panel`;
/** The same panels whether open or not, to be watched. */
const PANELS = '[data-navigation-help], [data-more-controls], .maplibre-legend-control-panel';
/** The day's title, which steps aside for marks and so is never an obstacle to them here. */
const OBSTACLES = `[data-stage-obstacle]:not([data-stage-title]), ${OPEN_PANELS}`;

/** How much of the right side of `element` the floating sheet covers, in CSS pixels. */
export function stageCover(element: Element): number {
	return Number.parseFloat(getComputedStyle(element).getPropertyValue('--stage-cover')) || 0;
}

export function boxWithin(origin: DOMRect, { left, top, right, bottom }: DOMRect): ScreenBox {
	return {
		left: left - origin.left,
		top: top - origin.top,
		right: right - origin.left,
		bottom: bottom - origin.top
	};
}

/** On a wide window the site's header floats over the stage's top edge; in fullscreen it is not there. */
export function headerBox(container: Element): ScreenBox | undefined {
	if (document.fullscreenElement) {
		return undefined;
	}
	const header = document.querySelector('header')?.getBoundingClientRect();
	const { left, top, right } = container.getBoundingClientRect();

	return header && header.bottom - top > 1
		? { left: 0, top: 0, right: right - left, bottom: header.bottom - top }
		: undefined;
}

/** Calls back when a panel over the stage opens or closes, once its new shape can be read. */
export function watchPanels(container: HTMLElement, onChange: () => void): () => void {
	const stage = container.closest('[data-stage]');
	if (!stage) {
		return () => {};
	}
	const observer = new MutationObserver((changes) => {
		if (changes.some(({ target }) => isPanelChange(target))) {
			lastRead.delete(container);
			requestAnimationFrame(onChange);
		}
	});
	observer.observe(stage, {
		subtree: true,
		attributes: true,
		attributeFilter: ['class', 'hidden']
	});

	return () => observer.disconnect();
}

export function isPanelChange(target: Node): boolean {
	return (
		target instanceof Element &&
		(target.matches(PANELS) ||
			target.querySelector(':scope > .maplibre-legend-control-panel') !== null)
	);
}

const FRESH_MS = 200;
const lastRead = new WeakMap<Element, { at: number; boxes: ScreenBox[] }>();

/**
 * Everything a name drawn on the terrain or the map must not run under, relative to `container`.
 * Reading it lays the page out, so while the view moves it is read at most five times a second.
 */
export function stageBoxes(container: HTMLElement): readonly ScreenBox[] {
	const stage = container.closest('[data-stage]');
	if (!stage) {
		return [];
	}
	const last = lastRead.get(container);
	const now = performance.now();
	if (last && now - last.at < FRESH_MS) {
		return last.boxes;
	}

	const origin = container.getBoundingClientRect();
	const boxes: ScreenBox[] = [];
	for (const element of stage.querySelectorAll(OBSTACLES)) {
		if (element.checkVisibility?.({ visibilityProperty: true }) === false) {
			continue;
		}
		const box = boxWithin(origin, element.getBoundingClientRect());
		if (box.right > box.left && box.bottom > box.top) {
			boxes.push(box);
		}
	}
	const header = headerBox(container);
	if (header) {
		boxes.push(header);
	}
	const cover = stageCover(container);
	if (cover > 0) {
		const { width, height } = origin;
		boxes.push({ left: width - cover, top: 0, right: width, bottom: height });
	}
	lastRead.set(container, { at: now, boxes });

	return boxes;
}

const TOUCH_PIXELS = 1;
const RETURN_PIXELS = 10;

/**
 * Whether `box` runs under any of `boxes`. A name hides as soon as it touches a control and returns
 * only when well clear, so it never blinks on the edge.
 */
export function runsUnder(box: ScreenBox, boxes: readonly ScreenBox[], hidden = false): boolean {
	const by = hidden ? RETURN_PIXELS : TOUCH_PIXELS;

	return boxes.some(
		(other) =>
			box.left - by < other.right &&
			box.right + by > other.left &&
			box.top - by < other.bottom &&
			box.bottom + by > other.top
	);
}
