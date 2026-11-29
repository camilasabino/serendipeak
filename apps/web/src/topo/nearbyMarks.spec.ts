import { describe, expect, it } from 'vitest';
import type { MarkerFrame, MarkerRequest } from '../nearby/placeMarkers';
import { placeNearbyMarks } from './nearbyMarks';

const FRAME: MarkerFrame = { width: 800, height: 500, obstacles: [] };

function request(slug: string, x: number, y: number): MarkerRequest {
	return { slug, x, y, width: 110, height: 32 };
}

describe('placeNearbyMarks', () => {
	it('marks a neighbour where its summit stands, labelled beside it', () => {
		const [fitzRoy] = placeNearbyMarks([request('fitz-roy', 520, 140)], FRAME);

		expect(fitzRoy).toMatchObject({ slug: 'fitz-roy', x: 520, y: 140 });
		expect(fitzRoy!.label).toBeDefined();
	});

	it('leaves out a neighbour whose summit is past the map edge, however close its label could fit', () => {
		const placed = placeNearbyMarks(
			[
				request('west', -1, 200),
				request('east', 801, 200),
				request('north', 400, -0.5),
				request('south', 400, 501)
			],
			FRAME
		);

		expect(placed).toEqual([]);
	});

	it('keeps a summit exactly on the edge, which is still on the map', () => {
		expect(placeNearbyMarks([request('edge', 800, 250)], FRAME).map((box) => box.slug)).toEqual([
			'edge'
		]);
	});

	it('never puts a neighbour on the presented summit or its label', () => {
		const summitDisc = { left: 393, top: 243, right: 407, bottom: 257 };
		const summitPill = { left: 350, top: 207, right: 450, bottom: 237 };
		const frame = { ...FRAME, obstacles: [summitDisc, summitPill] };

		expect(placeNearbyMarks([request('on-summit', 400, 250)], frame)).toEqual([]);

		const [beside] = placeNearbyMarks([request('beside', 400, 290)], frame);
		expect(beside).toMatchObject({ x: 400, y: 290 });
		const label = beside!.label!;
		const box = {
			left: 400 + label.dx,
			top: 290 + label.dy,
			right: 400 + label.dx + 110,
			bottom: 290 + label.dy + 32
		};
		expect(box.top >= summitDisc.bottom || box.left >= summitDisc.right).toBe(true);
	});

	it('gives the nearer neighbour its place when two would collide, and drops a disc on a disc', () => {
		const placed = placeNearbyMarks(
			[request('nearer', 300, 300), request('farther', 303, 302)],
			FRAME
		);

		expect(placed.map((box) => box.slug)).toEqual(['nearer']);
	});

	it('marks a crowded neighbour without a name rather than moving it off its summit', () => {
		const crowded = {
			width: 130,
			height: 500,
			obstacles: [
				{ left: 0, top: 0, right: 130, bottom: 280 },
				{ left: 0, top: 345, right: 130, bottom: 500 }
			]
		};

		expect(placeNearbyMarks([request('crowded', 65, 310)], crowded)).toEqual([
			expect.objectContaining({ slug: 'crowded', x: 65, y: 310, label: undefined })
		]);
	});
});
