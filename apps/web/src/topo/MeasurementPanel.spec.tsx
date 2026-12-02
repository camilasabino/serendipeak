import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { textsOf } from '../mountain-page/test-support/markup';
import { UnitPreferenceProvider } from '../units/UnitPreferenceContext';
import { fixedPreference } from '../units/test-support';
import type { UnitSystem } from '../units/unitSystem';
import {
	finishMeasurement,
	INACTIVE,
	placePoint,
	startMeasurement,
	type MeasurementState
} from './measurement';
import { describeSegments, measurementAnnouncement, measurementPrompt } from './measurementCopy';
import { MeasurementPanel } from './MeasurementPanel';

const EIGER = { latitude: 46.5775, longitude: 8.0053 };
const MATTERHORN = { latitude: 45.9763, longitude: 7.6586 };
const MONT_BLANC = { latitude: 45.8327, longitude: 6.8652 };

const first = startMeasurement(INACTIVE);
const one = placePoint(first, EIGER);
const two = placePoint(one, MATTERHORN);
const three = placePoint(two, MONT_BLANC);
const finished = finishMeasurement(three);

function render(state: MeasurementState, system: UnitSystem = 'metric'): string {
	return renderToStaticMarkup(
		<UnitPreferenceProvider value={fixedPreference(system)}>
			<MeasurementPanel
				state={state}
				markCenterRef={null}
				onMarkCenter={() => undefined}
				onUndo={() => undefined}
				onFinish={() => undefined}
				onClear={() => undefined}
				onNew={() => undefined}
				onDone={() => undefined}
			/>
		</UnitPreferenceProvider>
	);
}

describe('MeasurementPanel', () => {
	it('draws nothing while not measuring', () => {
		expect(render(INACTIVE)).toBe('');
	});

	it('keeps its heading, and the card’s marks, in every state', () => {
		for (const state of [first, one, two, three, finished]) {
			const html = render(state);

			expect(textsOf(html, 'p')[0]).toBe('Measure distance');
			expect(html).toMatch(/role="group"[^>]*aria-label="Distance measurement"/);
			expect(html).toContain('data-stage-obstacle=""');
		}
	});

	it.each([
		[first, 'Select the first point on the map.'],
		[one, 'Select the next point to extend the path.']
	])('asks for the next point until there is a leg to total', (state, prompt) => {
		const html = render(state);

		expect(html).toContain(prompt);
		expect(html).not.toContain('Total distance');
		expect(html).not.toContain('segment');
	});

	it('shows the total and the number of segments from the second point on', () => {
		const html = render(two);

		expect(html).toContain('Total distance');
		expect(html).toMatch(/data-measurement-figure=""[^>]*><span[^>]*>72\.0<\/span> <span[^>]*>km</);
		expect(textsOf(html, 'p')).toContain('1 segment');
		expect(html).not.toContain('Select the');
		expect(textsOf(render(three), 'p')).toContain('2 segments');
	});

	it('adds the legs: three places total more than the first two', () => {
		const figure = (state: MeasurementState) =>
			Number(/data-measurement-figure=""[^>]*><span[^>]*>([\d.]+)</.exec(render(state))![1]);

		expect(figure(three)).toBeGreaterThan(figure(two));
	});

	it('keeps the same buttons through every state that takes places, so nothing rearranges', () => {
		for (const state of [first, one, two, three]) {
			expect(textsOf(render(state), 'button')).toEqual([
				'Use map center',
				'Undo',
				'Finish',
				'Clear',
				'Done'
			]);
		}
	});

	it('names Undo and Finish for what they do, keeping their visible words in the name', () => {
		const html = render(two);

		expect(html).toMatch(/<button[^>]*aria-label="Undo last point"[^>]*>Undo</);
		expect(html).toMatch(/<button[^>]*aria-label="Finish measurement"[^>]*>Finish</);
	});

	it('disables in place the buttons that have nothing to do, leaving them reachable', () => {
		const disabledNames = (state: MeasurementState) =>
			[...render(state).matchAll(/<button[^>]*aria-disabled="(true|false)"[^>]*>([^<]*)</g)]
				.filter((match) => match[1] === 'true')
				.map((match) => match[2]);

		expect(disabledNames(first)).toEqual(['Undo', 'Finish', 'Clear']);
		expect(disabledNames(one)).toEqual(['Finish']);
		expect(disabledNames(two)).toEqual([]);
		expect(disabledNames(three)).toEqual([]);
		expect(render(first)).not.toMatch(/<button[^>]*\sdisabled/);
	});

	it('offers a new measurement and Done once finished, with the total and the segments kept', () => {
		const html = render(finished);

		expect(textsOf(html, 'button')).toEqual(['New measurement', 'Done']);
		expect(html).toContain('Total distance');
		expect(textsOf(html, 'p')).toContain('2 segments');
		expect(html).not.toContain('Use map center');
	});

	it('puts nothing where Finish was: it is not one of the two buttons that replace it', () => {
		expect(textsOf(render(three), 'button')).toContain('Finish');
		expect(textsOf(render(finished), 'button')).not.toContain('Finish');
		expect(textsOf(render(finished), 'button')).not.toContain('Clear');
	});

	it('words the total in the reader’s units', () => {
		const metric = render(two);
		const imperial = render(two, 'imperial');

		expect(metric).toContain('Total distance');
		expect(metric).toMatch(/>72\.0<\/span> <span[^>]*>km</);
		expect(imperial).toMatch(/>44\.7<\/span> <span[^>]*>mi</);
		expect(metric).not.toMatch(/walk|route|elevation/i);
	});

	it('describes the Use map center button by what the card asks for, or the total it extends', () => {
		for (const state of [first, one, two]) {
			const html = render(state);
			const id = /aria-describedby="([^"]+)"/.exec(html)![1]!;

			expect(html).toContain(`id="${id}"`);
		}
	});

	it('can take focus after Finish, without being a stop of the tab order', () => {
		expect(render(three)).toContain('tabindex="-1"');
	});
});

describe('segments', () => {
	it.each([
		[1, '1 segment'],
		[2, '2 segments'],
		[12, '12 segments']
	])('counts %i as "%s"', (count, words) => {
		expect(describeSegments(count)).toBe(words);
	});
});

describe('measurement announcements', () => {
	it('says what to do next, then the total in the reader’s units with its segments', () => {
		expect(measurementPrompt(INACTIVE)).toBeUndefined();
		expect(measurementPrompt(two)).toBeUndefined();
		expect(measurementPrompt(finished)).toBeUndefined();
		expect(measurementAnnouncement(INACTIVE, 'metric')).toBe('');
		expect(measurementAnnouncement(first, 'metric')).toBe('Select the first point on the map.');
		expect(measurementAnnouncement(one, 'metric')).toBe(
			'Select the next point to extend the path.'
		);
		expect(measurementAnnouncement(two, 'metric')).toBe(
			'Total distance: 72.0 kilometers, 1 segment'
		);
		expect(measurementAnnouncement(two, 'imperial')).toBe('Total distance: 44.7 miles, 1 segment');
	});

	it('says when the measurement is finished', () => {
		expect(measurementAnnouncement(finished, 'metric')).toMatch(
			/^Measurement finished\. Total distance: [\d.]+ kilometers, 2 segments$/
		);
	});

	it('changes only when the path or the units do, so the reader is not told a thing twice', () => {
		expect(measurementAnnouncement(three, 'metric')).toBe(measurementAnnouncement(three, 'metric'));
		expect(measurementAnnouncement(three, 'metric')).not.toBe(
			measurementAnnouncement(three, 'imperial')
		);
		expect(measurementAnnouncement(three, 'metric')).not.toBe(
			measurementAnnouncement(two, 'metric')
		);
	});
});
