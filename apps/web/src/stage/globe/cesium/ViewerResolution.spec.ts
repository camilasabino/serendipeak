import { describe, expect, it, vi } from 'vitest';
import { ViewerResolution, type ResolutionHost } from './ViewerResolution';

function setup(devicePixelRatio: number, initialScale = 1) {
	const viewer = {
		resolutionScale: initialScale,
		destroyed: false,
		resize: vi.fn(),
		isDestroyed() {
			return this.destroyed;
		}
	};
	const queries: { query: string; listeners: Set<() => void> }[] = [];
	const resizeListeners = new Set<() => void>();
	const host = {
		devicePixelRatio,
		addEventListener: (_type: 'resize', listener: () => void) => resizeListeners.add(listener),
		removeEventListener: (_type: 'resize', listener: () => void) =>
			resizeListeners.delete(listener),
		matchMedia(query: string) {
			const entry = { query, listeners: new Set<() => void>() };
			queries.push(entry);

			return {
				addEventListener: (_type: 'change', listener: () => void) => entry.listeners.add(listener),
				removeEventListener: (_type: 'change', listener: () => void) =>
					entry.listeners.delete(listener)
			};
		}
	};
	const resolution = new ViewerResolution(viewer, host as ResolutionHost);
	const armed = () => queries.at(-1)!;
	const set = (next: number) => {
		(host as { devicePixelRatio: number }).devicePixelRatio = next;
	};

	return { viewer, host, resolution, queries, armed, resizeListeners, set };
}

describe('ViewerResolution', () => {
	it('renders at the display density at once and resizes the canvas on the spot', () => {
		const { viewer } = setup(2);

		expect(viewer.resolutionScale).toBe(2);
		expect(viewer.resize).toHaveBeenCalledTimes(1);
	});

	it('leaves a standard display alone', () => {
		const { viewer } = setup(1);

		expect(viewer.resolutionScale).toBe(1);
		expect(viewer.resize).not.toHaveBeenCalled();
	});

	it('caps a very dense display', () => {
		expect(setup(3).viewer.resolutionScale).toBe(2);
	});

	it('follows a density change, announces it, and watches for the next one', () => {
		const { viewer, resolution, armed, set, queries } = setup(1);
		const changed = vi.fn();
		resolution.listen(changed);
		expect(armed().query).toBe('(resolution: 1dppx)');

		set(2);
		[...armed().listeners].forEach((listener) => listener());

		expect(viewer.resolutionScale).toBe(2);
		expect(changed).toHaveBeenCalledTimes(1);
		expect(queries.at(-1)!.query).toBe('(resolution: 2dppx)');
		expect(queries[0]!.listeners.size).toBe(0);
	});

	it('also follows a resize, and announces a change only once however many events report it', () => {
		const { viewer, resolution, resizeListeners, armed, set } = setup(1);
		const changed = vi.fn();
		resolution.listen(changed);

		set(2);
		[...resizeListeners].forEach((listener) => listener());
		[...armed().listeners].forEach((listener) => listener());
		[...resizeListeners].forEach((listener) => listener());

		expect(viewer.resolutionScale).toBe(2);
		expect(changed).toHaveBeenCalledTimes(1);
	});

	it('does not announce a change the cap hides', () => {
		const { resolution, resizeListeners, set } = setup(2);
		const changed = vi.fn();
		resolution.listen(changed);

		set(3);
		[...resizeListeners].forEach((listener) => listener());

		expect(changed).not.toHaveBeenCalled();
	});

	it('stops listening to everything once released, and ignores a viewer that is gone', () => {
		const { viewer, resolution, resizeListeners, armed, set } = setup(1);
		const changed = vi.fn();
		resolution.listen(changed);
		const query = armed();
		const resize = [...resizeListeners];
		const media = [...query.listeners];

		resolution.release();
		expect(resizeListeners.size).toBe(0);
		expect(query.listeners.size).toBe(0);

		set(2);
		[...resize, ...media].forEach((listener) => listener());
		expect(changed).not.toHaveBeenCalled();
		expect(viewer.resolutionScale).toBe(1);
	});

	it('does not touch a destroyed viewer', () => {
		const { viewer, resizeListeners, set } = setup(1);

		viewer.destroyed = true;
		set(2);
		[...resizeListeners].forEach((listener) => listener());

		expect(viewer.resolutionScale).toBe(1);
	});
});
