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
}

/** Stands in for the map; the way back to the 3D stage is always offered beside Try again. */
export function TopoFailure({ onRetry, onExit }: TopoFailureProps) {
	return (
		<div role="alert" className={`${noticeStyles.notice} ${styles.failure}`}>
			<p>{TOPO_FAILURE_MESSAGE}</p>
			<p className={noticeStyles.hint}>{TOPO_FAILURE_HINT}</p>
			<div className={styles.actions}>
				{onRetry && (
					<button type="button" className={noticeStyles.retry} onClick={onRetry}>
						{TOPO_RETRY_LABEL}
					</button>
				)}
				<button type="button" className={`${noticeStyles.retry} ${styles.exit}`} onClick={onExit}>
					{TOPO_EXIT_LABEL}
				</button>
			</div>
		</div>
	);
}
