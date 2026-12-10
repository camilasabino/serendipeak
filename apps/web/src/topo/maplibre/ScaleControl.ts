import {
	ScaleControl as MapLibreScaleControl,
	type IControl,
	type Map as MapLibreMap
} from 'maplibre-gl';
import type { Locale } from '../../i18n/locales';
import { TOPO_COPY } from '../topoCopy';
import { scaleUnitFor, wordScaleFigure, type ScaleUnit } from '../topoScale';
import type { UnitSystem } from '../../units/unitSystem';
import styles from './ScaleControl.module.css';

/**
 * MapLibre's own scale, which measures the ground under the middle of the map and rounds it to a
 * round distance, dressed as the 3D stage's bar. Changing units, language or the longest bar
 * redraws it at once, without a camera move.
 */
export class ScaleControl implements IControl {
	private readonly scale: MapLibreScaleControl;
	private unit: ScaleUnit;
	private map: MapLibreMap | undefined;
	private container: HTMLElement | undefined;

	constructor(
		system: UnitSystem,
		private locale: Locale,
		maxWidthPx: number
	) {
		this.unit = scaleUnitFor(system);
		this.scale = new MapLibreScaleControl({ maxWidth: maxWidthPx, unit: this.unit });
	}

	getDefaultPosition(): 'bottom-left' {
		return 'bottom-left';
	}

	onAdd(map: MapLibreMap): HTMLElement {
		const container = this.scale.onAdd(map);
		container.classList.add(styles.scale!);
		// The reading is plain text: the group names what the text measures.
		container.setAttribute('role', 'group');
		this.map = map;
		this.container = container;
		// Added after MapLibre's own listeners, on the same events, so it words the figure one of
		// those has just written: the first one arrives with the style's projection, not with a move.
		map.on('move', this.word);
		map.on('projectiontransition', this.word);
		this.name();
		this.word();

		return container;
	}

	onRemove(): void {
		this.map?.off('move', this.word);
		this.map?.off('projectiontransition', this.word);
		this.map = undefined;
		this.container = undefined;
		this.scale.onRemove();
	}

	setUnitSystem(system: UnitSystem): void {
		this.unit = scaleUnitFor(system);
		this.redraw();
	}

	setLocale(locale: Locale): void {
		this.locale = locale;
		this.name();
		this.redraw();
	}

	setMaxWidth(maxWidthPx: number): void {
		if (this.scale.options.maxWidth === maxWidthPx) {
			return;
		}
		this.scale.options.maxWidth = maxWidthPx;
		this.redraw();
	}

	// setUnit is the library's only way to redraw on demand.
	private redraw(): void {
		this.scale.setUnit(this.unit);
		this.word();
	}

	private name(): void {
		this.container?.setAttribute('aria-label', TOPO_COPY[this.locale].scaleLabel);
	}

	// Arrow property: added and removed as a detached listener.
	private readonly word = (): void => {
		const written = this.container?.textContent;
		if (!this.container || !written) {
			return;
		}
		const worded = wordScaleFigure(written, this.locale);
		if (worded !== written) {
			this.container.textContent = worded;
		}
	};
}
