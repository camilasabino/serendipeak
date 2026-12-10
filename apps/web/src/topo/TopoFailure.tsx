import { useCopy } from '../i18n/catalog';
import noticeStyles from '../stage/SceneStatus.module.css';
import styles from './TopoMap.module.css';
import { TOPO_COPY } from './topoCopy';

interface TopoFailureProps {
	onRetry?: () => void;
	onExit: () => void;
	/** What the reader still has, and the way back to it; a mountain's 3D stage unless said. */
	hint?: string;
	exitLabel?: string;
}

/** Stands in for the map; the way back to the 3D stage is always offered beside Try again. */
export function TopoFailure({ onRetry, onExit, hint, exitLabel }: TopoFailureProps) {
	const copy = useCopy(TOPO_COPY);

	return (
		<div role="alert" className={`${noticeStyles.notice} ${styles.failure}`}>
			<p>{copy.failure}</p>
			<p className={noticeStyles.hint}>{hint ?? copy.failureHint}</p>
			<div className={styles.actions}>
				{onRetry && (
					<button type="button" className={noticeStyles.retry} onClick={onRetry}>
						{copy.retry}
					</button>
				)}
				<button type="button" className={`${noticeStyles.retry} ${styles.exit}`} onClick={onExit}>
					{exitLabel ?? copy.exit}
				</button>
			</div>
		</div>
	);
}
