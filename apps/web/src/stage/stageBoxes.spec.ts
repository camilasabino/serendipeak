import { describe, expect, it } from 'vitest';
import { runsUnder } from './stageBoxes';

const CONTROL = { left: 100, top: 100, right: 144, bottom: 144 };
const nameFrom = (left: number) => ({ left, top: 110, right: left + 80, bottom: 134 });

describe('runsUnder', () => {
	it('is clear of everything when nothing is near', () => {
		expect(runsUnder(nameFrom(300), [CONTROL])).toBe(false);
		expect(runsUnder(nameFrom(300), [])).toBe(false);
	});

	it('hides a name as soon as it touches a control', () => {
		expect(runsUnder(nameFrom(146), [CONTROL])).toBe(false);
		expect(runsUnder(nameFrom(144), [CONTROL])).toBe(true);
	});

	it('brings a hidden name back only once it is well clear, so it never blinks on the edge', () => {
		expect(runsUnder(nameFrom(150), [CONTROL], true)).toBe(true);
		expect(runsUnder(nameFrom(155), [CONTROL], true)).toBe(false);
	});
});
