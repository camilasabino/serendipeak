import type { UnitSystem } from '../units/unitSystem';

/** The units MapLibre's scale control measures in, for each of the reader's systems. */
export type ScaleUnit = 'metric' | 'imperial';

export function scaleUnitFor(system: UnitSystem): ScaleUnit {
	return system === 'imperial' ? 'imperial' : 'metric';
}

/**
 * The longest the scale bar may be. MapLibre rounds the distance down to 1, 2, 3, 5 or 10 times a
 * power of ten, so the bar is never shorter than half of this. The narrow maximum keeps that
 * shortest bar at least as wide as the widest label, which the bar's chip does not grow to fit.
 */
const WIDE_SCALE_PX = 120;
const NARROW_SCALE_PX = 96;
const NARROW_STAGE_PX = 560;

export function scaleMaxWidthPx(stageWidth: number): number {
	return stageWidth > 0 && stageWidth < NARROW_STAGE_PX ? NARROW_SCALE_PX : WIDE_SCALE_PX;
}
