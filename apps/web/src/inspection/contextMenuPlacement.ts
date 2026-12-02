import type { ScreenPoint } from '../stage/globe/atlasMarkers';

export interface BoxSize {
	width: number;
	height: number;
}

/**
 * Where a menu opened at `anchor` is drawn, as its top left corner: at the anchor, or as near to it
 * as keeps the whole menu inside the stage with `margin` to spare. A stage too small to hold it
 * keeps its top left.
 */
export function clampMenuPosition(
	anchor: ScreenPoint,
	menu: BoxSize,
	stage: BoxSize,
	margin: number
): ScreenPoint {
	return {
		x: clamp(anchor.x, margin, stage.width - menu.width - margin),
		y: clamp(anchor.y, margin, stage.height - menu.height - margin)
	};
}

function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(value, max));
}
