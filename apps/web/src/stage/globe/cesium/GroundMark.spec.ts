import * as cesium from 'cesium';
import type { Viewer } from 'cesium';
import { describe, expect, it } from 'vitest';
import type { CesiumModule } from './CesiumModule';
import { GROUND_MARK_ID, GroundMark } from './GroundMark';

const MATTERHORN = { latitude: 45.9763, longitude: 7.6586 };
const EIGER = { latitude: 46.5775, longitude: 8.0053 };

function setup() {
	const entities = new cesium.EntityCollection();
	let destroyed = false;
	const credits = new Set<cesium.Credit>();
	const viewer = {
		creditDisplay: {
			addStaticCredit: (credit: cesium.Credit) => credits.add(credit),
			removeStaticCredit: (credit: cesium.Credit) => credits.delete(credit)
		},
		isDestroyed: () => destroyed,
		entities,
		scene: { canvas: { width: 800, clientWidth: 400 } }
	};
	const ratios: number[] = [];
	const mark = new GroundMark(
		cesium as unknown as CesiumModule,
		viewer as unknown as Viewer,
		(ratio) => {
			ratios.push(ratio);
			return { image: {} as HTMLCanvasElement, width: 18, height: 18 };
		}
	);

	return {
		mark,
		entities,
		ratios,
		credits,
		destroy: () => {
			destroyed = true;
		}
	};
}

function drawn(entities: cesium.EntityCollection) {
	const entity = entities.getById(GROUND_MARK_ID)!;
	const time = cesium.JulianDate.now();
	const at = cesium.Cartographic.fromCartesian(entity.position!.getValue(time)!);

	return {
		latitude: cesium.Math.toDegrees(at.latitude),
		longitude: cesium.Math.toDegrees(at.longitude),
		billboard: {
			heightReference: entity.billboard!.heightReference?.getValue(time),
			width: entity.billboard!.width?.getValue(time),
			height: entity.billboard!.height?.getValue(time),
			disableDepthTestDistance: entity.billboard!.disableDepthTestDistance?.getValue(time)
		}
	};
}

describe('GroundMark', () => {
	it('stands on the terrain at the place, hidden by whatever is in front of it', () => {
		const { mark, entities, ratios } = setup();

		mark.show(MATTERHORN);

		const { latitude, longitude, billboard } = drawn(entities);
		expect(latitude).toBeCloseTo(MATTERHORN.latitude, 9);
		expect(longitude).toBeCloseTo(MATTERHORN.longitude, 9);
		expect(billboard).toMatchObject({
			heightReference: cesium.HeightReference.CLAMP_TO_TERRAIN,
			width: 18,
			height: 18
		});
		expect(billboard.disableDepthTestDistance).toBeUndefined();
		expect(ratios).toEqual([2]);
	});

	it('keeps one mark as the place is replaced or redrawn, and none once taken away', () => {
		const { mark, entities } = setup();
		mark.show(MATTERHORN);
		mark.show(EIGER);
		mark.redrawForDensity();

		expect(entities.values).toHaveLength(1);
		expect(drawn(entities).latitude).toBeCloseTo(EIGER.latitude, 9);

		mark.show(undefined);
		mark.redrawForDensity();
		expect(entities.values).toHaveLength(0);
		expect(mark.shown).toBeUndefined();
	});

	it('credits the elevation source only while a place is marked', () => {
		const { mark, credits } = setup();
		expect(credits.size).toBe(0);

		mark.show(MATTERHORN);
		mark.show(EIGER);

		const [credit, ...rest] = [...credits];
		expect(rest).toEqual([]);
		expect(credit!.showOnScreen).toBe(true);
		expect(credit!.html).toContain('https://mapterhorn.com/attribution');

		mark.show(undefined);
		expect(credits.size).toBe(0);
	});

	it('leaves a destroyed viewer alone', () => {
		const { mark, destroy } = setup();
		mark.show(MATTERHORN);
		destroy();

		expect(() => mark.release()).not.toThrow();
	});
});
