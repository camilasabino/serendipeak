import type {
	BillboardGraphics,
	Cartesian2,
	Cartesian3,
	DistanceDisplayCondition,
	HeightReference,
	Viewer
} from 'cesium';
import { formatElevation } from '../../../formatElevation';
import { DEFAULT_LOCALE, type Locale } from '../../../i18n/locales';
import { DEFAULT_UNIT_SYSTEM, type UnitSystem } from '../../../units/unitSystem';
import {
	SUMMIT_MARKER_STYLE,
	renderRatio,
	rootFontPixels,
	signBoxes,
	signMaxContentWidth,
	type SummitMarker,
	type SummitMarkerDisplay,
	type SummitSprite,
	type SummitSpriteSource
} from '../marker';
import type { ScreenBox } from '../atlasMarkers';
import { runsUnder } from '../../stageBoxes';
import type { CesiumModule } from './CesiumModule';
import { onGround } from './onGround';

const SUMMIT_MARKER_ID = 'summit-marker';
const SUMMIT_LABEL_ID = 'summit-label';

/**
 * The summit on stage: a mark at the summit and a sign naming it on a leader just above, both
 * billboards clamped to the terrain and faded out by distance. The depth test is left as Cesium has
 * it, so a ridge in front still hides them.
 *
 * The sign words the elevation in the unit system set on this display; changing it redraws the
 * sign in place, keeping the old one on stage until the new one is ready. The mark is untouched.
 *
 * The mark appears at once. The sign appears when its faces are ready, and only if the same
 * summit is still showing by then. It is drawn at every viewport size; long names are set smaller,
 * then truncated, to fit the stage's width.
 *
 * The reader may hide the summit marker. Hiding takes the mark and the sign off the stage but keeps
 * the summit being presented, so showing it again, or a mountain presented while hidden, draws
 * them as if it had never been hidden. Nothing here touches the camera.
 */
export class SummitMarkers implements SummitMarkerDisplay {
	private readonly heightReference: HeightReference;
	private readonly distance: DistanceDisplayCondition;
	private generation = 0;
	private current: { marker: SummitMarker; position: Cartesian3 } | undefined;
	private units: UnitSystem = DEFAULT_UNIT_SYSTEM;
	private locale: Locale = DEFAULT_LOCALE;
	private visible = true;
	/** The sign's plate as drawn, without the room its image keeps for the shadow. */
	private plateWidth: number | undefined;
	private signAway = false;

	constructor(
		private readonly cesium: CesiumModule,
		private readonly viewer: Viewer,
		private readonly sprites: SummitSpriteSource,
		/** A sign just drawn may already stand under a control. */
		private readonly signDrawn: () => void = () => {}
	) {
		this.heightReference = cesium.HeightReference.CLAMP_TO_TERRAIN;
		this.distance = new cesium.DistanceDisplayCondition(0, SUMMIT_MARKER_STYLE.maxDistanceMeters);
	}

	show(marker: SummitMarker): void {
		this.hide();

		const position = this.cesium.Cartesian3.fromDegrees(
			marker.longitude,
			marker.latitude,
			marker.elevationMeters
		);

		this.current = { marker, position };
		this.drawMark(position);
		this.syncSign();
	}

	/** Idempotent. Hidden, a summit is still presented; it is just not drawn. */
	setVisible(next: boolean): void {
		if (next === this.visible) {
			return;
		}
		this.visible = next;

		if (!this.current || this.viewer.isDestroyed()) {
			return;
		}
		if (next) {
			this.drawMark(this.current.position);
			this.syncSign();
			return;
		}

		// A sign still being drawn must not land on a stage that has been cleared.
		this.generation += 1;
		this.removeEntities();
	}

	setUnitSystem(system: UnitSystem): void {
		if (system === this.units) {
			return;
		}
		this.units = system;
		this.redrawSign();
	}

	setLocale(locale: Locale): void {
		if (locale === this.locale) {
			return;
		}
		this.locale = locale;
		this.redrawSign();
	}

	/**
	 * Hides the sign while it would run under any of `boxes`, the stage's controls and panels; the
	 * mark on the summit never gives way. Returns what stays drawn, relative to the canvas.
	 */
	giveWay(boxes: readonly ScreenBox[]): ScreenBox[] {
		if (!this.current || !this.visible || this.viewer.isDestroyed()) {
			return [];
		}
		const { scene, entities } = this.viewer;
		const at = this.cesium.SceneTransforms.worldToWindowCoordinates(
			scene,
			onGround(this.cesium, scene.globe, this.current.position)
		);
		if (!at) {
			return [];
		}
		const { plate, stem, mark } = signBoxes(at, this.plateWidth ?? 0);
		const sign = entities.getById(SUMMIT_LABEL_ID);
		if (!sign || this.plateWidth === undefined) {
			return [mark];
		}

		const away = runsUnder(plate, boxes, this.signAway);
		if (away !== this.signAway) {
			this.signAway = away;
			sign.show = !away;
			scene.requestRender();
		}

		return away ? [mark] : [plate, stem];
	}

	private redrawSign(): void {
		if (this.visible && this.current && !this.viewer.isDestroyed()) {
			this.drawSign(this.current);
		}
	}

	hide(): void {
		this.generation += 1;
		this.current = undefined;

		this.removeEntities();
	}

	/**
	 * Redraws the mark and the sign for the stage's current pixel density, after it changed. The old
	 * sign stays until the new one is ready, so nothing blinks.
	 */
	redrawForDensity(): void {
		if (!this.current || !this.visible || this.viewer.isDestroyed()) {
			return;
		}

		this.drawMark(this.current.position);
		this.drawSign(this.current);
	}

	private drawMark(position: Cartesian3): void {
		if (!this.visible || this.viewer.isDestroyed()) {
			return;
		}

		const sprite = this.sprites.mark(renderRatio(this.viewer.scene.canvas));
		const shown = this.viewer.entities.getById(SUMMIT_MARKER_ID)?.billboard;
		if (shown) {
			this.setImage(shown, sprite);
			return;
		}

		this.viewer.entities.add({
			id: SUMMIT_MARKER_ID,
			position,
			billboard: {
				// Cesium sizes a billboard in CSS pixels, so a sprite drawn denser than that must be told
				// its CSS size, or it is shown larger by the same factor.
				image: sprite.image,
				width: sprite.width,
				height: sprite.height,
				heightReference: this.heightReference,
				distanceDisplayCondition: this.distance
			}
		});
	}

	private setImage(billboard: BillboardGraphics, sprite: SummitSprite): void {
		const { ConstantProperty } = this.cesium;
		billboard.image = new ConstantProperty(sprite.image);
		billboard.width = new ConstantProperty(sprite.width);
		billboard.height = new ConstantProperty(sprite.height);
	}

	private removeEntities(): void {
		if (!this.viewer.isDestroyed()) {
			this.viewer.entities.removeById(SUMMIT_MARKER_ID);
			this.viewer.entities.removeById(SUMMIT_LABEL_ID);
		}
	}

	private syncSign(): void {
		this.generation += 1;
		if (this.viewer.isDestroyed()) {
			return;
		}

		this.viewer.entities.removeById(SUMMIT_LABEL_ID);
		if (!this.current || !this.visible) {
			return;
		}

		this.drawSign(this.current);
	}

	// Asks for the sign in the current unit; whichever request is newest is the only one that lands.
	private drawSign({ marker, position }: { marker: SummitMarker; position: Cartesian3 }): void {
		this.generation += 1;
		const { canvas } = this.viewer.scene;
		const maxContentWidth = signMaxContentWidth(canvas.clientWidth, rootFontPixels());

		void this.showSign(
			marker.name,
			formatElevation(marker.elevationMeters, this.units, this.locale),
			position,
			renderRatio(canvas),
			maxContentWidth,
			this.generation
		);
	}

	private async showSign(
		name: string,
		elevation: string,
		position: Cartesian3,
		ratio: number,
		maxContentWidth: number,
		generation: number
	): Promise<void> {
		let sprite;
		try {
			sprite = await this.sprites.sign(name, elevation, ratio, maxContentWidth);
		} catch {
			// The page names the mountain in text, so the stage keeps the mark alone rather than fail.
			return;
		}
		if (generation !== this.generation || this.viewer.isDestroyed()) {
			return;
		}

		this.plateWidth = sprite.width - 2 * sprite.bottomInset;
		const { Cartesian2, VerticalOrigin } = this.cesium;
		const offset: Cartesian2 = new Cartesian2(
			0,
			sprite.bottomInset - SUMMIT_MARKER_STYLE.labelOffsetPixels
		);

		const shown = this.viewer.entities.getById(SUMMIT_LABEL_ID)?.billboard;
		if (shown) {
			this.setImage(shown, sprite);
			shown.pixelOffset = new this.cesium.ConstantProperty(offset);
			this.signDrawn();
			return;
		}

		this.viewer.entities.add({
			id: SUMMIT_LABEL_ID,
			show: !this.signAway,
			position,
			billboard: {
				image: sprite.image,
				width: sprite.width,
				height: sprite.height,
				verticalOrigin: VerticalOrigin.BOTTOM,
				pixelOffset: offset,
				heightReference: this.heightReference,
				distanceDisplayCondition: this.distance
			}
		});
		this.signDrawn();
	}
}
