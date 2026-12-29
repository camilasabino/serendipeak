import { useState } from 'react';
import { drawingsOf } from '../relief/reliefs';
import styles from './StageLoader.module.css';
import { useStageMountain } from './StageMountainContext';
import { usePresence } from './usePresence';

export type StageView = 'terrain' | 'topo';

/** The planet's drawing that is not this view's. */
const OTHER_PLANET = { terrain: 'sheet', topo: 'globe' } as const;

interface StageLoaderProps {
	loading: boolean;
	/** What the stage is preparing: always announced, and written where nothing moves to say it. */
	label: string;
	/** What is on its way, whatever was there before: the drawing is always the destination's. */
	view: StageView;
	/** Writes the label for everyone, where it says more than that something is loading. */
	captioned?: boolean;
}

/**
 * The one cover over a stage that has nothing coherent to show yet: the place engraved, and a bar at
 * its foot. The place is the presented mountain or, on the atlas and for a mountain nobody has drawn,
 * the planet, set where the globe or the map itself will be. A stage has a single one for both of its
 * views, so a wait that passes from one to the other goes on in place.
 *
 * The drawing is whole from the first frame, however short the wait, and is inked from its middle
 * outwards while it lasts. The view then shows through as the cover fades.
 */
export function StageLoader({ loading, label, view, captioned = false }: StageLoaderProps) {
	const slug = useStageMountain()?.slug;
	const presence = usePresence(loading);
	const [cover, setCover] = useState({ loading, view, arriving: false });

	// It comes in over a view the reader is leaving, which stands still beneath it. Where the same view
	// moves to another place it is there at once: that place is not to be seen half drawn.
	if (cover.loading !== loading || cover.view !== view) {
		const arriving = loading && !cover.loading ? cover.view !== view : cover.arriving;
		setCover({ loading, view, arriving });
	}

	return (
		// Outlives the loader: a live region inserted already filled is not reliably read.
		<div role="status">
			{presence !== 'gone' && (
				<div
					className={styles.loader}
					data-stage-loader={presence === 'shown' ? '' : undefined}
					data-arriving={cover.arriving ? '' : undefined}
					data-leaving={presence === 'leaving' ? '' : undefined}
					data-view={view}
					// A page reloaded on the map says so before React does; see RELOADED_VIEW_SCRIPT.
					suppressHydrationWarning
				>
					{/* Both views' drawings, since only the page's script knows which one a reload opens.
					    The stylesheet shows the view's own, and what it leaves out is never fetched. */}
					{drawingsOf(slug).map(({ subject, hachures, contours }) => (
						<div key={hachures} className={styles.drawing} data-subject={subject}>
							{/* eslint-disable-next-line @next/next/no-img-element -- static artwork, already sized and encoded */}
							<img
								className={styles.hachures}
								src={hachures}
								loading={subject === OTHER_PLANET[view] ? 'lazy' : undefined}
								fetchPriority="high"
								alt=""
							/>
							{contours && (
								// eslint-disable-next-line @next/next/no-img-element -- static artwork, already sized and encoded
								<img
									className={styles.contours}
									src={contours}
									loading={view === 'terrain' ? 'lazy' : undefined}
									fetchPriority="high"
									alt=""
								/>
							)}
						</div>
					))}
					<div className={styles.foot}>
						<p className={styles.label} data-captioned={captioned ? '' : undefined}>
							{label}
						</p>
						<span className={styles.bar} aria-hidden="true" />
					</div>
				</div>
			)}
		</div>
	);
}
