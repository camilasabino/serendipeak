import { useState, type ReactNode } from 'react';
import { usePresence } from '../shell/usePresence';
import { TopoBoundary } from './TopoBoundary';
import styles from './TopoLayer.module.css';
import type { MapLoading } from './useMapLoading';

interface TopoLayerProps {
	open: boolean;
	/** Whether the map has a view to show, which the stage's own loader waits for. */
	loading: MapLoading;
	onExit: () => void;
	hint?: string;
	exitLabel?: string;
	children: ReactNode;
}

/**
 * A topographic map laid over the 3D stage while it is chosen, under its own failure. The two maps
 * are never seen through one another: leaving, the map first goes from its ground, marks and
 * controls and all, and only then does the ground clear over the 3D view.
 */
export function TopoLayer({ open, loading, onExit, hint, exitLabel, children }: TopoLayerProps) {
	const presence = usePresence(open);
	const leaving = presence === 'leaving';
	// Each opening builds its own map, so one that failed is tried again even while it is still fading.
	const [visit, setVisit] = useState({ open, count: 0 });
	if (visit.open !== open) {
		setVisit({ open, count: open ? visit.count + 1 : visit.count });
	}

	// A map left before it had anything to show has nothing to fade.
	if (presence === 'gone' || (leaving && loading.pending)) {
		return null;
	}

	return (
		<div className={styles.layer} inert={leaving} data-topo-layer={leaving ? 'leaving' : 'open'}>
			<TopoBoundary
				key={visit.count}
				onExit={onExit}
				onLoadingChange={loading.report}
				hint={hint}
				exitLabel={exitLabel}
			>
				{children}
			</TopoBoundary>
		</div>
	);
}
