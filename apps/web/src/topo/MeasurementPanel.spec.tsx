import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { textsOf } from '../mountain-page/test-support/markup';
import { UnitPreferenceProvider } from '../units/UnitPreferenceContext';
import { fixedPreference } from '../units/test-support';
import type { UnitSystem } from '../units/unitSystem';
import { INACTIVE, placePoint, startMeasurement, type MeasurementState } from './measurement';
import { measurementAnnouncement, measurementPrompt } from './measurementCopy';
import { MeasurementCrosshair, MeasurementPanel } from './MeasurementPanel';

const EIGER = { latitude: 46.5775, longitude: 8.0053 };
const MATTERHORN = { latitude: 45.9763, longitude: 7.6586 };

const first = startMeasurement(INACTIVE);
const second = placePoint(first, EIGER);
const complete = placePoint(second, MATTERHORN);

function render(state: MeasurementState, system: UnitSystem = 'metric'): string {
	return renderToStaticMarkup(
		<UnitPreferenceProvider value={fixedPreference(system)}>
			<MeasurementPanel
				state={state}
				markCenterRef={null}
				onMarkCenter={() => undefined}
				onClear={() => undefined}
				onDone={() => undefined}
			/>
		</UnitPreferenceProvider>
	);
}

describe('MeasurementPanel', () => {
	it('draws nothing while not measuring', () => {
		expect(render(INACTIVE)).toBe('');
	});

	it.each([
		[first, 'Select the first point'],
		[second, 'Select the second point']
	])('asks for the next point while one is awaited', (state, prompt) => {
		const html = render(state);

		expect(html).toContain(prompt);
		expect(html).not.toContain('Straight-line distance');
		expect(html).toMatch(/role="group"[^>]*aria-label="Distance measurement"/);
		expect(html).toContain('data-stage-obstacle=""');
	});

	it('keeps the same three buttons in every state, so nothing rearranges', () => {
		for (const state of [first, second, complete]) {
			expect(textsOf(render(state), 'button')).toEqual(['Mark center', 'Clear', 'Done']);
		}
	});

	it('disables in place the button that has nothing to do, leaving it reachable', () => {
		const disabledNames = (state: MeasurementState) =>
			[...render(state).matchAll(/<button[^>]*aria-disabled="(true|false)"[^>]*>([^<]*)</g)]
				.filter((match) => match[1] === 'true')
				.map((match) => match[2]);

		expect(disabledNames(first)).toEqual(['Clear']);
		expect(disabledNames(second)).toEqual([]);
		expect(disabledNames(complete)).toEqual(['Mark center']);
		expect(render(first)).not.toMatch(/<button[^>]*\sdisabled/);
	});

	it('names the result a straight-line distance, in the reader’s units', () => {
		const metric = render(complete);
		const imperial = render(complete, 'imperial');

		expect(metric).toContain('Straight-line distance');
		expect(metric).toMatch(/>72\.0<\/span> <span[^>]*>km</);
		expect(imperial).toMatch(/>44\.7<\/span> <span[^>]*>mi</);
		expect(metric).not.toMatch(/walk|route|elevation/i);
	});

	it('describes the Mark center button by what the card asks for', () => {
		const html = render(first);
		const id = /<p id="([^"]+)"/.exec(html)![1];

		expect(html).toContain(`aria-describedby="${id}"`);
	});
});

describe('MeasurementCrosshair', () => {
	it('marks the middle of the map only while a point is awaited', () => {
		const shown = (state: MeasurementState) =>
			renderToStaticMarkup(<MeasurementCrosshair state={state} />).includes('<svg');

		expect(shown(first)).toBe(true);
		expect(shown(second)).toBe(true);
		expect(shown(complete)).toBe(false);
		expect(shown(INACTIVE)).toBe(false);
	});

	it('is hidden from assistive technology', () => {
		expect(renderToStaticMarkup(<MeasurementCrosshair state={first} />)).toContain(
			'aria-hidden="true"'
		);
	});
});

describe('measurement announcements', () => {
	it('says what to do next, then the result in the reader’s units', () => {
		expect(measurementPrompt(INACTIVE)).toBeUndefined();
		expect(measurementPrompt(complete)).toBeUndefined();
		expect(measurementAnnouncement(INACTIVE, 'metric')).toBe('');
		expect(measurementAnnouncement(first, 'metric')).toBe('Select the first point');
		expect(measurementAnnouncement(second, 'metric')).toBe('Select the second point');
		expect(measurementAnnouncement(complete, 'metric')).toBe(
			'Straight-line distance: 72.0 kilometers'
		);
		expect(measurementAnnouncement(complete, 'imperial')).toBe(
			'Straight-line distance: 44.7 miles'
		);
	});
});
