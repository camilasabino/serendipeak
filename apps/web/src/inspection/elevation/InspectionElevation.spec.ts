import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Coordinates } from '../../api/contract';
import { InspectionElevation } from './InspectionElevation';
import type { TerrainElevationSource } from './TerrainElevationSource';
import { elevationOf, type TerrainElevationState } from './terrainElevation';

const ACONCAGUA = { latitude: -32.65321, longitude: -70.01112 };
const FUJI = { latitude: 35.36056, longitude: 138.7275 };

/** Answers each lookup when the test says so; a lookup abandoned rejects with the signal's reason. */
class FakeSource implements TerrainElevationSource {
	readonly lookups: {
		place: Coordinates;
		signal: AbortSignal;
		resolve: (meters: number | undefined) => void;
		reject: (error: unknown) => void;
	}[] = [];

	elevationAt(place: Coordinates, signal: AbortSignal): Promise<number | undefined> {
		return new Promise((resolve, reject) => {
			this.lookups.push({ place, signal, resolve, reject });
			signal.addEventListener('abort', () => reject(signal.reason), { once: true });
		});
	}
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function track(follower: InspectionElevation): TerrainElevationState[] {
	const seen: TerrainElevationState[] = [];
	follower.subscribe(() => seen.push(follower.snapshot()));

	return seen;
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe('InspectionElevation', () => {
	it('is idle until it is given a place', () => {
		expect(new InspectionElevation(new FakeSource()).snapshot()).toEqual({ phase: 'idle' });
	});

	it('loads at once for a place, then holds its height in meters', async () => {
		const source = new FakeSource();
		const follower = new InspectionElevation(source);
		const seen = track(follower);

		follower.follow(ACONCAGUA);
		expect(follower.snapshot()).toEqual({ phase: 'loading', place: ACONCAGUA });
		source.lookups[0]!.resolve(6894);
		await flush();

		expect(seen).toEqual([
			{ phase: 'loading', place: ACONCAGUA },
			{ phase: 'available', place: ACONCAGUA, meters: 6894 }
		]);
	});

	it('keeps a negative height and a height of zero, which are heights', async () => {
		const source = new FakeSource();
		const follower = new InspectionElevation(source);

		follower.follow(ACONCAGUA);
		source.lookups[0]!.resolve(-85.5);
		await flush();
		expect(follower.snapshot()).toMatchObject({ phase: 'available', meters: -85.5 });

		follower.follow(FUJI);
		source.lookups[1]!.resolve(0);
		await flush();
		expect(follower.snapshot()).toMatchObject({ phase: 'available', meters: 0 });
	});

	it('is unavailable where the source has no ground', async () => {
		const source = new FakeSource();
		const follower = new InspectionElevation(source);

		follower.follow(ACONCAGUA);
		source.lookups[0]!.resolve(undefined);
		await flush();

		expect(follower.snapshot()).toEqual({ phase: 'unavailable', place: ACONCAGUA });
	});

	it.each([Number.NaN, Number.POSITIVE_INFINITY])(
		'is unavailable for an answer that is not a height, such as %s',
		async (answer) => {
			const source = new FakeSource();
			const follower = new InspectionElevation(source);

			follower.follow(ACONCAGUA);
			source.lookups[0]!.resolve(answer);
			await flush();

			expect(follower.snapshot()).toEqual({ phase: 'unavailable', place: ACONCAGUA });
		}
	);

	it('is unavailable after a failed lookup, and says so on the console without throwing', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		const source = new FakeSource();
		const follower = new InspectionElevation(source);

		follower.follow(ACONCAGUA);
		source.lookups[0]!.reject(new Error('offline'));
		await flush();

		expect(follower.snapshot()).toEqual({ phase: 'unavailable', place: ACONCAGUA });
		expect(warn).toHaveBeenCalledTimes(1);
	});

	it('is unavailable when the source throws instead of returning a promise', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		const follower = new InspectionElevation({
			elevationAt: () => {
				throw new Error('broken');
			}
		});

		follower.follow(ACONCAGUA);
		await flush();

		expect(follower.snapshot()).toEqual({ phase: 'unavailable', place: ACONCAGUA });
	});

	it('shows the height of the latest place when an earlier answer arrives after it', async () => {
		const source = new FakeSource();
		const follower = new InspectionElevation(source);
		const seen = track(follower);

		follower.follow(ACONCAGUA);
		follower.follow(FUJI);
		const [a, b] = source.lookups;
		b!.resolve(3766);
		await flush();
		a!.resolve(6894);
		await flush();

		expect(follower.snapshot()).toEqual({ phase: 'available', place: FUJI, meters: 3766 });
		expect(seen.filter((state) => state.phase === 'available')).toEqual([
			{ phase: 'available', place: FUJI, meters: 3766 }
		]);
	});

	it('ignores an earlier answer even from a source that does not honour the abort', async () => {
		const answers: ((meters: number) => void)[] = [];
		const follower = new InspectionElevation({
			elevationAt: () => new Promise((resolve) => answers.push(resolve))
		});

		follower.follow(ACONCAGUA);
		follower.follow(FUJI);
		answers[1]!(3766);
		await flush();
		answers[0]!(6894);
		await flush();

		expect(follower.snapshot()).toMatchObject({ phase: 'available', place: FUJI, meters: 3766 });
	});

	it('abandons the earlier lookup when another place is given', () => {
		const source = new FakeSource();
		const follower = new InspectionElevation(source);

		follower.follow(ACONCAGUA);
		follower.follow(FUJI);

		expect(source.lookups[0]!.signal.aborted).toBe(true);
		expect(source.lookups[1]!.signal.aborted).toBe(false);
	});

	it('does not show an abandoned lookup as a failure', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		const source = new FakeSource();
		const follower = new InspectionElevation(source);

		follower.follow(ACONCAGUA);
		follower.follow(undefined);
		await flush();

		expect(follower.snapshot()).toEqual({ phase: 'idle' });
		expect(warn).not.toHaveBeenCalled();
	});

	it('goes idle and abandons the lookup when given no place', async () => {
		const source = new FakeSource();
		const follower = new InspectionElevation(source);
		const seen = track(follower);
		follower.follow(ACONCAGUA);

		follower.follow(undefined);
		source.lookups[0]!.resolve(6894);
		await flush();

		expect(source.lookups[0]!.signal.aborted).toBe(true);
		expect(seen.at(-1)).toEqual({ phase: 'idle' });
		expect(follower.snapshot()).toEqual({ phase: 'idle' });
	});

	it('says nothing, and looks nothing up, when nothing changes', () => {
		const source = new FakeSource();
		const follower = new InspectionElevation(source);
		const seen = track(follower);

		follower.follow(undefined);
		follower.follow(ACONCAGUA);
		follower.follow({ ...ACONCAGUA });

		expect(seen).toHaveLength(1);
		expect(source.lookups).toHaveLength(1);
	});

	it('does not look a place up again once it has answered', async () => {
		const source = new FakeSource();
		const follower = new InspectionElevation(source);
		follower.follow(ACONCAGUA);
		source.lookups[0]!.resolve(6894);
		await flush();

		follower.follow(ACONCAGUA);

		expect(source.lookups).toHaveLength(1);
		expect(follower.snapshot()).toMatchObject({ phase: 'available', meters: 6894 });
	});

	it('looks a place up again when it is picked after the lookup came back unavailable', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		const source = new FakeSource();
		const follower = new InspectionElevation(source);
		follower.follow(ACONCAGUA);
		source.lookups[0]!.reject(new Error('offline'));
		await flush();

		follower.follow(ACONCAGUA);
		source.lookups[1]!.resolve(6894);
		await flush();

		expect(source.lookups).toHaveLength(2);
		expect(follower.snapshot()).toMatchObject({ phase: 'available', meters: 6894 });
	});

	it('stops waiting for a lookup that takes too long, and is unavailable', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		const source = new FakeSource();
		const follower = new InspectionElevation(source, 5);

		follower.follow(ACONCAGUA);
		await vi.waitFor(() => expect(follower.snapshot().phase).toBe('unavailable'));

		expect(source.lookups[0]!.signal.aborted).toBe(true);
	});

	it('abandons the lookup and tells nobody when it is disposed', async () => {
		const source = new FakeSource();
		const follower = new InspectionElevation(source);
		const seen = track(follower);
		follower.follow(ACONCAGUA);
		seen.length = 0;

		follower.dispose();
		source.lookups[0]!.resolve(6894);
		await flush();

		expect(source.lookups[0]!.signal.aborted).toBe(true);
		expect(seen).toEqual([]);
	});

	it('stops telling a listener that unsubscribed', () => {
		const follower = new InspectionElevation(new FakeSource());
		const listener = vi.fn();
		const unsubscribe = follower.subscribe(listener);
		unsubscribe();

		follower.follow(ACONCAGUA);

		expect(listener).not.toHaveBeenCalled();
	});
});

describe('elevationOf', () => {
	it('is the place’s own outcome', () => {
		const state: TerrainElevationState = { phase: 'available', place: FUJI, meters: 3766 };

		expect(elevationOf(state, { ...FUJI })).toBe(state);
	});

	it('is loading while the state is another place’s or has not begun', () => {
		const state: TerrainElevationState = { phase: 'available', place: FUJI, meters: 3766 };

		expect(elevationOf(state, ACONCAGUA)).toEqual({ phase: 'loading', place: ACONCAGUA });
		expect(elevationOf({ phase: 'idle' }, ACONCAGUA)).toEqual({
			phase: 'loading',
			place: ACONCAGUA
		});
	});
});
