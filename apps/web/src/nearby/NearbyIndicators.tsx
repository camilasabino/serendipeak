import Link from 'next/link';
import { useLayoutEffect, useRef } from 'react';
import { mountainHref } from '../explore/navigate';
import { formatElevation } from '../formatElevation';
import { useCopy } from '../i18n/catalog';
import { useLocale } from '../i18n/LocaleContext';
import type { ScreenBox } from '../stage/globe/atlasMarkers';
import { rootFontPixels } from '../stage/globe/marker';
import type { SightedSummit } from '../stage/globe/summitSighting';
import { useUnitSystem } from '../units/UnitPreferenceContext';
import type { NearbyMountain } from './findNearbyMountains';
import { IndicatorLayout, type IndicatorSurface } from './IndicatorLayout';
import { OPEN_PANELS, boxWithin, headerBox, isPanelChange, stageCover } from '../stage/stageBoxes';
import { viewMotion } from '../stage/ViewMotion';
import { NEARBY_COPY } from './nearbyCopy';
import styles from './NearbyIndicators.module.css';
import type { SightingFeed } from './SightingFeed';

/** Stage elements a mark must keep clear of carry this attribute. */
const OBSTACLE_SELECTOR = `[data-stage-obstacle], ${OPEN_PANELS}`;
/** The part of the stage no sheet covers: the controls move with it, keeping their own size. */
const CLEAR_AREA = '[data-stage-clear]';
const TITLE = '[data-stage-title]';
const TITLE_AWAY = `${TITLE}[data-away]`;

// The whole stage, which also holds controls laid over the scene, such as the mode switch, and is
// also what fills the screen in fullscreen.
function obstacleScope(layer: HTMLElement): ParentNode {
	return layer.closest('[data-stage]') ?? layer.parentElement ?? layer;
}

interface NearbyIndicatorsProps {
	mountains: readonly NearbyMountain[];
	sightings: SightingFeed;
	/** Boxes the stage's own renderer keeps covered, relative to the stage, read at each layout; keep it stable. */
	reserved?: () => readonly ScreenBox[];
}

/** The summits the stage follows for these mountains, in the same order. */
export function sightedSummitsOf(mountains: readonly NearbyMountain[]): SightedSummit[] {
	return mountains.map(({ slug, coordinates, elevationMeters }) => ({
		slug,
		latitude: coordinates.latitude,
		longitude: coordinates.longitude,
		elevationMeters
	}));
}

/**
 * Laid over the stage: one link for each nearby mountain, in one of three forms. While its summit
 * is in view and can be seen, a small disc stands exactly on it with its name beside it. While the
 * summit lies beyond the view, a chip sits at the edge it lies past, with an arrow turned toward it.
 * While it is in the frame but beyond the horizon or behind terrain, a chip in the summit label's style stands
 * over the column of its bearing, its arrow pointing on into the scene.
 * There is only ever one link per mountain, so a summit changing form changes its one link without
 * a second appearing or the first going away, and keyboard focus stays on it.
 *
 * React renders the links; where they stand and which show is written straight to them from each
 * sighting, so a moving camera re-renders nothing. The layer lets every pointer through except on
 * the marks, so the globe stays draggable. It is a labelled group only while it holds a mark.
 */
export function NearbyIndicators({ mountains, sightings, reserved }: NearbyIndicatorsProps) {
	const system = useUnitSystem();
	const locale = useLocale();
	const { onStageLabel } = useCopy(NEARBY_COPY);
	const layerRef = useRef<HTMLDivElement>(null);
	const labelRef = useRef(onStageLabel);
	const slugs = mountains.map((mountain) => mountain.slug).join('\n');

	// The layout names the group as marks come and go; a change of language renames it where it
	// stands, without laying the marks out again.
	useLayoutEffect(() => {
		labelRef.current = onStageLabel;
		const layer = layerRef.current;
		if (layer?.hasAttribute('aria-label')) {
			layer.setAttribute('aria-label', onStageLabel);
		}
	}, [onStageLabel]);

	// A layout effect, so a list that changed never paints with the previous list's places.
	useLayoutEffect(() => {
		const layer = layerRef.current;
		if (!layer) {
			return;
		}

		const surface = domSurface(layer, () => labelRef.current, reserved);
		const layout = new IndicatorLayout(slugs.split('\n'), surface);
		const unsubscribe = sightings.subscribe((reading) => layout.update(reading));
		// Labels change size with the unit, the fonts and the reader's text size.
		const observer = new ResizeObserver(() => layout.relayout());
		for (const part of surface.parts) {
			observer.observe(part);
		}
		// A mark held in place by keyboard focus moves on once focus leaves it.
		const onFocusOut = () => layout.relayout();
		layer.addEventListener('focusout', onFocusOut);
		const stopWatching = watchObstacles(layer, () => layout.relayout());

		return () => {
			stopWatching();
			layer.removeEventListener('focusout', onFocusOut);
			observer.disconnect();
			unsubscribe();
			layout.release();
		};
	}, [slugs, sightings, reserved]);

	if (mountains.length === 0) {
		return null;
	}

	return (
		<div ref={layerRef} className={styles.layer}>
			{mountains.map((mountain) => {
				const elevation = formatElevation(mountain.elevationMeters, system, locale);

				return (
					<Link
						key={mountain.slug}
						href={mountainHref(mountain.slug)}
						prefetch={false}
						className={styles.mark}
						aria-label={`${mountain.name}, ${elevation}`}
						data-nearby-slug={mountain.slug}
					>
						<span className={styles.chip} data-part="chip">
							<svg className={styles.arrow} viewBox="0 0 16 16" aria-hidden="true" data-arrow="">
								<path d="M2.5 8h10M9 4.5 12.5 8 9 11.5" />
							</svg>
							<span className={styles.text}>
								<span className={styles.name}>{mountain.name}</span>
								<span className={styles.elevation}>{elevation}</span>
							</span>
						</span>
						<span className={styles.summit}>
							<span className={styles.disc} data-part="disc" />
							<span className={styles.label} data-part="label">
								<span className={styles.name}>{mountain.name}</span>
								<span className={styles.elevation}>{elevation}</span>
							</span>
						</span>
					</Link>
				);
			})}
		</div>
	);
}

/**
 * With reduced motion the camera arrives in one step, and its only reading may come before the
 * controls are on the page or have all their buttons, so the marks are laid out again as obstacles
 * come, go or change size, and as the sheet opens or closes, which moves them.
 */
function watchObstacles(layer: HTMLElement, onChange: () => void): () => void {
	const scope = obstacleScope(layer);
	const sizes = new ResizeObserver(onChange);
	const watched = new Set<Element>();
	const sync = () => {
		const now = new Set(scope.querySelectorAll(`${OBSTACLE_SELECTOR}, ${CLEAR_AREA}`));
		for (const gone of [...watched].filter((element) => !now.has(element))) {
			sizes.unobserve(gone);
			watched.delete(gone);
			onChange();
		}
		// A size is reported once as soon as it is watched, which lays the marks out for a new control.
		for (const element of now) {
			if (!watched.has(element)) {
				watched.add(element);
				sizes.observe(element);
			}
		}
	};
	// A panel that opens or closes in place keeps its size, and so does the title that steps aside.
	const changesInPlace = ({ type, target }: MutationRecord) =>
		type === 'attributes' &&
		target instanceof Element &&
		(isPanelChange(target) || target.matches(TITLE));
	const arrivals = new MutationObserver((changes) => {
		sync();
		if (changes.some(changesInPlace)) {
			onChange();
		}
	});
	arrivals.observe(scope, {
		childList: true,
		subtree: true,
		attributes: true,
		attributeFilter: ['class', 'hidden', 'data-away']
	});
	sync();

	return () => {
		arrivals.disconnect();
		sizes.disconnect();
	};
}

interface Parts {
	mark: HTMLElement;
	chip: HTMLElement;
	label: HTMLElement;
}

function domSurface(
	layer: HTMLElement,
	label: () => string,
	reserved: (() => readonly ScreenBox[]) | undefined
): IndicatorSurface & { parts: HTMLElement[] } {
	const marks = new Map<string, Parts>();
	const parts: HTMLElement[] = [];
	for (const mark of layer.querySelectorAll<HTMLElement>('[data-nearby-slug]')) {
		const part = (name: string) => mark.querySelector<HTMLElement>(`[data-part="${name}"]`)!;
		const found = { mark, chip: part('chip'), label: part('label') };
		marks.set(mark.dataset.nearbySlug!, found);
		parts.push(found.chip, found.label);
	}
	const sizeOf = (element: HTMLElement) => ({
		width: element.offsetWidth,
		height: element.offsetHeight
	});

	return {
		parts,
		sizes(slug) {
			const found = marks.get(slug);
			if (!found) {
				return undefined;
			}
			const chip = sizeOf(found.chip);
			const label = sizeOf(found.label);

			return chip.width > 0 && chip.height > 0 && label.width > 0 && label.height > 0
				? { chip, label }
				: undefined;
		},
		obstacles() {
			const origin = layer.getBoundingClientRect();
			const boxes: ScreenBox[] = [...(reserved?.() ?? [])];
			const header = headerBox(layer);
			if (header) {
				boxes.push(header);
			}
			for (const element of obstacleScope(layer).querySelectorAll(OBSTACLE_SELECTOR)) {
				if (element.matches(TITLE_AWAY)) {
					continue;
				}
				// The other view's controls stay laid out beneath this one, hidden by visibility.
				if (element.checkVisibility?.({ visibilityProperty: true }) === false) {
					continue;
				}
				const rect = element.getBoundingClientRect();
				if (rect.width > 0 && rect.height > 0) {
					boxes.push(boxWithin(origin, rect));
				}
			}
			return boxes;
		},
		titleRoom() {
			if (viewMotion.titleHome) {
				return [viewMotion.titleHome];
			}
			const title = obstacleScope(layer).querySelector(TITLE_AWAY);

			return title ? [boxWithin(layer.getBoundingClientRect(), title.getBoundingClientRect())] : [];
		},
		rootFontPixels,
		coverRight: () => stageCover(layer),
		focused() {
			const active = layer.ownerDocument.activeElement;

			return active instanceof HTMLElement && layer.contains(active)
				? active.dataset.nearbySlug
				: undefined;
		},
		show(slug, position) {
			const found = marks.get(slug);
			if (!found) {
				return;
			}
			const { mark } = found;
			delete mark.dataset.hidden;
			const arrow = found.chip.querySelector<SVGElement>('[data-arrow]');
			if (position.mode === 'edge') {
				mark.style.transform = `translate(${position.left}px, ${position.top}px)`;
				mark.dataset.mode = 'edge';
				mark.dataset.edge = position.edge;
				if (arrow) {
					arrow.style.transform = `rotate(${position.angleDegrees.toFixed(1)}deg)`;
				}
				return;
			}
			if (position.mode === 'bearing') {
				mark.style.transform = `translate(${position.left}px, ${position.top}px)`;
				mark.dataset.mode = 'bearing';
				delete mark.dataset.edge;
				if (arrow) {
					// Straight up the stage: on along the bearing, beyond what can be seen.
					arrow.style.transform = 'rotate(-90deg)';
				}
				return;
			}

			mark.style.transform = `translate(${position.x}px, ${position.y}px)`;
			const { label } = position;
			found.label.style.transform = label ? `translate(${label.dx}px, ${label.dy}px)` : '';
			mark.dataset.mode = 'summit';
			mark.dataset.label = label ? 'shown' : 'none';
			delete mark.dataset.edge;
		},
		hide(slug, reason) {
			const found = marks.get(slug);
			if (found) {
				delete found.mark.dataset.mode;
				delete found.mark.dataset.edge;
				if (reason) {
					found.mark.dataset.hidden = reason;
				} else {
					delete found.mark.dataset.hidden;
				}
			}
		},
		shownCount(count) {
			// An empty group would be announced as a landmark with nothing in it.
			if (count > 0) {
				layer.setAttribute('role', 'group');
				layer.setAttribute('aria-label', label());
			} else {
				layer.removeAttribute('role');
				layer.removeAttribute('aria-label');
			}
		}
	};
}
