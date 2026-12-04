import { useState, type ReactNode } from 'react';
import { StageLoader } from '../shell/StageLoader';
import { TOPO_LOADING_MESSAGE } from './topoCopy';
import styles from './TopoStage.module.css';

interface TopoMapCoverProps {
	/** The map, told how to say whether it has a view to show. */
	children: (onLoadingChange: (loading: boolean) => void) => ReactNode;
}

/**
 * The stage loader over a topographic map, from before its code arrives until its view is drawn.
 * Held outside the lazily loaded map, so one loader covers both waits and its animation never
 * starts over between them.
 */
export function TopoMapCover({ children }: TopoMapCoverProps) {
	const [loading, setLoading] = useState(true);

	return (
		<>
			{children(setLoading)}
			{/* Outlives the loader: a live region inserted already filled is not reliably read. */}
			<div role="status">
				{loading && <StageLoader label={TOPO_LOADING_MESSAGE} className={styles.cover} />}
			</div>
		</>
	);
}
