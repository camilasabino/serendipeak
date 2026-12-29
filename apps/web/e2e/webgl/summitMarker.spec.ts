import type { Page } from '@playwright/test';
import { SUMMIT_MARKER_STYLE } from '../../src/stage/globe/marker';
import { ACONCAGUA, DESKTOP, dragGlobe, expect, expectReadyStage, test } from './support/stage';
import { readSummit, type SummitDrawing } from './support/summit';

const { labelOffsetPixels, sign } = SUMMIT_MARKER_STYLE;
const SIGN_FOOT_PIXELS = labelOffsetPixels + sign.leader + sign.edge;

async function expectSignOverMark(page: Page): Promise<{ width: number }> {
	let reading: SummitDrawing | undefined;
	await expect
		.poll(
			async () => {
				reading = await readSummit(page);
				return reading?.plate !== undefined;
			},
			{ message: 'the sign stands over the mark' }
		)
		.toBe(true);

	const { mark, plate } = reading!;
	expect(plate!.left).toBeLessThan(mark.x);
	expect(plate!.right).toBeGreaterThan(mark.x);
	// The plate's foot ends in a coloured edge and stands on a leader, clear of the mark.
	const gap = mark.y - plate!.bottom;
	expect(gap).toBeGreaterThanOrEqual(SIGN_FOOT_PIXELS - 3);
	expect(gap).toBeLessThanOrEqual(SIGN_FOOT_PIXELS + 3);

	return { width: plate!.right - plate!.left };
}

test.describe('@webgl summit marker', () => {
	test('draws the mark and its sign on the phone layout and on desktop, and keeps both with the summit', async ({
		page
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(`/mountains/${ACONCAGUA.slug}`);
		await expectReadyStage(page);

		await expect.poll(async () => (await readSummit(page))?.mark !== undefined).toBe(true);
		await expectSignOverMark(page);

		await page.setViewportSize(DESKTOP);
		await expectSignOverMark(page);

		await test.step('the sign follows the summit through a drag', async () => {
			const before = (await readSummit(page))!.mark;
			// Upwards: on the flat test terrain the mark rests low in a wide stage, and would leave it.
			await dragGlobe(page, 0.12, -0.05);
			await expect
				.poll(async () => {
					const now = (await readSummit(page))?.mark;
					return now !== undefined && (now.x !== before.x || now.y !== before.y);
				})
				.toBe(true);
			await expectSignOverMark(page);
		});

		await page.setViewportSize({ width: 390, height: 844 });
		await expectSignOverMark(page);
		expect((await readSummit(page))?.mark).toBeDefined();
	});
});
