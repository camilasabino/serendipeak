import type { ScreenBox } from '../stage/globe/atlasMarkers';
import { runsUnder } from '../stage/stageBoxes';

export interface TitleSpot {
	left: number;
	top: number;
}

/** Air between the title and anything it stands beside. */
const GAP_PX = 10;
const STEP_PX = 8;
/** Moving sideways breaks the margin the title shares with the page, so it costs more than moving up. */
const SIDEWAYS_COST = 1.5;

/**
 * The free place nearest to the title's own. `home` is the left and bottom
 * edge the title normally stands on, `area` the part of the stage it may use and `taken` everything
 * already standing there. Undefined when no place is large enough.
 */
export function findTitleSpot(
	home: { left: number; bottom: number },
	{ width, height }: { width: number; height: number },
	area: ScreenBox,
	taken: readonly ScreenBox[]
): TitleSpot | undefined {
	let best: TitleSpot | undefined;
	let bestCost = Infinity;
	const lowest = Math.min(home.bottom, area.bottom) - height;
	for (let left = home.left; left + width <= area.right; left += STEP_PX) {
		const sideways = (left - home.left) * SIDEWAYS_COST;
		if (sideways >= bestCost) break;
		for (let top = lowest; top >= area.top; top -= STEP_PX) {
			const cost = sideways + (lowest - top);
			if (cost >= bestCost) break;
			const box = {
				left: left - GAP_PX,
				top: top - GAP_PX,
				right: left + width + GAP_PX,
				bottom: top + height + GAP_PX
			};
			if (runsUnder(box, taken)) continue;
			best = { left, top };
			bestCost = cost;
			break;
		}
	}
	return best;
}
