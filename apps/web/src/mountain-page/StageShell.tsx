import { useSyncExternalStore, type ReactNode, type Ref } from 'react';
import { BrandSymbol, BrandWordmark } from '../shell/BrandLogo';
import { ContourMotif } from '../shell/ContourMotif';
import { LOADING_CONTOURS } from '../shell/contourPatterns';
import { sceneBlocksExperience } from '../stage/experience';
import type { SceneStore } from '../stage/SceneStore';
import styles from './StageShell.module.css';

interface StageShellProps {
	store: SceneStore;
	/** What the loader says the stage is preparing. */
	label: string;
	className?: string;
	/** Laid over the 3D stage, independent of its loading or failure: the mountain's map and its switch. */
	overlay?: ReactNode;
	/** Held against the stage's right edge, above both views and apart from their controls. */
	edge?: ReactNode;
	/** The 3D stage stays mounted and sized, so its Viewer and camera survive, but is neither seen nor reached. */
	terrainHidden?: boolean;
	/** The stage's root, which is also what fills the screen in fullscreen: the 3D stage and its overlay. */
	ref?: Ref<HTMLDivElement>;
	children?: ReactNode;
}

export function StageShell({
	store,
	label,
	className,
	overlay,
	edge,
	terrainHidden = false,
	ref,
	children
}: StageShellProps) {
	const { state } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

	return (
		<div
			ref={ref}
			className={className ? `${styles.stage} ${className}` : styles.stage}
			tabIndex={-1}
			data-stage=""
		>
			{overlay && <div className={styles.overlay}>{overlay}</div>}
			<div
				className={styles.terrain}
				inert={terrainHidden}
				// Some marks over the globe set their own visibility; this keeps them from assistive
				// technology too, whatever their styles say.
				aria-hidden={terrainHidden || undefined}
				data-hidden={terrainHidden ? '' : undefined}
			>
				{children}
				{sceneBlocksExperience(state) && (
					<div className={styles.loader} role="status">
						<ContourMotif
							pattern={LOADING_CONTOURS}
							level="index"
							align="center"
							reveal
							className={styles.motif}
						/>
						<div className={styles.lockup}>
							<BrandSymbol className={styles.symbol} />
							<p className={styles.name}>SerendiPeak</p>
							<p className={styles.label}>{label}</p>
						</div>
					</div>
				)}
			</div>
			<div className={styles.brand} aria-hidden="true" data-stage-brand="">
				<BrandSymbol className={styles.brandSymbol} />
				<BrandWordmark className={styles.brandWordmark} />
			</div>
			{edge && <div className={styles.edge}>{edge}</div>}
		</div>
	);
}
