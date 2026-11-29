import {
	ScaleControl as MapLibreScaleControl,
	type IControl,
	type Map as MapLibreMap
} from 'maplibre-gl';
import { TOPO_SCALE_LABEL } from '../topoCopy';
import { scaleUnitFor, type ScaleUnit } from '../topoScale';
import type { UnitSystem } from '../../units/unitSystem';
import styles from './ScaleControl.module.css';

/**
 * MapLibre's own scale, which measures the ground under the middle of the map and rounds it to a
 * round distance, dressed as the 3D stage's bar. Changing units or the longest bar redraws it
 * at once, without a camera move.
 */
export class ScaleControl implements IControl {
	private readonly scale: MapLibreScaleControl;
	private unit: ScaleUnit;

	constructor(system: UnitSystem, maxWidthPx: number) {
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
		container.setAttribute('aria-label', TOPO_SCALE_LABEL);

		return container;
	}

	onRemove(): void {
		this.scale.onRemove();
	}

	setUnitSystem(system: UnitSystem): void {
		this.unit = scaleUnitFor(system);
		this.scale.setUnit(this.unit);
	}

	setMaxWidth(maxWidthPx: number): void {
		if (this.scale.options.maxWidth === maxWidthPx) {
			return;
		}
		this.scale.options.maxWidth = maxWidthPx;
		// setUnit is the library's only way to redraw on demand.
		this.scale.setUnit(this.unit);
	}
}
