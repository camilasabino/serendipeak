export const STRUCTURAL_ASPECT_DELTA = 0.2;

export interface StageSize {
	width: number;
	height: number;
	/** How much of the right side a floating sheet covers; none unless given. */
	coverRight?: number;
	/** How far down the controls along the top edge reach, which a summit's sign must stand clear of. */
	controlsBottom?: number;
}

export function sameStageSize(a: StageSize, b: StageSize): boolean {
	return (
		a.width === b.width &&
		a.height === b.height &&
		a.coverRight === b.coverRight &&
		a.controlsBottom === b.controlsBottom
	);
}

export function stageAspect(size: StageSize): number {
	if (!(size.width > 0) || !(size.height > 0)) {
		return 0;
	}
	return size.width / size.height;
}

export function isStructuralAspectChange(previous: number, next: number): boolean {
	if (!(next > 0)) {
		return false;
	}
	if (!(previous > 0)) {
		return true;
	}
	const ratio = next / previous;
	return ratio >= 1 + STRUCTURAL_ASPECT_DELTA || ratio <= 1 / (1 + STRUCTURAL_ASPECT_DELTA);
}

/**
 * Where the reader's view is centred across the canvas, from -1 (left edge) to 1 (right edge). A
 * sheet floats over part of it, so the summit, the compass, the zoom and the map's centre all take
 * the middle of what the sheet leaves free instead of the middle of the canvas.
 */
export function viewCentreX({ width, coverRight = 0 }: StageSize): number {
	return width > 0 && coverRight > 0 ? -coverRight / width : 0;
}

/** Looking down more steeply than this (its sine), a view has less and less of an "ahead" to centre... */
const CENTRE_EASES_AT = 0.866;
/** ...and none at all almost straight down. */
const CENTRE_ENDS_AT = 0.996;

/**
 * How much of `viewCentreX` a view looking down with this sine takes. Off-centre and straight down is
 * a place and not a bearing: no level camera shows it there, and one close to it has to turn away
 * from north. So the offset eases out before that, as a flight climbs to see the whole globe.
 */
export function centreShare(downwardSine: number): number {
	const share = (CENTRE_ENDS_AT - Math.abs(downwardSine)) / (CENTRE_ENDS_AT - CENTRE_EASES_AT);

	return Math.min(1, Math.max(0, share));
}
