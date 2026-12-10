import { afterEach, describe, expect, it, vi } from 'vitest';
import { TOPO_COPY } from '../topoCopy';
import { mapLibreStrings, rewordMap } from './mapWording';

function fakeMap() {
	const desktop = { textContent: 'Use Ctrl + scroll to zoom the map' };
	const mobile = { textContent: 'Use two fingers to move the map' };
	const attributes = new Map<string, string>();
	const canvas = {
		setAttribute: (name: string, value: string) => attributes.set(name, value)
	} as unknown as HTMLCanvasElement;
	const container = {
		querySelectorAll: (selector: string) =>
			selector === '.maplibregl-desktop-message' ? [desktop] : [mobile]
	} as unknown as HTMLElement;

	return {
		map: { getCanvas: () => canvas, getContainer: () => container },
		attributes,
		desktop,
		mobile
	};
}

afterEach(() => vi.unstubAllGlobals());

describe('MapLibre wording', () => {
	it("keeps MapLibre's own English notices", () => {
		expect(mapLibreStrings('en')).toMatchObject({
			'CooperativeGesturesHandler.WindowsHelpText': 'Use Ctrl + scroll to zoom the map',
			'CooperativeGesturesHandler.MacHelpText': 'Use ⌘ + scroll to zoom the map',
			'CooperativeGesturesHandler.MobileHelpText': 'Use two fingers to move the map'
		});
	});

	it.each([
		['Macintosh', TOPO_COPY.es.commandScrollHint],
		['Windows NT 10.0', TOPO_COPY.es.ctrlScrollHint]
	])('rewrites what a drawn map already says, for %s', (userAgent, wheel) => {
		vi.stubGlobal('navigator', { userAgent });
		const { map, attributes, desktop, mobile } = fakeMap();

		rewordMap(map, 'es');

		expect(attributes.get('aria-label')).toBe(TOPO_COPY.es.canvasLabel);
		expect(desktop.textContent).toBe(wheel);
		expect(mobile.textContent).toBe(TOPO_COPY.es.twoFingerHint);
	});
});
