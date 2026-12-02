import noticeStyles from '../stage/SceneStatus.module.css';
import styles from './TopoMap.module.css';
import {
	TOPO_EXIT_LABEL,
	TOPO_FAILURE_HINT,
	TOPO_FAILURE_MESSAGE,
	TOPO_RETRY_LABEL
} from './topoCopy';

interface TopoFailureProps {
	onRetry?: () => void;
	onExit: () => void;
	/** What the reader still has, and the way back to it; a mountain's 3D stage unless said. */
	hint?: string;
	exitLabel?: string;
}

/** Stands in for the map; the way back to the 3D stage is always offered beside Try again. */
export function TopoFailure({
	onRetry,
	onExit,
	hint = TOPO_FAILURE_HINT,
	exitLabel = TOPO_EXIT_LABEL
}: TopoFailureProps) {
	return (
		<div role="alert" className={`${noticeStyles.notice} ${styles.failure}`}>
			<p>{TOPO_FAILURE_MESSAGE}</p>
			<p className={noticeStyles.hint}>{hint}</p>
			<div className={styles.actions}>
				{onRetry && (
					<button type="button" className={noticeStyles.retry} onClick={onRetry}>
						{TOPO_RETRY_LABEL}
					</button>
				)}
				<button type="button" className={`${noticeStyles.retry} ${styles.exit}`} onClick={onExit}>
					{exitLabel}
				</button>
			</div>
		</div>
	);
}
