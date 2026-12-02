import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { textsOf } from '../mountain-page/test-support/markup';
import {
	INSPECTION_INACTIVE,
	selectPlace,
	startInspection,
	type InspectionState
} from './inspection';
import { inspectionAnnouncement, inspectionPrompt } from './inspectionCopy';
import { InspectionPanel } from './InspectionPanel';
import type { TerrainElevationState } from './elevation/terrainElevation';
import { UnitPreferenceProvider } from '../units/UnitPreferenceContext';
import { fixedPreference } from '../units/test-support';
import type { UnitSystem } from '../units/unitSystem';

const awaiting = startInspection(INSPECTION_INACTIVE);
const selected = selectPlace(awaiting, { latitude: -32.65321, longitude: -70.01112 });

function render(
	state: InspectionState,
	elevation?: TerrainElevationState,
	system: UnitSystem = 'metric'
): string {
	return renderToStaticMarkup(
		<UnitPreferenceProvider value={fixedPreference(system)}>
			<InspectionPanel
				state={state}
				elevation={elevation}
				markCenterRef={null}
				onMarkCenter={() => undefined}
				onDone={() => undefined}
			/>
		</UnitPreferenceProvider>
	);
}

const PLACE = { latitude: -32.65321, longitude: -70.01112 };

/** The elevation section: its label, and the figure or what stands in for it. */
function terrain(html: string): string[] {
	const start = textsOf(html, 'p').indexOf('Approx. terrain elevation');

	return start < 0 ? [] : textsOf(html, 'p').slice(start, start + 2);
}

describe('InspectionPanel', () => {
	it('draws nothing while not inspecting', () => {
		expect(render(INSPECTION_INACTIVE)).toBe('');
	});

	it('names itself by its heading and is an obstacle the map keeps clear of', () => {
		const html = render(awaiting);
		const id = /<p id="([^"]+)"[^>]*>Point info</.exec(html)![1];

		expect(html).toContain(`aria-labelledby="${id}"`);
		expect(html).toMatch(/role="group"/);
		expect(html).toContain('data-stage-obstacle=""');
	});

	it('asks for a point until one is selected', () => {
		const html = render(awaiting);

		expect(html).toContain(
			'Select a point on the map to view its coordinates and approximate elevation.'
		);
		expect(html).not.toContain('Latitude');
	});

	it('shows latitude then longitude, to five places, labelled WGS 84', () => {
		const html = render(selected);

		expect(html).not.toContain(
			'Select a point on the map to view its coordinates and approximate elevation.'
		);
		expect(textsOf(html, 'dt')).toEqual(['Latitude', 'Longitude']);
		expect(textsOf(html, 'dd')).toEqual(['32.65321° S', '70.01112° W']);
		expect(html).toContain('WGS 84');
	});

	it('says another point updates the result once one is selected, and not before', () => {
		expect(render(selected)).toContain('Select another point to update.');
		expect(render(awaiting)).not.toContain('Select another point to update.');
	});

	it('copies from an icon in the Coordinates heading, named Copy coordinates', () => {
		const html = render(selected);
		const button = /<button[^>]*aria-label="Copy coordinates"[^>]*>(.*?)<\/button>/s.exec(html)!;

		expect(button[1]).toMatch(/^<svg[^>]*aria-hidden="true"/);
		expect(textsOf(button[0], 'button')).toEqual(['']);
		expect(html.indexOf('>Coordinates<')).toBeLessThan(
			html.indexOf('aria-label="Copy coordinates"')
		);
		expect(html.indexOf('aria-label="Copy coordinates"')).toBeLessThan(html.indexOf('>Latitude<'));
	});

	it('gives the copy icon a tooltip of the same words, kept out of the accessibility tree', () => {
		expect(render(selected)).toMatch(
			/<span aria-hidden="true"[^>]*data-visible="false"[^>]*>Copy coordinates<\/span>/
		);
	});

	it('offers no copy before a place is selected, and never one for the elevation', () => {
		expect(render(awaiting)).not.toContain('Copy');
		for (const html of [
			render(selected),
			render(selected, { phase: 'available', place: PLACE, meters: 6894 })
		]) {
			expect(html.match(/aria-label="Copy[^"]*"/g)).toEqual(['aria-label="Copy coordinates"']);
			expect(html).not.toMatch(/Copy all|Copy elevation|>Copy</);
		}
	});

	it('keeps Use map center and Done as the only actions in the bottom row, in every state', () => {
		const actions = (html: string) => html.slice(html.lastIndexOf('<div class="'));

		for (const html of [render(awaiting), render(selected)]) {
			expect(textsOf(actions(html), 'button')).toEqual(['Use map center', 'Done']);
		}
	});

	it('keeps a status region mounted for the copy notice, empty to begin with', () => {
		expect(render(selected)).toMatch(/<span role="status"[^>]*><\/span>/);
	});

	it('describes Use map center by what the card asks for while it asks', () => {
		const html = render(awaiting);
		const id = /<p id="([^"]+)"[^>]*>Select a point/.exec(html)![1];

		expect(html).toContain(`aria-describedby="${id}"`);
		expect(render(selected)).not.toContain('aria-describedby');
	});

	it('shows neither section before a place is selected', () => {
		const html = render(awaiting);

		expect(html).not.toContain('Approx. terrain elevation');
		expect(html).not.toContain('WGS 84');
	});
});

describe('InspectionPanel terrain elevation', () => {
	it('shows the coordinates and a loading elevation the moment a place is selected', () => {
		const html = render(selected);

		expect(html).toContain('32.65321° S');
		expect(textsOf(html, 'dt')).toEqual(['Latitude', 'Longitude']);
		expect(terrain(html)).toEqual(['Approx. terrain elevation', 'Loading elevation…']);
	});

	it('shows the loading elevation while the state is another place’s or has not begun', () => {
		const other: TerrainElevationState = {
			phase: 'available',
			place: { latitude: 35.36056, longitude: 138.7275 },
			meters: 3766
		};

		expect(terrain(render(selected, other))[1]).toBe('Loading elevation…');
		expect(terrain(render(selected, { phase: 'idle' }))[1]).toBe('Loading elevation…');
	});

	it('shows the approximate elevation, in meters, once it is known', () => {
		const html = render(selected, { phase: 'available', place: PLACE, meters: 6894 });

		expect(terrain(html)[1]).toBe('6,895 m');
		expect(html).not.toContain('Loading elevation');
	});

	it('shows the same elevation in feet when the reader prefers them, from the same meters', () => {
		const available: TerrainElevationState = { phase: 'available', place: PLACE, meters: 6894 };

		expect(terrain(render(selected, available, 'imperial'))[1]).toBe('22,620 ft');
		expect(terrain(render(selected, available, 'metric'))[1]).toBe('6,895 m');
	});

	it('shows a negative elevation as it is', () => {
		const html = render(selected, { phase: 'available', place: PLACE, meters: -84.5 });

		expect(terrain(html)[1]).toBe('-85 m');
	});

	it('says plainly when there is no elevation', () => {
		const html = render(selected, { phase: 'unavailable', place: PLACE });

		expect(terrain(html)[1]).toBe('Elevation unavailable');
		expect(html).not.toContain('Loading elevation');
	});

	it('shows only the label and the figure, with no source line, and claims no precision', () => {
		for (const elevation of [
			undefined,
			{ phase: 'available', place: PLACE, meters: 6894 },
			{ phase: 'unavailable', place: PLACE }
		] as const) {
			const html = render(selected, elevation);

			expect(terrain(html)).toHaveLength(2);
			expect(html).not.toMatch(/Mapterhorn|DEM|accurate|survey|exact|official/i);
		}
	});

	it('keeps the WGS 84 label with the coordinates, apart from the elevation', () => {
		const html = render(selected, { phase: 'available', place: PLACE, meters: 6894 });

		expect(html.indexOf('WGS 84')).toBeLessThan(html.indexOf('Approx. terrain elevation'));
		expect(terrain(html).join(' ')).not.toContain('WGS 84');
	});

	it('is not itself a live region, so no lookup is announced as it begins or ends', () => {
		const html = render(selected, { phase: 'available', place: PLACE, meters: 6894 });
		const section = html.slice(html.indexOf('Approx. terrain elevation'));

		expect(section.slice(0, section.indexOf('<button'))).not.toMatch(/aria-live|role="status"/);
	});
});

describe('inspection announcements', () => {
	it('says what to do, then each place selected', () => {
		expect(inspectionPrompt(INSPECTION_INACTIVE)).toBeUndefined();
		expect(inspectionPrompt(selected)).toBeUndefined();
		expect(inspectionAnnouncement(INSPECTION_INACTIVE)).toBe('');
		expect(inspectionAnnouncement(awaiting)).toBe(
			'Select a point on the map to view its coordinates and approximate elevation.'
		);
		expect(inspectionAnnouncement(selected)).toBe(
			'Selected location: latitude 32.65321 degrees south, longitude 70.01112 degrees west'
		);
	});

	it('words the same place the same, so selecting it again is not read twice', () => {
		const again = selectPlace(selected, { latitude: -32.653212, longitude: -70.011119 });

		expect(inspectionAnnouncement(again)).toBe(inspectionAnnouncement(selected));
	});
});

describe('inspection announcements with the terrain elevation', () => {
	const COORDINATES =
		'Selected location: latitude 32.65321 degrees south, longitude 70.01112 degrees west';

	it('adds nothing while the elevation loads, so a lookup is never announced as it begins', () => {
		expect(inspectionAnnouncement(selected, { phase: 'loading', place: PLACE })).toBe(COORDINATES);
		expect(inspectionAnnouncement(selected, { phase: 'idle' })).toBe(COORDINATES);
	});

	it('adds nothing for an elevation that belongs to another place', () => {
		const other: TerrainElevationState = {
			phase: 'available',
			place: { latitude: 35.36056, longitude: 138.7275 },
			meters: 3766
		};

		expect(inspectionAnnouncement(selected, other)).toBe(COORDINATES);
	});

	it('says the elevation once, with the place, when it arrives, in the reader’s units', () => {
		const available: TerrainElevationState = { phase: 'available', place: PLACE, meters: 6894 };

		expect(inspectionAnnouncement(selected, available, 'metric')).toBe(
			`${COORDINATES}. Approximate terrain elevation 6,895 meters`
		);
		expect(inspectionAnnouncement(selected, available, 'imperial')).toBe(
			`${COORDINATES}. Approximate terrain elevation 22,620 feet`
		);
	});

	it('says when there is no elevation', () => {
		expect(inspectionAnnouncement(selected, { phase: 'unavailable', place: PLACE })).toBe(
			`${COORDINATES}. Terrain elevation unavailable`
		);
	});

	it('says nothing of elevation before a place is selected', () => {
		expect(inspectionAnnouncement(awaiting, { phase: 'unavailable', place: PLACE })).toBe(
			'Select a point on the map to view its coordinates and approximate elevation.'
		);
	});
});

describe('InspectionPanel without terrain at the middle', () => {
	const panel = (notice: string | undefined) =>
		renderToStaticMarkup(
			<InspectionPanel
				state={awaiting}
				notice={notice}
				markCenterRef={null}
				onMarkCenter={() => undefined}
				onDone={() => undefined}
			/>
		);

	it('says why in a live region that is mounted before it has anything to say', () => {
		expect(panel('')).toMatch(/<p role="status" class="[^"]*"><\/p>/);
		expect(textsOf(panel('No terrain at the center of the view.'), 'p')).toContain(
			'No terrain at the center of the view.'
		);
	});

	it('draws no such region where the middle always has a place', () => {
		expect(panel(undefined).match(/role="status"/g)).toBeNull();
	});
});
