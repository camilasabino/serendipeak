import type { Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl';
import type { Coordinates } from '../../api/contract';
import { contains } from '../../nearby/screenBoxes';
import type { ScreenBox } from '../../stage/globe/atlasMarkers';
import styles from './MapPicker.module.css';

/**
 * Where the map hears the reader choose a place, for whichever tool is taking one. It reports
 * every deliberate choice and knows nothing of the tools: the session decides who receives it, so
 * a second listener on the map can never answer the same click.
 *
 * A pick is a click the map reports on its own canvas: the browser sends none after a drag, a pinch
 * or a scroll of the page, MapLibre drops the ones a mouse drag ends, and a click on a marker or a
 * popup inside the map has another target. A click that lands where the provider's credit, the scale
 * or the summit's marker is drawn is not a place either, though those let it through to the map.
 * The second click of a double click is the map's zoom. Off, every gesture is the map's own.
 */
export class MapPicker {
	private enabled = false;
	private disposed = false;

	constructor(
		private readonly map: MapLibreMap,
		private readonly onPick: (place: Coordinates) => void,
		/** What is drawn over the map where a click is not meant for the ground, in map pixels. */
		private readonly reserved: () => readonly ScreenBox[]
	) {
		map.on('click', this.onClick);
		map.getCanvas().addEventListener('keydown', this.onKeyDown);
	}

	setEnabled(enabled: boolean): void {
		if (this.disposed) {
			return;
		}
		this.enabled = enabled;
		// The crosshair stands where the map would grab. Dragging still shows the grab it always
		// did, so the cursor never says the gesture is anything else.
		this.map.getCanvasContainer().classList.toggle(styles.picking!, enabled);
	}

	dispose(): void {
		if (this.disposed) {
			return;
		}
		this.disposed = true;
		this.enabled = false;
		this.map.off('click', this.onClick);
		this.map.getCanvas().removeEventListener('keydown', this.onKeyDown);
	}

	// Arrow properties: attached and detached as the same listener.
	private readonly onClick = (event: MapMouseEvent): void => {
		const { originalEvent, lngLat, point } = event;
		if (
			!this.enabled ||
			originalEvent.target !== this.map.getCanvas() ||
			originalEvent.detail > 1 ||
			this.reserved().some((box) => contains(box, point))
		) {
			return;
		}
		this.onPick({ latitude: lngLat.lat, longitude: lngLat.lng });
	};

	// The keyboard's way to a place: the map keeps its arrow keys for moving, and Enter takes the
	// middle of what it shows.
	private readonly onKeyDown = (event: KeyboardEvent): void => {
		if (
			!this.enabled ||
			event.key !== 'Enter' ||
			event.repeat ||
			event.altKey ||
			event.ctrlKey ||
			event.metaKey ||
			event.shiftKey
		) {
			return;
		}
		event.preventDefault();
		const { lat, lng } = this.map.getCenter();
		this.onPick({ latitude: lat, longitude: lng });
	};
}
