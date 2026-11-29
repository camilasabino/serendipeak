import dynamic from 'next/dynamic';
import { TopoChunkLoadError } from './TopoBoundary';
import styles from './TopoMap.module.css';
import { TOPO_LOADING_MESSAGE } from './topoCopy';

interface LoadingProps {
	error?: Error | null;
	retry?: () => void;
}

// Hands a failed chunk to the map's boundary; otherwise the loader would stay up forever.
function TopoMapLoading({ error, retry }: LoadingProps) {
	if (error) {
		throw new TopoChunkLoadError(error, retry);
	}

	return (
		<div className={styles.map}>
			<div role="status" className={styles.loading}>
				<p>{TOPO_LOADING_MESSAGE}</p>
			</div>
		</div>
	);
}

/** The map renderer is fetched the first time the reader asks for the map, never with the page. */
export const LazyTopoMap = dynamic(() => import('./maplibre/MapLibreTopoMap'), {
	ssr: false,
	loading: TopoMapLoading
});
