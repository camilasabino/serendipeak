import { AtlasTopoMap, type AtlasTopoMapProps } from '../../atlas/map/AtlasTopoMap';
import { createMapLibreAtlasScene } from './MapLibreAtlasScene';

export default function MapLibreAtlasMap(props: AtlasTopoMapProps) {
	return <AtlasTopoMap {...props} createScene={createMapLibreAtlasScene} />;
}
