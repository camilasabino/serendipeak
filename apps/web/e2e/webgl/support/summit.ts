import type { Page } from '@playwright/test';
import { SUMMIT_MARKER_STYLE } from '../../../src/stage/globe/marker';

export interface SummitDrawing {
	mark: { x: number; y: number };
	plate: { left: number; right: number; bottom: number } | undefined;
}

const { labelOffsetPixels, sign } = SUMMIT_MARKER_STYLE;

/**
 * Finds the summit on the stage by what it is made of, since the canvas holds no DOM to ask: the
 * mark is the only solid block in its colour, and the sign's plate is the run of basalt over its
 * leader.
 */
export async function readSummit(page: Page): Promise<SummitDrawing | undefined> {
	const stage = (await page.locator('canvas').first().boundingBox())!;
	const shot = (await page.screenshot({ clip: stage })).toString('base64');

	return page.evaluate(
		async ({ png, colors, reach }) => {
			const image = new Image();
			image.src = `data:image/png;base64,${png}`;
			await image.decode();
			const bitmap = await createImageBitmap(image);
			const surface = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
			surface.drawImage(bitmap, 0, 0);
			const { data, width, height } = surface.getImageData(0, 0, bitmap.width, bitmap.height);
			const near = (x: number, y: number, hex: string, tolerance: number) => {
				const at = (y * width + x) * 4;
				const value = Number.parseInt(hex.slice(1), 16);
				return (
					Math.abs(data[at]! - (value >> 16)) <= tolerance &&
					Math.abs(data[at + 1]! - ((value >> 8) & 255)) <= tolerance &&
					Math.abs(data[at + 2]! - (value & 255)) <= tolerance
				);
			};
			const solid = (x: number, y: number) => {
				for (let dy = -2; dy <= 2; dy += 1) {
					for (let dx = -2; dx <= 2; dx += 1) {
						if (!near(x + dx, y + dy, colors.mark, 10)) return false;
					}
				}
				return true;
			};

			let mark: { x: number; y: number } | undefined;
			for (let y = 3; y < height - 3 && !mark; y += 1) {
				for (let x = 3; x < width - 3; x += 1) {
					if (solid(x, y)) {
						mark = { x, y };
						break;
					}
				}
			}
			if (!mark) return undefined;

			// Between the letters and the coloured edge along the plate's foot, so nothing breaks the run.
			// The sign is not on whole pixels, so that strip is looked for over a few rows.
			const onPlate = (x: number, y: number) => near(x, y, colors.basalt, 6);
			const { x: middle, y: summit } = mark;
			const row = [0, 1, 2, 3]
				.map((step) => summit - reach - step)
				.find((y) => onPlate(middle, y) && onPlate(middle - 30, y) && onPlate(middle + 30, y));
			if (row === undefined) return { mark, plate: undefined };
			let left = mark.x;
			let right = mark.x;
			while (left > 0 && onPlate(left - 1, row)) left -= 1;
			while (right < width - 1 && onPlate(right + 1, row)) right += 1;
			if (right - left < 40) return { mark, plate: undefined };

			let bottom = row;
			while (bottom < height - 1 && onPlate(mark.x - 30, bottom + 1)) bottom += 1;

			return { mark, plate: { left, right, bottom } };
		},
		{
			png: shot,
			colors: SUMMIT_MARKER_STYLE.colors,
			reach: Math.ceil(labelOffsetPixels + sign.leader + sign.edge)
		}
	);
}
