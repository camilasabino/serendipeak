import type { MountainImage } from '../api/contract';
import { intrinsicDimensions } from './renditions';

export const FALLBACK_RATIO = 3 / 2;
export const RATIO_TOLERANCE = 0.01;

export function intrinsicRatio(image: MountainImage): number | undefined {
	const dimensions = intrinsicDimensions(image);

	return dimensions ? dimensions.width / dimensions.height : undefined;
}

export function pageRatio(image: MountainImage, observed?: number): number {
	const intrinsic = intrinsicRatio(image);
	const usable = observed !== undefined && Number.isFinite(observed) && observed > 0;

	if (intrinsic === undefined) {
		return usable ? observed : FALLBACK_RATIO;
	}

	return usable && Math.abs(observed / intrinsic - 1) > RATIO_TOLERANCE ? observed : intrinsic;
}

const TALLEST = 4 / 5;
const WIDEST = 3;

/**
 * The shape of the sheet's frame. A panorama is shown whole at its own shape, and a portrait fills a
 * tall frame: what it loses comes off its foreground, never its summit, and the viewer always shows
 * it whole.
 */
export function frameRatio(naturalRatio: number): number {
	return Math.min(WIDEST, Math.max(TALLEST, naturalRatio));
}
