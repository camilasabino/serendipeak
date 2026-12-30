import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeDetails, holdReadingPosition } from './panelWidthChange';

interface Box {
	top: number;
	height: number;
}

/**
 * A sheet 800 px tall holding a photograph and two paragraphs of the story, each where the test says,
 * measured from the top of the sheet's content.
 */
function sheetOf(boxes: Record<'photo' | 'a' | 'b', Box>, scrollTop: number) {
	const sheet = {
		scrollTop,
		getBoundingClientRect: () => new Rect(0, 800),
		querySelectorAll: (selector: string) =>
			selector === '[data-story] p' ? [part('a'), part('b')] : [part('photo'), part('a'), part('b')]
	};
	const parts = new Map<string, Element>();
	function part(name: keyof typeof boxes): Element {
		const known = parts.get(name) ?? {
			getBoundingClientRect: () => new Rect(boxes[name].top - sheet.scrollTop, boxes[name].height)
		};
		parts.set(name, known as Element);
		return known as Element;
	}

	return sheet as unknown as HTMLElement;
}

class Rect {
	constructor(
		readonly top: number,
		readonly height: number
	) {}

	get bottom() {
		return this.top + this.height;
	}
}

const layout = () => ({
	photo: { top: 0, height: 300 },
	a: { top: 300, height: 400 },
	b: { top: 700, height: 400 }
});

describe('holdReadingPosition', () => {
	it('leaves a sheet that was not scrolled where it is', () => {
		const sheet = sheetOf(layout(), 0);

		holdReadingPosition(sheet)();

		expect(sheet.scrollTop).toBe(0);
	});

	it('keeps a paragraph read halfway halfway, at its new length', () => {
		const boxes = layout();
		const sheet = sheetOf(boxes, 500);
		const restore = holdReadingPosition(sheet);
		boxes.a = { top: 100, height: 200 };

		restore();

		expect(sheet.scrollTop).toBe(200);
	});

	it('follows the text rather than the photograph beside it', () => {
		const boxes = layout();
		const sheet = sheetOf(boxes, 100);
		const restore = holdReadingPosition(sheet);
		boxes.a = { top: 40, height: 200 };

		restore();

		expect(boxes.a.top - sheet.scrollTop).toBe(200);
	});
});

describe('changeDetails', () => {
	afterEach(() => vi.unstubAllGlobals());

	function browser({ reduced, transitions }: { reduced: boolean; transitions: boolean }) {
		const attributes = new Set<string>();
		let finish = () => {};
		const startViewTransition = vi.fn((apply: () => void) => {
			apply();
			return {
				ready: Promise.resolve(),
				finished: new Promise<void>((resolve) => {
					finish = resolve;
				})
			};
		});
		vi.stubGlobal('document', {
			getElementById: () => null,
			documentElement: {
				setAttribute: (name: string) => attributes.add(name),
				removeAttribute: (name: string) => attributes.delete(name)
			},
			...(transitions && { startViewTransition })
		});
		vi.stubGlobal('matchMedia', () => ({ matches: reduced }));

		return { attributes, startViewTransition, finish: () => finish() };
	}

	it.each([
		['a browser without view transitions', { reduced: false, transitions: false }],
		['a reader who asked for less motion', { reduced: true, transitions: true }]
	])('applies the change at once for %s', (_name, options) => {
		const { startViewTransition } = browser(options);
		const update = vi.fn();

		changeDetails(update);

		expect(update).toHaveBeenCalledTimes(1);
		expect(startViewTransition).not.toHaveBeenCalled();
	});

	it('names the transition only while it runs', async () => {
		const { attributes, finish } = browser({ reduced: false, transitions: true });
		const update = vi.fn();

		changeDetails(update);

		expect(update).toHaveBeenCalledTimes(1);
		expect([...attributes]).toEqual(['data-panel-transition']);
		finish();
		await vi.waitFor(() => expect(attributes.size).toBe(0));
	});
});
