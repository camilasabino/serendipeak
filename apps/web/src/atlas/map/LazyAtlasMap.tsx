import dynamic from 'next/dynamic';
import { TopoMapLoading } from '../../topo/TopoMapLoading';

/** The map renderer is fetched the first time the reader asks for the map, never with the page. */
export const LazyAtlasMap = dynamic(() => import('../../topo/maplibre/MapLibreAtlasMap'), {
	ssr: false,
	loading: TopoMapLoading
});
