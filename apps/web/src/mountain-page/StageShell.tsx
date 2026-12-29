import { useSyncExternalStore, type ReactNode, type Ref } from 'react';
import { BrandSymbol, BrandWordmark } from '../shell/BrandLogo';
import { StageLoader, type StageView } from '../shell/StageLoader';
import { sceneBlocksExperience } from '../stage/experience';
import type { SceneStore } from '../stage/SceneStore';
import styles from './StageShell.module.css';

interface StageShellProps {
	store: SceneStore;
	/** What the loader says the stage is preparing. */
	label: string;
	/** Writes that over the loader's drawing, where it is part of the page's story. */
	captioned?: boolean;
	className?: string;
	/** Laid over the 3D stage, independent of its loading or failure: the map and the view switch. */
	overlay?: ReactNode;
	/**
	 * The view the reader is on. Away from the terrain the 3D stage stays mounted and sized, so its
	 * Viewer and camera survive, but is neither seen nor reached.
	 */
	view?: StageView;
	/** Whether the overlay's map is still due, while it is the view. */
	mapPending?: boolean;
	/** The day's mountain signed over the stage's lower left, above either view and never in the way. */
	title?: ReactNode;
	/** Held against the stage's right edge, above both views and apart from their controls. */
	edge?: ReactNode;
	/** The stage's root, which is also what fills the screen in fullscreen: the 3D stage and its overlay. */
	ref?: Ref<HTMLDivElement>;
	children?: ReactNode;
}

export function StageShell({
	store,
	label,
	captioned,
	className,
	overlay,
	view = 'terrain',
	mapPending = false,
	title,
	edge,
	ref,
	children
}: StageShellProps) {
	const { state } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
	const terrainHidden = view === 'topo';

	return (
		<div
			ref={ref}
			className={className ? `${styles.stage} ${className}` : styles.stage}
			tabIndex={-1}
			data-stage=""
		>
			<div className={styles.overlay}>
				{overlay}
				<StageLoader
					loading={terrainHidden ? mapPending : sceneBlocksExperience(state)}
					label={label}
					view={view}
					captioned={captioned}
				/>
			</div>
			<div
				className={styles.terrain}
				inert={terrainHidden}
				// Some marks over the globe set their own visibility; this keeps them from assistive
				// technology too, whatever their styles say.
				aria-hidden={terrainHidden || undefined}
				data-hidden={terrainHidden ? '' : undefined}
			>
				{children}
			</div>
			{title}
			<div className={styles.brand} aria-hidden="true" data-stage-brand="">
				<BrandSymbol className={styles.brandSymbol} />
				<BrandWordmark className={styles.brandWordmark} />
			</div>
			{edge && <div className={styles.edge}>{edge}</div>}
		</div>
	);
}
