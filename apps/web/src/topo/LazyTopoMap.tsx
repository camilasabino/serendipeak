import dynamic from 'next/dynamic';
import { TopoMapLoading } from './TopoMapLoading';

/** The map renderer is fetched the first time the reader asks for the map, never with the page. */
export const LazyTopoMap = dynamic(() => import('./maplibre/MapLibreTopoMap'), {
	ssr: false,
	loading: TopoMapLoading
});
