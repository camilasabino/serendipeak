import Link from 'next/link';
import { useLayoutEffect, useRef } from 'react';
import { mountainHref } from '../explore/navigate';
import { formatElevation } from '../formatElevation';
import type { NearbyMountain } from '../nearby/findNearbyMountains';
import type { ScreenBox } from '../stage/globe/atlasMarkers';
import { useUnitSystem } from '../units/UnitPreferenceContext';
import { placeNearbyMarks } from './nearbyMarks';
import type { MapPoint } from './TopoMapScene';
import styles from './TopoNearbyMarkers.module.css';

/** The map as marks laid over it see it: where places fall, and when that changes. */
export interface TopoMapView {
	project(latitude: number, longitude: number): MapPoint | undefined;
	occupied(): readonly ScreenBox[];
	subscribeView(listener: () => void): () => void;
}

/** The stage's controls carry this attribute; the map's own marks come from the view. */
const OBSTACLE_SELECTOR = '[data-stage-obstacle]';

interface TopoNearbyMarkersProps {
	mountains: readonly NearbyMountain[];
	view: TopoMapView;
}

/**
 * The presented mountain's neighbours on the map, each a link to its page. Rendered once and placed
 * from script on every view change, so following the map costs no React render.
 */
export function TopoNearbyMarkers({ mountains, view }: TopoNearbyMarkersProps) {
	const system = useUnitSystem();
	const layerRef = useRef<HTMLDivElement>(null);

	// A layout effect, so marks never paint before they are placed.
	useLayoutEffect(() => {
		const layer = layerRef.current;
		if (!layer) {
			return;
		}

		const relayout = () => placeMarks(layer, mountains, view);
		const unsubscribe = view.subscribeView(relayout);
		// Labels change size with the unit, the fonts and the reader's text size.
		const observer = new ResizeObserver(relayout);
		for (const label of layer.querySelectorAll('[data-part="label"]')) {
			observer.observe(label);
		}
		relayout();

		return () => {
			observer.disconnect();
			unsubscribe();
		};
	}, [mountains, view]);

	return (
		<div ref={layerRef} className={styles.layer}>
			{mountains.map((mountain) => {
				const elevation = formatElevation(mountain.elevationMeters, system);

				return (
					<Link
						key={mountain.slug}
						href={mountainHref(mountain.slug)}
						prefetch={false}
						draggable={false}
						className={styles.mark}
						aria-label={`${mountain.name}, ${elevation}`}
						data-nearby-slug={mountain.slug}
					>
						<span className={styles.disc} />
						<span className={styles.label} data-part="label">
							<span className={styles.name}>{mountain.name}</span>
							<span className={styles.elevation}>{elevation}</span>
						</span>
					</Link>
				);
			})}
		</div>
	);
}

function placeMarks(layer: HTMLElement, mountains: readonly NearbyMountain[], view: TopoMapView) {
	const origin = layer.getBoundingClientRect();
	const marks = new Map<string, { mark: HTMLElement; label: HTMLElement }>();
	for (const mark of layer.querySelectorAll<HTMLElement>('[data-nearby-slug]')) {
		const label = mark.querySelector<HTMLElement>('[data-part="label"]');
		if (label) {
			marks.set(mark.dataset.nearbySlug!, { mark, label });
		}
	}

	const requests = [];
	for (const { slug, coordinates } of mountains) {
		const parts = marks.get(slug);
		const point = view.project(coordinates.latitude, coordinates.longitude);
		if (parts && point) {
			requests.push({
				slug,
				x: point.x,
				y: point.y,
				width: parts.label.offsetWidth,
				height: parts.label.offsetHeight
			});
		}
	}
	const placed = placeNearbyMarks(requests, {
		width: origin.width,
		height: origin.height,
		obstacles: [...view.occupied(), ...controlBoxes(layer, origin)]
	});
	const placedBySlug = new Map(placed.map((box) => [box.slug, box]));

	for (const [slug, { mark, label }] of marks) {
		const box = placedBySlug.get(slug);
		if (!box) {
			delete mark.dataset.shown;
			continue;
		}
		mark.dataset.shown = '';
		mark.style.transform = `translate(${box.x}px, ${box.y}px)`;
		if (box.label) {
			delete mark.dataset.unlabelled;
			label.style.transform = `translate(${box.label.dx}px, ${box.label.dy}px)`;
		} else {
			mark.dataset.unlabelled = '';
		}
	}
}

// Every control laid over the map, the mode switch included, whether or not the page is in fullscreen:
// the stage is what fills the screen then. The 3D stage's controls stay laid out beneath the map,
// hidden by visibility, so they are skipped.
function controlBoxes(layer: HTMLElement, origin: DOMRect): ScreenBox[] {
	const scope = layer.closest('[data-stage]') ?? layer.parentElement ?? layer;
	const boxes: ScreenBox[] = [];
	for (const element of scope.querySelectorAll(OBSTACLE_SELECTOR)) {
		if (!element.checkVisibility({ visibilityProperty: true })) {
			continue;
		}
		const rect = element.getBoundingClientRect();
		if (rect.width > 0 && rect.height > 0) {
			boxes.push({
				left: rect.left - origin.left,
				top: rect.top - origin.top,
				right: rect.right - origin.left,
				bottom: rect.bottom - origin.top
			});
		}
	}

	return boxes;
}
