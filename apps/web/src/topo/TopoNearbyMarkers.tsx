import { useCallback, useLayoutEffect, useState } from 'react';
import type { NearbyMountain } from '../nearby/findNearbyMountains';
import { NearbyIndicators } from '../nearby/NearbyIndicators';
import { SightingFeed } from '../nearby/SightingFeed';
import type { ScreenBox } from '../stage/globe/atlasMarkers';
import type { MapPoint } from './TopoMapScene';
import { topoSightings } from './topoSightings';

/** The map as marks laid over it see it: where places fall, and when that changes. */
export interface TopoMapView {
	project(latitude: number, longitude: number): MapPoint | undefined;
	/** The map's size in CSS pixels; undefined while there is no map. */
	size(): { width: number; height: number } | undefined;
	occupied(): readonly ScreenBox[];
	subscribeView(listener: () => void): () => void;
}

interface TopoNearbyMarkersProps {
	mountains: readonly NearbyMountain[];
	view: TopoMapView;
}

/**
 * The presented mountain's neighbours over the map, drawn as on the 3D stage: a disc and name on
 * the summit while it lies on the map, a chip with an arrow at the edge it lies past while it does
 * not. The map is read again on every view change and the indicators place themselves from that.
 */
export function TopoNearbyMarkers({ mountains, view }: TopoNearbyMarkersProps) {
	const [sightings] = useState(() => new SightingFeed());
	const reserved = useCallback(() => view.occupied(), [view]);

	// A layout effect, so marks never paint before they are placed.
	useLayoutEffect(() => {
		const publish = () => {
			const size = view.size();
			sightings.publish(
				size && size.width > 0 && size.height > 0
					? topoSightings(mountains, view.project, size)
					: undefined
			);
		};
		const unsubscribe = view.subscribeView(publish);
		publish();

		return () => {
			unsubscribe();
			sightings.publish(undefined);
		};
	}, [mountains, view, sightings]);

	return <NearbyIndicators mountains={mountains} sightings={sightings} reserved={reserved} />;
}
