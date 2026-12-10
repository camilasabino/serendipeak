import { Marker, type Map as MapLibreMap } from 'maplibre-gl';
import { clusteringZoom, clusterMarkers, type AtlasCluster } from '../../atlas/map/atlasClusters';
import { formatElevation } from '../../formatElevation';
import type { Locale } from '../../i18n/locales';
import { clamp, contains, overlaps } from '../../nearby/screenBoxes';
import {
	ATLAS_MARKER_STYLE,
	atlasDotLayers,
	placePreview,
	type AtlasMarker,
	type ScreenBox,
	type ScreenPoint
} from '../../stage/globe/atlasMarkers';
import { declutterLabels, LABEL_DECLUTTER } from '../../stage/globe/labelDeclutter';
import {
	MARKER_HIT,
	markersInReach,
	resolveMarkerHit,
	type HitTarget,
	type PointerPrecision
} from '../../stage/globe/markerHits';
import type { MarkerActivation } from '../../stage/globe/markerActivation';
import type { UnitSystem } from '../../units/unitSystem';
import { unwrapLongitude } from '../surroundings';
import styles from './AtlasMarker.module.css';

/** Names stay off the map until it shows a region rather than a continent. */
export const ATLAS_LABEL_MIN_ZOOM = 6;

const DOT_RADIUS_PX = 6;
const CLUSTER_RADIUS_PX = 17;
// From a mark's centre to the bottom of the pill above it.
const LABEL_RISE_PX = 10;
// The least a name keeps from the stage's sides.
const LABEL_EDGE_PX = 4;
// The control columns at the stage's sides, which the preview pill keeps out of.
const CONTROL_COLUMN_PX = 60;

export type AtlasPress =
	| { kind: 'none' }
	| { kind: 'activate'; activation: MarkerActivation }
	| { kind: 'expand'; members: readonly AtlasMarker[] };

interface Mark {
	cluster: AtlasCluster;
	marker: Marker;
	root: HTMLElement;
	label: HTMLElement | undefined;
}

function element(className: string, text?: string): HTMLElement {
	const created = document.createElement('span');
	created.className = className;
	if (text !== undefined) {
		created.textContent = text;
	}

	return created;
}

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

// Vector discs keep the fractional widths that CSS borders would round to whole device pixels.
function drawDot(): SVGSVGElement {
	const states = ['rest', 'emphasized'] as const;
	const extent = Math.max(...states.flatMap(atlasDotLayers).map(({ radius }) => radius));
	const dot = document.createElementNS(SVG_NAMESPACE, 'svg');
	dot.setAttribute('class', styles.dot!);
	dot.setAttribute('width', String(extent * 2));
	dot.setAttribute('height', String(extent * 2));
	dot.setAttribute('viewBox', `${-extent} ${-extent} ${extent * 2} ${extent * 2}`);
	for (const state of states) {
		const group = document.createElementNS(SVG_NAMESPACE, 'g');
		group.setAttribute('data-dot-state', state);
		for (const { radius, color, alpha } of atlasDotLayers(state)) {
			const disc = document.createElementNS(SVG_NAMESPACE, 'circle');
			disc.setAttribute('r', String(radius));
			disc.setAttribute('fill', color);
			disc.setAttribute('fill-opacity', String(alpha));
			group.append(disc);
		}
		dot.append(group);
	}

	return dot;
}

// Built with textContent only: a mountain's name never reaches the DOM as markup.
function fillPill(
	pill: HTMLElement,
	mountain: AtlasMarker,
	system: UnitSystem,
	locale: Locale
): void {
	pill.replaceChildren(
		element(styles.name!, mountain.name),
		element(styles.elevation!, formatElevation(mountain.elevationMeters, system, locale))
	);
}

/**
 * The atlas's mountains on the map: a dot each, or one counted mark where they stand too close at
 * the zoom to tell apart. Names appear from a regional zoom, as many as fit without overlapping,
 * and one preview names whatever the pointer or the list points at. Marks are decoration for the
 * eye and take no pointer: the map hears every press and asks here what it meant.
 */
export class AtlasMarkerLayer {
	private readonly marks = new Map<string, Mark>();
	private readonly preview: HTMLElement;
	private markers: readonly AtlasMarker[] = [];
	private zoom: number | undefined;
	private highlighted: string | undefined;
	private hovered: string | undefined;
	private labelled = new Set<string>();

	constructor(
		private readonly map: MapLibreMap,
		private unitSystem: UnitSystem,
		private locale: Locale,
		/** What is drawn over the map where a mark's name must not go, in map pixels. */
		private readonly reserved: () => readonly ScreenBox[]
	) {
		const container = map.getContainer();
		this.preview = element(styles.preview!);
		this.preview.setAttribute('aria-hidden', 'true');
		this.preview.setAttribute('data-atlas-preview', '');
		this.preview.hidden = true;
		container.append(this.preview);
	}

	setMarkers(markers: readonly AtlasMarker[]): void {
		this.markers = markers;
		this.zoom = undefined;
		this.update();
	}

	setUnitSystem(system: UnitSystem): void {
		this.unitSystem = system;
		this.relabel();
	}

	setLocale(locale: Locale): void {
		this.locale = locale;
		this.relabel();
	}

	private relabel(): void {
		for (const { cluster, label } of this.marks.values()) {
			if (label) fillPill(label, cluster.members[0]!, this.unitSystem, this.locale);
		}
		this.arrange();
	}

	highlight(slug: string | undefined): void {
		this.highlighted = slug;
		this.arrange();
	}

	/** Follows the camera: clusters again past a zoom step, and lays the names out where they are. */
	update(): void {
		const zoom = clusteringZoom(this.map.getZoom());
		if (zoom !== this.zoom) {
			this.zoom = zoom;
			this.reconcile(clusterMarkers(this.markers, zoom));
		}
		this.arrange();
	}

	/** Emphasizes what a pointer at `point` would press, and says whether that is anything. */
	hover(point: ScreenPoint | undefined): boolean {
		const key = point && this.pressed(point, 'fine')?.cluster.key;
		if (key !== this.hovered) {
			this.hovered = key;
			this.arrange();
		}

		return key !== undefined;
	}

	/** What a press at `point` means: a mountain, several to choose from, or a cluster to open. */
	press(point: ScreenPoint, precision: PointerPrecision): AtlasPress {
		const found = this.pressed(point, precision);
		if (!found) {
			return { kind: 'none' };
		}
		if (found.cluster.members.length > 1) {
			return { kind: 'expand', members: found.cluster.members };
		}
		const hit = resolveMarkerHit(this.targets(), point, precision);
		if (hit.kind === 'none') {
			return { kind: 'none' };
		}

		return {
			kind: 'activate',
			activation:
				hit.kind === 'mountain'
					? hit
					: { ...hit, at: { x: Math.round(point.x), y: Math.round(point.y) } }
		};
	}

	dispose(): void {
		for (const { marker } of this.marks.values()) {
			marker.remove();
		}
		this.marks.clear();
		this.preview.remove();
	}

	// The nearest mark in reach: a single mountain by its dot or shown name, a cluster by its disc.
	private pressed(point: ScreenPoint, precision: PointerPrecision): Mark | undefined {
		const { radiusPixels } = MARKER_HIT[precision];
		const [single] = markersInReach(this.targets(), point, radiusPixels);
		let found = single && this.marks.get(single.target.slug);
		let nearest = single?.distance ?? Number.POSITIVE_INFINITY;
		const reach = Math.max(radiusPixels, CLUSTER_RADIUS_PX);
		for (const mark of this.marks.values()) {
			if (mark.cluster.members.length === 1) {
				continue;
			}
			const { x, y } = this.project(mark.cluster);
			const distance = Math.hypot(x - point.x, y - point.y);
			if (distance <= reach && distance < nearest) {
				found = mark;
				nearest = distance;
			}
		}

		return found;
	}

	private targets(): HitTarget[] {
		const targets: HitTarget[] = [];
		for (const mark of this.marks.values()) {
			const [mountain, other] = mark.cluster.members;
			if (!mountain || other) {
				continue;
			}
			const { x, y } = this.project(mark.cluster);
			const { slug, name, elevationMeters } = mountain;
			targets.push({
				slug,
				name,
				elevationMeters,
				x,
				y,
				label: this.labelled.has(slug) ? this.labelBox(mark, { x, y }) : undefined
			});
		}

		return targets;
	}

	private reconcile(clusters: readonly AtlasCluster[]): void {
		const next = new Set(clusters.map(({ key }) => key));
		for (const [key, mark] of this.marks) {
			if (!next.has(key)) {
				mark.marker.remove();
				this.marks.delete(key);
			}
		}
		for (const cluster of clusters) {
			const existing = this.marks.get(cluster.key);
			if (existing) {
				existing.cluster = cluster;
				existing.marker.setLngLat([cluster.longitude, cluster.latitude]);
				if (existing.label) {
					fillPill(existing.label, cluster.members[0]!, this.unitSystem, this.locale);
				}
			} else {
				this.marks.set(cluster.key, this.draw(cluster));
			}
		}
	}

	private draw(cluster: AtlasCluster): Mark {
		const root = document.createElement('div');
		root.className = styles.mark!;
		root.setAttribute('aria-hidden', 'true');
		root.setAttribute('data-atlas-mark', cluster.members.map(({ slug }) => slug).join(' '));
		let label: HTMLElement | undefined;
		if (cluster.members.length === 1) {
			label = element(styles.label!);
			label.setAttribute('data-atlas-label', '');
			fillPill(label, cluster.members[0]!, this.unitSystem, this.locale);
			root.append(drawDot(), label);
		} else {
			const count = element(styles.cluster!, String(cluster.members.length));
			count.setAttribute('data-atlas-cluster', '');
			count.style.borderColor = ATLAS_MARKER_STYLE.dot.fill;
			root.append(count);
		}
		const marker = new Marker({ element: root, anchor: 'center' })
			.setLngLat([cluster.longitude, cluster.latitude])
			.addTo(this.map);

		return { cluster, marker, root, label };
	}

	// A place across the antimeridian is projected at the copy of the world the map shows.
	private project({ latitude, longitude }: AtlasCluster): ScreenPoint {
		const { x, y } = this.map.project([
			unwrapLongitude(longitude, this.map.getCenter().lng),
			latitude
		]);

		return { x, y };
	}

	// Centred over its mark, slid inwards where a mark near a side would have its name cut off.
	private labelBox({ label }: Mark, { x, y }: ScreenPoint): ScreenBox {
		const width = label?.offsetWidth ?? 0;
		const height = label?.offsetHeight ?? 0;
		const bottom = y - LABEL_RISE_PX;
		const stage = this.map.getContainer().clientWidth;
		const onStage = x >= 0 && x <= stage;
		const centred = x - width / 2;
		const left = onStage ? clamp(centred, LABEL_EDGE_PX, stage - width - LABEL_EDGE_PX) : centred;

		return { left, right: left + width, top: bottom - height, bottom };
	}

	// The preview first, since it outranks every name; then the names that clear it and each other.
	private arrange(): void {
		const preview = this.arrangePreview();
		this.arrangeLabels(preview);
	}

	private arrangePreview(): { box: ScreenBox; key: string } | undefined {
		const emphasized = this.emphasized();
		for (const mark of this.marks.values()) {
			mark.root.toggleAttribute('data-emphasized', mark === emphasized?.mark);
		}
		const mountain = emphasized?.mountain;
		const container = this.map.getContainer();
		const bounds = { width: container.clientWidth, height: container.clientHeight };
		const anchor = emphasized && this.project(emphasized.mark.cluster);
		const inView =
			anchor && contains({ left: 0, top: 0, right: bounds.width, bottom: bounds.height }, anchor);
		if (!mountain || !anchor || !inView) {
			this.preview.hidden = true;
			return undefined;
		}

		const wording = `${mountain.slug} ${this.unitSystem} ${this.locale}`;
		if (this.preview.dataset.atlasPreview !== wording) {
			this.preview.dataset.atlasPreview = wording;
			fillPill(this.preview, mountain, this.unitSystem, this.locale);
		}
		this.preview.hidden = false;
		const { box } = placePreview(
			anchor,
			{ width: this.preview.offsetWidth, height: this.preview.offsetHeight },
			emphasized.mark.cluster.members.length === 1 ? DOT_RADIUS_PX : CLUSTER_RADIUS_PX,
			{ bounds, sideInsetPixels: CONTROL_COLUMN_PX }
		);
		this.preview.style.transform = `translate(${box.left}px, ${box.top}px)`;

		return { box, key: emphasized.mark.cluster.key };
	}

	// The pointer's mark wins over the list's. A cluster under the pointer is emphasized without a
	// name; one that holds the mountain the list points at is named for that mountain.
	private emphasized(): { mark: Mark; mountain: AtlasMarker | undefined } | undefined {
		if (this.hovered !== undefined) {
			const mark = this.marks.get(this.hovered);
			if (mark) {
				const [mountain, other] = mark.cluster.members;
				return { mark, mountain: other ? undefined : mountain };
			}
		}
		if (this.highlighted === undefined) {
			return undefined;
		}
		for (const mark of this.marks.values()) {
			const mountain = mark.cluster.members.find(({ slug }) => slug === this.highlighted);
			if (mountain) {
				return { mark, mountain };
			}
		}

		return undefined;
	}

	private arrangeLabels(preview: { box: ScreenBox; key: string } | undefined): void {
		const container = this.map.getContainer();
		const stage = {
			left: 0,
			top: 0,
			right: container.clientWidth,
			bottom: container.clientHeight
		};
		const candidates = [];
		if (this.map.getZoom() >= ATLAS_LABEL_MIN_ZOOM) {
			for (const mark of this.marks.values()) {
				const [mountain, other] = mark.cluster.members;
				// The previewed mountain already has its name on screen.
				if (!mountain || other || mark.cluster.key === preview?.key) {
					continue;
				}
				const anchor = this.project(mark.cluster);
				const box = this.labelBox(mark, anchor);
				if (mark.label) {
					mark.label.style.left = `${(box.left + box.right) / 2 - anchor.x}px`;
				}
				if (overlaps(box, stage)) {
					candidates.push({
						slug: mountain.slug,
						elevationMeters: mountain.elevationMeters,
						box,
						fading: false,
						shown: this.labelled.has(mountain.slug)
					});
				}
			}
		}
		const reserved = candidates.length > 0 ? [...this.reserved()] : [];
		if (preview) reserved.push(preview.box);
		this.labelled = declutterLabels(candidates, LABEL_DECLUTTER, reserved);
		for (const mark of this.marks.values()) {
			mark.root.toggleAttribute('data-labelled', this.labelled.has(mark.cluster.key));
		}
	}
}
