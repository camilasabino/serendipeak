import { describe, expect, it } from 'vitest';
import { findTitleSpot } from './titleSpot';

const home = { left: 16, bottom: 560 };
const area = { left: 0, top: 240, right: 378, bottom: 656 };
const size = { width: 200, height: 52 };
const box = (left: number, top: number, right: number, bottom: number) => ({
	left,
	top,
	right,
	bottom
});

describe('findTitleSpot', () => {
	it('rises over a low mark', () => {
		expect(findTitleSpot(home, size, area, [box(100, 520, 260, 560)])).toEqual({
			left: 16,
			top: 452
		});
	});

	it('stands beside a mark that leaves no room above or below', () => {
		const spot = findTitleSpot(home, size, area, [box(0, 240, 120, 656)]);
		expect(spot!.left).toBeGreaterThanOrEqual(130);
	});

	it('finds nothing on a crowded stage', () => {
		expect(findTitleSpot(home, size, area, [box(0, 300, 378, 600)])).toBeUndefined();
	});

	it('finds nothing for a title larger than the room it is given', () => {
		expect(findTitleSpot(home, { width: 400, height: 52 }, area, [])).toBeUndefined();
	});
});
