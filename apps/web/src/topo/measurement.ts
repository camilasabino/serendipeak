import type { Coordinates } from '../api/contract';
import { EARTH_RADIUS_KM, greatCircleDistanceKm } from '../nearby/greatCircle';

/**
 * Where a two-point measurement stands. A place is stored as a geographic position, never as a
 * pixel, so it stays where the reader put it through every pan, zoom and resize.
 */
export type MeasurementState =
	| { phase: 'inactive' }
	| { phase: 'first' }
	| { phase: 'second'; first: Coordinates }
	| { phase: 'complete'; first: Coordinates; second: Coordinates; distanceKm: number };

export const INACTIVE: MeasurementState = { phase: 'inactive' };

/** Longitude, latitude: the order GeoJSON and the map take. */
export type LngLat = readonly [longitude: number, latitude: number];

/** What the map draws for a measurement: the places chosen, and the line between them if any. */
export interface MeasurementDrawing {
	endpoints: readonly LngLat[];
	/**
	 * The route of the distance the figure states, in parts: an arc that leaves the latitudes the map
	 * can show is cut there rather than clamped to the map's edge. Longitudes run on from one point to
	 * the next, so an arc across the antimeridian is one line, not one that spans the world.
	 */
	line: readonly (readonly LngLat[])[];
}

/** Web Mercator ends here; the map has no place beyond it. */
const MERCATOR_MAX_LATITUDE = 85.0511;

/** An arc is sampled at this angle, so the line follows the sphere where the map's projection bends it. */
const ARC_STEP_RADIANS = (0.5 * Math.PI) / 180;
const ARC_MAX_SEGMENTS = 360;

/** Closer than this to the antipode the great circle between two places is not unique. */
const MIN_SIN_ANGLE = 1e-9;

export function isPicking(state: MeasurementState): boolean {
	return state.phase === 'first' || state.phase === 'second';
}

/**
 * A place the map can report, with its longitude as the equivalent within [-180, 180). Undefined
 * for a position that is not finite or lies beyond the poles.
 */
export function normalizeCoordinates({
	latitude,
	longitude
}: Coordinates): Coordinates | undefined {
	if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90) {
		return undefined;
	}

	// A longitude already in range is kept to the digit: wrapping would nudge it by rounding.
	return {
		latitude,
		longitude: longitude >= -180 && longitude < 180 ? longitude : wrapLongitude(longitude)
	};
}

function wrapLongitude(longitude: number): number {
	return ((((longitude + 180) % 360) + 360) % 360) - 180;
}

/** Enters the mode, waiting for the first place. Already measuring, nothing changes. */
export function startMeasurement(state: MeasurementState): MeasurementState {
	return state.phase === 'inactive' ? { phase: 'first' } : state;
}

/**
 * Takes the next place. Once both are chosen a place never overwrites the result: only clearing
 * does. A position that cannot be measured is ignored, so the state never holds one.
 */
export function placePoint(state: MeasurementState, place: Coordinates): MeasurementState {
	const point = normalizeCoordinates(place);
	if (point === undefined) {
		return state;
	}
	if (state.phase === 'first') {
		return { phase: 'second', first: point };
	}
	if (state.phase !== 'second') {
		return state;
	}
	const distanceKm = greatCircleDistanceKm(state.first, point);

	return Number.isFinite(distanceKm)
		? { phase: 'complete', first: state.first, second: point, distanceKm }
		: state;
}

/** Forgets the places and keeps measuring. Not measuring, nothing changes. */
export function clearMeasurement(state: MeasurementState): MeasurementState {
	return state.phase === 'inactive' || state.phase === 'first' ? state : { phase: 'first' };
}

export function drawingOf(state: MeasurementState): MeasurementDrawing | undefined {
	if (state.phase === 'second') {
		return { endpoints: [lngLatOf(state.first)], line: [] };
	}
	if (state.phase !== 'complete') {
		return undefined;
	}

	return {
		endpoints: [lngLatOf(state.first), lngLatOf(state.second)],
		line: geodesicLine(state.first, state.second, state.distanceKm)
	};
}

/** The provisional line from the first place to wherever the reader is about to choose the second. */
export interface MeasurementPreview {
	/** Drawn by the same geodesic as the finished line, so the two agree for the same places. */
	line: readonly (readonly LngLat[])[];
	/** Where the line ends, with its longitude wrapped as a chosen place's is. */
	end: LngLat;
}

/**
 * The preview for what the map is drawing now, or undefined when there is none: only while the
 * second place is awaited (`drawing` holds the first place alone) and picking is on, and only for an
 * end that can be measured. The end is a geographic position, so the preview stays right as the
 * camera moves.
 */
export function previewOf(
	drawing: MeasurementDrawing | undefined,
	picking: boolean,
	to: Coordinates | undefined
): MeasurementPreview | undefined {
	const first = drawing?.endpoints.length === 1 ? drawing.endpoints[0] : undefined;
	const end = to && normalizeCoordinates(to);
	if (!picking || !first || !end) {
		return undefined;
	}
	const origin = { latitude: first[1], longitude: first[0] };

	return {
		line: geodesicLine(origin, end, greatCircleDistanceKm(origin, end)),
		end: lngLatOf(end)
	};
}

function lngLatOf({ latitude, longitude }: Coordinates): LngLat {
	return [longitude, latitude];
}

/**
 * The shortest path between two places on the sphere, which is the one the haversine distance
 * measures, as points a fraction of a degree apart. Empty for the same place, which has no line to
 * draw. Between nearly antipodal places the shortest path is not unique, so the line is straight.
 */
export function geodesicLine(
	from: Coordinates,
	to: Coordinates,
	distanceKm: number
): readonly (readonly LngLat[])[] {
	const angle = distanceKm / EARTH_RADIUS_KM;
	if (!(angle > 0)) {
		return [];
	}
	const start = unitVector(from);
	const end = unitVector(to);
	const sinAngle = Math.sin(angle);
	const segments =
		sinAngle < MIN_SIN_ANGLE
			? 1
			: Math.min(ARC_MAX_SEGMENTS, Math.max(1, Math.ceil(angle / ARC_STEP_RADIANS)));
	const path: LngLat[] = [lngLatOf(from)];

	for (let index = 1; index < segments; index += 1) {
		const fraction = index / segments;
		const weightStart = Math.sin((1 - fraction) * angle) / sinAngle;
		const weightEnd = Math.sin(fraction * angle) / sinAngle;
		path.push(
			continuing(
				path[path.length - 1]!,
				lngLatFromVector([
					weightStart * start[0] + weightEnd * end[0],
					weightStart * start[1] + weightEnd * end[1],
					weightStart * start[2] + weightEnd * end[2]
				])
			)
		);
	}
	path.push(continuing(path[path.length - 1]!, lngLatOf(to)));

	return withinMap(path);
}

type Vector = readonly [number, number, number];

function unitVector({ latitude, longitude }: Coordinates): Vector {
	const phi = (latitude * Math.PI) / 180;
	const lambda = (longitude * Math.PI) / 180;

	return [Math.cos(phi) * Math.cos(lambda), Math.cos(phi) * Math.sin(lambda), Math.sin(phi)];
}

function lngLatFromVector([x, y, z]: Vector): LngLat {
	return [(Math.atan2(y, x) * 180) / Math.PI, (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI];
}

// The longitude that sits within half a turn of the point before, so the line crosses the
// antimeridian as a run of longitudes past 180 instead of leaping a whole turn back.
function continuing([previous]: LngLat, [longitude, latitude]: LngLat): LngLat {
	// Whole turns only, so a longitude that is already near keeps its digits.
	return [longitude + 360 * Math.round((previous - longitude) / 360), latitude];
}

function withinMap(path: readonly LngLat[]): readonly (readonly LngLat[])[] {
	const parts: LngLat[][] = [];
	let current: LngLat[] = [];

	for (const point of path) {
		if (Math.abs(point[1]) <= MERCATOR_MAX_LATITUDE) {
			current.push(point);
			continue;
		}
		parts.push(current);
		current = [];
	}
	parts.push(current);

	return parts.filter((part) => part.length >= 2);
}
