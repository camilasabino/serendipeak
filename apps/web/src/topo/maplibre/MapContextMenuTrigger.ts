import type { Map as MapLibreMap } from 'maplibre-gl';
import type { Coordinates } from '../../api/contract';
import { contains } from '../../nearby/screenBoxes';
import type { ScreenBox } from '../../stage/globe/atlasMarkers';
import type { MapPoint } from '../TopoMapScene';

// Further than a click wanders: a right-button press that moved this far was a drag, not a request.
const DRAG_TOLERANCE_PX = 5;

/**
 * Where the map hears a deliberate right-click on its bare canvas, and the place beneath it. It
 * listens on the canvas itself rather than through MapLibre's `contextmenu` event, which holds the
 * browser's menu back for everything in the map once anyone listens; here the browser's menu is
 * held back only for a click this reports.
 *
 * Markers, popups and controls are other elements, so a click on them never reaches the canvas, and
 * one that lands where the credit, the scale or the summit's marker is drawn is not reported either.
 * A touch is not a right-click: a long press is left to the page, and a press that moved before it
 * was released was a drag.
 */
export class MapContextMenuTrigger {
	private pressed: { x: number; y: number; touch: boolean } | undefined;
	private disposed = false;

	constructor(
		private readonly map: MapLibreMap,
		private readonly onOpen: (place: Coordinates, at: MapPoint) => void,
		/** What is drawn over the map where a click is not meant for the ground, in map pixels. */
		private readonly reserved: () => readonly ScreenBox[]
	) {
		const canvas = map.getCanvas();
		canvas.addEventListener('pointerdown', this.onPointerDown);
		canvas.addEventListener('contextmenu', this.onContextMenu);
	}

	dispose(): void {
		if (this.disposed) {
			return;
		}
		this.disposed = true;
		const canvas = this.map.getCanvas();
		canvas.removeEventListener('pointerdown', this.onPointerDown);
		canvas.removeEventListener('contextmenu', this.onContextMenu);
	}

	// Arrow properties: attached and detached as the same listeners.
	private readonly onPointerDown = (event: PointerEvent): void => {
		this.pressed = { x: event.clientX, y: event.clientY, touch: event.pointerType === 'touch' };
	};

	private readonly onContextMenu = (event: MouseEvent): void => {
		const pressed = this.pressed;
		this.pressed = undefined;
		if (
			event.target !== this.map.getCanvas() ||
			pressed?.touch === true ||
			(pressed !== undefined &&
				Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > DRAG_TOLERANCE_PX)
		) {
			return;
		}
		const origin = this.map.getCanvas().getBoundingClientRect();
		const at = { x: event.clientX - origin.left, y: event.clientY - origin.top };
		if (this.reserved().some((box) => contains(box, at))) {
			return;
		}
		const { lat, lng } = this.map.unproject([at.x, at.y]);
		event.preventDefault();
		this.onOpen({ latitude: lat, longitude: lng }, at);
	};
}
