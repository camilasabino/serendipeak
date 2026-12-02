import type { Credit, Viewer } from 'cesium';
import type { Coordinates } from '../../../api/contract';
import { SUMMIT_MARKER_STYLE, renderRatio } from '../marker';
import type { CesiumModule } from './CesiumModule';

export const GROUND_MARK_ID = 'ground-mark';

/** The topographic map's inspection point: a dark disc with a pale ring in a faint halo, in CSS pixels. */
export const GROUND_MARK_STYLE = {
	haloRadius: 8,
	haloAlpha: 0.4,
	discRadius: 4.5,
	ringWidth: 1.8,
	sizePixels: 18
} as const;

// The height shown for a marked place is read from Mapterhorn's elevation data, whose sources ask to
// be credited. The topographic map's own attribution does so there; the globe has to add it.
const ELEVATION_CREDIT = '<a href="https://mapterhorn.com/attribution">© Mapterhorn</a>';

export interface MarkSprite {
	image: HTMLCanvasElement;
	width: number;
	height: number;
}

/**
 * The place being inspected, as a billboard clamped to the terrain, so it stays on the ground while
 * the camera moves and the terrain refines. It keeps Cesium's depth test, as the summit's disc does,
 * so a ridge in front hides it. It is not a marker of anything to open.
 *
 * While a place is marked, the globe's credits also name the source of its height.
 */
export class GroundMark {
	private place: Coordinates | undefined;
	private credit: Credit | undefined;

	constructor(
		private readonly cesium: CesiumModule,
		private readonly viewer: Viewer,
		private readonly draw: (ratio: number) => MarkSprite = drawGroundMark
	) {}

	get shown(): Coordinates | undefined {
		return this.place;
	}

	show(place: Coordinates | undefined): void {
		this.remove();
		this.place = place;
		if (!place || this.viewer.isDestroyed()) {
			return;
		}
		const sprite = this.draw(renderRatio(this.viewer.scene.canvas));
		this.viewer.entities.add({
			id: GROUND_MARK_ID,
			position: this.cesium.Cartesian3.fromDegrees(place.longitude, place.latitude),
			billboard: {
				image: sprite.image,
				width: sprite.width,
				height: sprite.height,
				heightReference: this.cesium.HeightReference.CLAMP_TO_TERRAIN
			}
		});
		this.credit ??= new this.cesium.Credit(ELEVATION_CREDIT, true);
		this.viewer.creditDisplay.addStaticCredit(this.credit);
	}

	redrawForDensity(): void {
		if (this.place) {
			this.show(this.place);
		}
	}

	release(): void {
		this.show(undefined);
	}

	private remove(): void {
		if (this.place && !this.viewer.isDestroyed()) {
			this.viewer.entities.removeById(GROUND_MARK_ID);
			if (this.credit) {
				this.viewer.creditDisplay.removeStaticCredit(this.credit);
			}
		}
	}
}

function drawGroundMark(ratio: number): MarkSprite {
	const { haloRadius, haloAlpha, discRadius, ringWidth, sizePixels } = GROUND_MARK_STYLE;
	const { basalt, snow } = SUMMIT_MARKER_STYLE.colors;
	const image = document.createElement('canvas');
	image.width = Math.round(sizePixels * ratio);
	image.height = Math.round(sizePixels * ratio);
	const context = image.getContext('2d');

	if (context) {
		const center = sizePixels / 2;
		const circle = (radius: number) => {
			context.beginPath();
			context.arc(center, center, radius, 0, 2 * Math.PI);
		};
		context.scale(ratio, ratio);
		context.fillStyle = basalt;
		context.globalAlpha = haloAlpha;
		circle(haloRadius);
		context.fill();
		context.globalAlpha = 1;
		circle(discRadius);
		context.fill();
		context.strokeStyle = snow;
		context.lineWidth = ringWidth;
		circle(discRadius + ringWidth / 2);
		context.stroke();
	}

	return { image, width: sizePixels, height: sizePixels };
}
