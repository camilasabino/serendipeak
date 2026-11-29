import { TopoMap, type TopoMapProps } from '../TopoMap';
import { createMapLibreTopoScene } from './MapLibreTopoScene';

export default function MapLibreTopoMap(props: TopoMapProps) {
	return <TopoMap {...props} createScene={createMapLibreTopoScene} />;
}
