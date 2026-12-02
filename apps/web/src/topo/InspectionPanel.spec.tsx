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

const awaiting = startInspection(INSPECTION_INACTIVE);
const selected = selectPlace(awaiting, { latitude: -32.65321, longitude: -70.01112 });

function render(state: InspectionState): string {
	return renderToStaticMarkup(
		<InspectionPanel
			state={state}
			markCenterRef={null}
			onMarkCenter={() => undefined}
			onDone={() => undefined}
		/>
	);
}

describe('InspectionPanel', () => {
	it('draws nothing while not inspecting', () => {
		expect(render(INSPECTION_INACTIVE)).toBe('');
	});

	it('names itself by its heading and is an obstacle the map keeps clear of', () => {
		const html = render(awaiting);
		const id = /<p id="([^"]+)"[^>]*>Coordinates</.exec(html)![1];

		expect(html).toContain(`aria-labelledby="${id}"`);
		expect(html).toMatch(/role="group"/);
		expect(html).toContain('data-stage-obstacle=""');
	});

	it('asks for a point until one is selected', () => {
		const html = render(awaiting);

		expect(html).toContain('Click or tap a point on the map to get its coordinates.');
		expect(html).not.toContain('Latitude');
	});

	it('shows latitude then longitude, to five places, labelled WGS 84', () => {
		const html = render(selected);

		expect(html).not.toContain('Click or tap a point on the map to get its coordinates.');
		expect(textsOf(html, 'dt')).toEqual(['Latitude', 'Longitude']);
		expect(textsOf(html, 'dd')).toEqual(['32.65321° S', '70.01112° W']);
		expect(html).toContain('WGS 84');
	});

	it('says another point updates the result once one is selected, and not before', () => {
		expect(render(selected)).toContain('Select another point to update.');
		expect(render(awaiting)).not.toContain('Select another point to update.');
	});

	it('shows Copy but names it Copy coordinates, and Copy is the primary action', () => {
		const html = render(selected);

		expect(html).toMatch(/<button[^>]*aria-label="Copy coordinates"[^>]*>Copy</);
		expect(html).toMatch(/<button[^>]*class="[^"]*primary[^"]*"[^>]*>Copy</);
	});

	it('keeps the same three buttons in every state, so nothing rearranges', () => {
		for (const state of [awaiting, selected]) {
			expect(textsOf(render(state), 'button')).toEqual(['Use map center', 'Copy', 'Done']);
		}
	});

	it('disables Copy in place until there is something to copy, leaving it reachable', () => {
		const disabledNames = (state: InspectionState) =>
			[...render(state).matchAll(/<button[^>]*aria-disabled="(true|false)"[^>]*>([^<]*)</g)]
				.filter((match) => match[1] === 'true')
				.map((match) => match[2]);

		expect(disabledNames(awaiting)).toEqual(['Copy']);
		expect(disabledNames(selected)).toEqual([]);
		expect(render(awaiting)).not.toMatch(/<button[^>]*\sdisabled/);
	});

	it('keeps a status region mounted for the copy notice, empty to begin with', () => {
		expect(render(selected)).toMatch(/<span role="status"[^>]*><\/span>/);
	});

	it('describes Use map center by what the card asks for while it asks', () => {
		const html = render(awaiting);
		const id = /<p id="([^"]+)"[^>]*>Click or tap/.exec(html)![1];

		expect(html).toContain(`aria-describedby="${id}"`);
		expect(render(selected)).not.toContain('aria-describedby');
	});

	it('words no elevation, since the map does not read the terrain here', () => {
		expect(render(selected)).not.toMatch(/elevation|altitude/i);
	});
});

describe('inspection announcements', () => {
	it('says what to do, then each place selected', () => {
		expect(inspectionPrompt(INSPECTION_INACTIVE)).toBeUndefined();
		expect(inspectionPrompt(selected)).toBeUndefined();
		expect(inspectionAnnouncement(INSPECTION_INACTIVE)).toBe('');
		expect(inspectionAnnouncement(awaiting)).toBe(
			'Click or tap a point on the map to get its coordinates.'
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
