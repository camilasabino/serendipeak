import { MapterhornElevationSource } from '../elevation/MapterhornElevationSource';
import { TopoMap, type TopoMapProps } from '../TopoMap';
import { createMapLibreTopoScene } from './MapLibreTopoScene';

// One for the page, so the tiles it has read outlive a map that is closed and opened again.
const elevationSource = new MapterhornElevationSource();

export default function MapLibreTopoMap(props: TopoMapProps) {
	return (
		<TopoMap {...props} createScene={createMapLibreTopoScene} elevationSource={elevationSource} />
	);
}
