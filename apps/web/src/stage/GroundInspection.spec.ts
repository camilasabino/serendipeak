import { describe, expect, it } from 'vitest';
import type { Coordinates } from '../api/contract';
import { InspectionElevation } from '../inspection/elevation/InspectionElevation';
import type { TerrainElevationSource } from '../inspection/elevation/TerrainElevationSource';
import { FakeGlobeScene } from '../test/FakeGlobeScene';
import { FakeSceneFactory } from '../test/FakeSceneFactory';
import { GroundInspection } from './GroundInspection';
import { SceneSession } from './SceneSession';
import { SceneStore } from './SceneStore';

const EIGER = { latitude: 46.5775, longitude: 8.0053 };
const MATTERHORN = { latitude: 45.9763, longitude: 7.6586 };
const AT = { x: 10, y: 20 };

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

class FakeSource implements TerrainElevationSource {
	readonly lookups: { place: Coordinates; signal: AbortSignal }[] = [];
	private readonly answers: ((meters: number) => void)[] = [];

	elevationAt(place: Coordinates, signal: AbortSignal): Promise<number | undefined> {
		this.lookups.push({ place, signal });
		return new Promise((resolve) => this.answers.push(resolve));
	}

	answer(index: number, meters: number) {
		this.answers[index]!(meters);
	}
}

function setup() {
	const source = new FakeSource();
	const tool = new GroundInspection(new InspectionElevation(source));
	const scene = new FakeGlobeScene();
	tool.setSubject('eiger');
	const release = tool.attach(scene);

	return { source, tool, scene, release };
}

const rightClick = (scene: FakeGlobeScene, place: Coordinates) =>
	scene.ground!.contextMenu(place, AT);

describe('GroundInspection', () => {
	it('picks only while on, and marks and looks up each place taken', () => {
		const { source, tool, scene } = setup();
		scene.ground!.pick(EIGER);
		expect(tool.inspection.snapshot()).toEqual({ phase: 'inactive' });
		expect(source.lookups).toEqual([]);

		tool.start();
		expect(scene.pickingStates.at(-1)).toBe(true);
		scene.ground!.pick(EIGER);
		scene.ground!.pick(MATTERHORN);

		expect(scene.groundMarks.at(-1)).toEqual(MATTERHORN);
		expect(source.lookups.map((lookup) => lookup.place)).toEqual([EIGER, MATTERHORN]);
		expect(source.lookups[0]!.signal.aborted).toBe(true);
	});

	it('never applies a late height to a later place', async () => {
		const { source, tool, scene } = setup();
		tool.start();
		scene.ground!.pick(EIGER);
		scene.ground!.pick(MATTERHORN);

		source.answer(0, 3000);
		await flush();
		expect(tool.elevation.snapshot()).toEqual({ phase: 'loading', place: MATTERHORN });

		source.answer(1, 4000);
		await flush();
		expect(tool.elevation.snapshot()).toEqual({
			phase: 'available',
			place: MATTERHORN,
			meters: 4000
		});
	});

	it('takes the middle of the view, and nothing where it shows no terrain', () => {
		const { tool, scene } = setup();
		tool.start();

		expect(tool.inspectCenter()).toBe(false);
		expect(tool.inspection.snapshot()).toEqual({ phase: 'awaiting' });

		scene.viewCenter = EIGER;
		expect(tool.inspectCenter()).toBe(true);
		expect(tool.inspection.snapshot()).toEqual({ phase: 'selected', place: EIGER });
	});

	it('opens the menu without touching the tool, the mark or the height', () => {
		const { source, tool, scene } = setup();
		tool.start();
		scene.ground!.pick(EIGER);
		const marks = scene.groundMarks.length;

		rightClick(scene, MATTERHORN);

		expect(tool.contextMenu.snapshot()).toEqual({ place: MATTERHORN, at: AT });
		expect(scene.ground!.menuOpen()).toBe(true);
		expect(tool.inspection.snapshot()).toEqual({ phase: 'selected', place: EIGER });
		expect(scene.groundMarks).toHaveLength(marks);
		expect(source.lookups).toHaveLength(1);

		scene.ground!.viewChanged();
		expect(tool.contextMenu.snapshot()).toBeUndefined();
	});

	it('starts at the menu’s place from Point info here', () => {
		const { tool, scene } = setup();
		rightClick(scene, MATTERHORN);

		tool.inspectHere();

		expect(tool.contextMenu.snapshot()).toBeUndefined();
		expect(tool.inspection.snapshot()).toEqual({ phase: 'selected', place: MATTERHORN });
		expect(scene.groundMarks.at(-1)).toEqual(MATTERHORN);
	});

	it.each([
		['another mountain', 'matterhorn'],
		['the atlas or the map', undefined]
	])('ends, clearing its mark and lookup, on a change to %s', (_name, subject) => {
		const { source, tool, scene } = setup();
		tool.start();
		scene.ground!.pick(EIGER);
		rightClick(scene, EIGER);

		tool.setSubject(subject);

		expect(tool.inspection.snapshot()).toEqual({ phase: 'inactive' });
		expect(tool.contextMenu.snapshot()).toBeUndefined();
		expect(scene.groundMarks.at(-1)).toBeUndefined();
		expect(scene.pickingStates.at(-1)).toBe(false);
		expect(source.lookups[0]!.signal.aborted).toBe(true);
	});

	it('is not offered without a subject', () => {
		const { tool, scene } = setup();
		tool.setSubject(undefined);

		tool.start();
		rightClick(scene, EIGER);

		expect(tool.inspection.snapshot()).toEqual({ phase: 'inactive' });
		expect(tool.contextMenu.snapshot()).toBeUndefined();
	});

	it('keeps the place while the subject stays the same', () => {
		const { tool, scene } = setup();
		tool.start();
		scene.ground!.pick(EIGER);

		tool.setSubject('eiger');

		expect(tool.inspection.snapshot()).toEqual({ phase: 'selected', place: EIGER });
	});

	it('lets go of the globe on release, and starts the next one empty', () => {
		const { tool, scene, release } = setup();
		tool.start();
		scene.ground!.pick(EIGER);

		release();
		release();

		expect(scene.ground).toBeUndefined();
		expect(scene.groundMarks.at(-1)).toBeUndefined();
		expect(tool.inspection.snapshot()).toEqual({ phase: 'inactive' });

		const next = new FakeGlobeScene();
		tool.attach(next);
		expect(next.groundMarks).toEqual([undefined]);
		expect(next.pickingStates).toEqual([false]);
	});
});

describe('SceneSession and the ground tool', () => {
	it('attaches the tool to its scene and lets go before destroying it', async () => {
		const factory = new FakeSceneFactory();
		const tool = new GroundInspection(new InspectionElevation(new FakeSource()));
		tool.setSubject('eiger');
		const session = new SceneSession({
			ionToken: 'ion-token',
			createScene: factory.createScene,
			store: new SceneStore(),
			ground: tool
		});
		const scene = factory.resolve(0);
		await flush();
		expect(scene.ground).toBeDefined();
		tool.start();
		scene.ground!.pick(EIGER);

		session.stop();

		expect(scene.ground).toBeUndefined();
		expect(scene.groundMarks.at(-1)).toBeUndefined();
		expect(tool.inspection.snapshot()).toEqual({ phase: 'inactive' });
		expect(scene.destroyed).toBe(true);
	});
});
