import type { Page } from '@playwright/test';
import { SUMMIT_MARKER_STYLE } from '../../../src/stage/globe/marker';

export interface SummitDrawing {
	disc: { x: number; y: number };
	pill: { left: number; right: number; bottom: number } | undefined;
}

/**
 * Finds the summit on the stage by what it is made of, since the canvas holds no DOM to ask: the
 * disc is the only solid copper block, and the pill is the uniform run just above it that only
 * basalt at the pill's alpha can make. The plate is translucent, so the terrain behind it shows
 * through and its colour is no fixed value: it must lie between basalt dimmed by the alpha (a black
 * backdrop) and that plus the whole backdrop share (a white one).
 */
export async function readSummit(page: Page): Promise<SummitDrawing | undefined> {
	const stage = (await page.locator('canvas').first().boundingBox())!;
	const shot = (await page.screenshot({ clip: stage })).toString('base64');

	return page.evaluate(
		async ({ png, colors, plateAlpha }) => {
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
			const channels = (x: number, y: number) => {
				const at = (y * width + x) * 4;
				return [data[at]!, data[at + 1]!, data[at + 2]!];
			};
			const sameAs = (x: number, y: number, reference: number[], tolerance: number) =>
				channels(x, y).every((value, index) => Math.abs(value - reference[index]!) <= tolerance);
			const basaltOverAnything = (x: number, y: number, tolerance: number) => {
				const basalt = Number.parseInt(colors.basalt.slice(1), 16);
				const base = [basalt >> 16, (basalt >> 8) & 255, basalt & 255];
				return channels(x, y).every((value, index) => {
					const dimmed = base[index]! * plateAlpha;
					return (
						value >= dimmed - tolerance && value <= dimmed + (1 - plateAlpha) * 255 + tolerance
					);
				});
			};
			const solid = (x: number, y: number) => {
				for (let dy = -2; dy <= 2; dy += 1) {
					for (let dx = -2; dx <= 2; dx += 1) {
						if (!near(x + dx, y + dy, colors.copper, 10)) return false;
					}
				}
				return true;
			};

			let disc: { x: number; y: number } | undefined;
			for (let y = 3; y < height - 3 && !disc; y += 1) {
				for (let x = 3; x < width - 3; x += 1) {
					if (solid(x, y)) {
						disc = { x, y };
						break;
					}
				}
			}
			if (!disc) return undefined;

			// Below the text, inside the pill's lower padding, so the run of basalt is not broken by letters.
			const row = disc.y - 16;
			if (!basaltOverAnything(disc.x, row, 6)) return { disc, pill: undefined };
			const plate = channels(disc.x, row);
			let left = disc.x;
			let right = disc.x;
			while (left > 0 && sameAs(left - 1, row, plate, 6)) left -= 1;
			while (right < width - 1 && sameAs(right + 1, row, plate, 6)) right += 1;
			if (right - left < 40) return { disc, pill: undefined };

			let bottom = row;
			while (bottom < height - 1 && sameAs(disc.x - 30, bottom + 1, plate, 6)) bottom += 1;

			return { disc, pill: { left, right, bottom } };
		},
		{
			png: shot,
			colors: SUMMIT_MARKER_STYLE.colors,
			plateAlpha: SUMMIT_MARKER_STYLE.summit.pill.backgroundAlpha
		}
	);
}
