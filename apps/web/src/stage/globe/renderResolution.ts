/**
 * The most drawing-buffer pixels per CSS pixel the stage renders at. Cesium's cost grows with the
 * square of the ratio, so a 3x phone pays 2.25x the fragments of a 2x one for detail the eye cannot
 * resolve on a globe; its canvas is stretched by the browser from 2x instead.
 */
export const MAX_RENDER_PIXEL_RATIO = 2;

/** Drawing-buffer pixels per CSS pixel for a display: its own density, never below 1 or above the cap. */
export function renderPixelRatio(devicePixelRatio: number): number {
	if (!(devicePixelRatio >= 1)) {
		return 1;
	}

	return Math.round(Math.min(devicePixelRatio, MAX_RENDER_PIXEL_RATIO) * 100) / 100;
}

/**
 * A CSS font shorthand with every pixel length multiplied by `ratio`. Cesium draws label text
 * in drawing-buffer pixels, so a label that should measure 13 CSS px must be asked for at `13 * ratio`.
 */
export function scaleFontPixels(font: string, ratio: number): string {
	return font.replace(/(\d+(?:\.\d+)?)px/g, (_, size: string) => `${Number(size) * ratio}px`);
}
