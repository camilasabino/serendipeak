import { describe, expect, it } from 'vitest';
import { EASED_TRAVEL_SIDES, easesTo, restorationAfterResize } from './cameraIntent';

const SUMMIT = { center: [8.0055, 46.5776] as [number, number], zoom: 11.6 };
const SURROUNDINGS = { center: [7.83, 46.28] as [number, number], zoom: 8.7 };

describe('restorationAfterResize', () => {
	it('puts the summit view back for a map that still shows it', () => {
		expect(
			restorationAfterResize('summit', { summit: SUMMIT, surroundings: SURROUNDINGS })
		).toEqual({
			intent: 'summit',
			target: SUMMIT
		});
	});

	it('puts the surroundings back for a map that still shows them, at the new size', () => {
		expect(
			restorationAfterResize('surroundings', { summit: SUMMIT, surroundings: SURROUNDINGS })
		).toEqual({ intent: 'surroundings', target: SURROUNDINGS });
	});

	it('gives way to the summit view when the new size has no neighbour to frame', () => {
		expect(
			restorationAfterResize('surroundings', { summit: SUMMIT, surroundings: undefined })
		).toEqual({
			intent: 'summit',
			target: SUMMIT
		});
	});

	it('never moves a view the reader made', () => {
		expect(restorationAfterResize('free', { summit: SUMMIT, surroundings: SURROUNDINGS })).toEqual({
			intent: 'free',
			target: undefined
		});
	});
});

describe('easesTo', () => {
	const viewport = { width: 800, height: 500 };

	it('eases a move within a screen or so', () => {
		expect(easesTo(0, viewport)).toBe(true);
		expect(easesTo(600, viewport)).toBe(true);
		expect(easesTo(EASED_TRAVEL_SIDES * 800, viewport)).toBe(true);
	});

	it('jumps rather than ease across places the reader never asked for', () => {
		expect(easesTo(EASED_TRAVEL_SIDES * 800 + 1, viewport)).toBe(false);
		expect(easesTo(50_000, viewport)).toBe(false);
	});

	it('jumps when the distance cannot be measured', () => {
		expect(easesTo(Number.NaN, viewport)).toBe(false);
		expect(easesTo(Number.POSITIVE_INFINITY, viewport)).toBe(false);
	});
});
