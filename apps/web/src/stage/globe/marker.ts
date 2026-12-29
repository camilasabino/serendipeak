import { MAP_LABELS } from '../../mapLabels';
import type { ScreenBox, ScreenPoint } from './atlasMarkers';
import type { SceneTarget } from './camera';
import { SUMMIT_MARK_REACH } from './summitMark';

/** Canonical data only: the display words the elevation in the unit the reader has chosen. */
export interface SummitMarker {
	latitude: number;
	longitude: number;
	elevationMeters: number;
	name: string;
}

export interface SummitMarkerDisplay {
	show(marker: SummitMarker): void;
	hide(): void;
}

/** A drawn image for a billboard; sizes are CSS pixels, the image itself holds `ratio` texels per pixel. */
export interface SummitSprite {
	image: string;
	width: number;
	height: number;
	/** Pixels between the bottom edge of the image and the bottom edge of the shape drawn in it. */
	bottomInset: number;
}

/** The atlas dot at rest, or emphasized by a pointer or by its row in the list. */
export type AtlasDotState = 'rest' | 'emphasized';

/** What the presented summit draws with: the mark on the summit and the sign standing over it. */
export interface SummitSpriteSource {
	mark(ratio: number): SummitSprite;
	sign(
		name: string,
		elevation: string,
		ratio: number,
		maxContentWidth: number
	): Promise<SummitSprite>;
}

/** What the atlas draws with: its dot in two states, a plate for a name at rest and a labelled pill. */
export interface AtlasSpriteSource {
	dot(state: AtlasDotState, ratio: number): SummitSprite;
	namePlate(name: string, ratio: number): Promise<SummitSprite>;
	pill(
		name: string,
		elevation: string,
		ratio: number,
		maxContentWidth: number,
		scale?: number
	): Promise<SummitSprite>;
}

/**
 * Cesium cannot read CSS variables, so the colours and the font stack below mirror the `--sp-*`
 * tokens in shell/tokens.css; marker.spec.ts compares the two copies.
 */
export const SUMMIT_MARKER_STYLE = {
	maxDistanceMeters: 300_000,
	/** From the summit up to the foot of the sign's leader, clear of the mark. */
	labelOffsetPixels: 11,
	colors: {
		basalt: MAP_LABELS.ink,
		snow: MAP_LABELS.paper,
		figure: MAP_LABELS.figure,
		mark: MAP_LABELS.mark
	},
	/**
	 * The presented summit's sign, as the topographic map draws it (topo/maplibre/SummitMarker.module.css):
	 * a plate with the name and the elevation on one baseline, an edge in the mark's colour along its
	 * foot and a leader down to the summit, so nothing hides the summit itself.
	 */
	sign: {
		...MAP_LABELS.sign,
		gap: 7,
		/** A long name steps down in size this far before it is cut, and the elevation to this size. */
		smallestScale: 0.78,
		smallestElevation: 13,
		maxContentWidth: 300,
		minContentWidth: 140,
		shadow: { blur: 7, offsetY: 2, alpha: 0.5 }
	},
	/** A name at rest on the atlas. */
	namePlate: { ...MAP_LABELS.plate, shadow: { blur: 5, offsetY: 1, alpha: 0.4 } },
	/** The atlas's labelled pill, sized as a nearby chip (2 rem tall). */
	pill: {
		height: 32,
		paddingLeft: 12,
		paddingRight: 12,
		gap: 6.4,
		/** Longest name plus elevation the pill will draw; longer names end in an ellipsis. */
		maxContentWidth: 300,
		/** Narrowest run a narrow stage may shrink it to, so a name still reads. */
		minContentWidth: 140,
		shadow: { blur: 10, offsetY: 4, alpha: 0.5 },
		name: { weight: 650, size: 14 },
		elevation: { weight: 600, size: 13 }
	},
	family: "'Archivo SP', 'Archivo Fallback', 'Helvetica Neue', Arial, sans-serif"
} as const;

/** The pill's box at `scale`; the type inside it keeps its size. */
export function pillGeometry(scale = 1) {
	const { height, paddingLeft, paddingRight, gap } = SUMMIT_MARKER_STYLE.pill;

	return {
		height: height * scale,
		paddingLeft: paddingLeft * scale,
		paddingRight: paddingRight * scale,
		gap: gap * scale
	};
}

/** The page's root font size, which the stage's control columns scale with. */
export function rootFontPixels(): number {
	if (typeof document === 'undefined') {
		return 16;
	}

	return Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

/** The stage's control columns: a 0.6 rem inset, a 2.75 rem button and a 0.4 rem gap on each edge. */
export const CONTROL_GUTTER_REM = 3.75;

/**
 * The widest name-and-elevation run a pill may hold on a stage `stageWidth` pixels wide. The pill is
 * centred on the summit, so it stays between the control columns instead of running under them.
 */
export function summitPillMaxContentWidth(stageWidth: number, rootFontPixels = 16): number {
	const { maxContentWidth, minContentWidth } = SUMMIT_MARKER_STYLE.pill;
	const { paddingLeft, paddingRight } = pillGeometry();

	return fitToControls(
		stageWidth,
		rootFontPixels,
		paddingLeft + paddingRight,
		maxContentWidth,
		minContentWidth
	);
}

/** The same bound for the presented summit's sign, whose padding is wider. */
export function signMaxContentWidth(stageWidth: number, rootFontPixels = 16): number {
	const { paddingX, maxContentWidth, minContentWidth } = SUMMIT_MARKER_STYLE.sign;

	return fitToControls(stageWidth, rootFontPixels, 2 * paddingX, maxContentWidth, minContentWidth);
}

function fitToControls(
	stageWidth: number,
	rootFontPixels: number,
	chrome: number,
	maxContentWidth: number,
	minContentWidth: number
): number {
	if (!(stageWidth > 0)) {
		return maxContentWidth;
	}

	const clear = stageWidth - 2 * CONTROL_GUTTER_REM * rootFontPixels - chrome;

	return Math.floor(Math.min(maxContentWidth, Math.max(minContentWidth, clear)));
}

export interface SignBoxes {
	plate: ScreenBox;
	/** The leader under the plate and the mark at its foot. Beside it the ground is free. */
	stem: ScreenBox;
	/** The mark alone, which stays when the plate gives way. */
	mark: ScreenBox;
}

/** Where a sign `plateWidth` pixels wide stands over its summit's place on screen. */
export function signBoxes({ x, y }: ScreenPoint, plateWidth: number): SignBoxes {
	const { labelOffsetPixels, sign } = SUMMIT_MARKER_STYLE;
	const { side, below } = SUMMIT_MARK_REACH;
	const foot = y - labelOffsetPixels - sign.leader;
	const mark = { left: x - side, right: x + side, top: y - side, bottom: y + below };

	return {
		plate: {
			left: x - plateWidth / 2,
			right: x + plateWidth / 2,
			top: foot - sign.height,
			bottom: foot
		},
		stem: { ...mark, top: foot },
		mark
	};
}

/**
 * What the presented summit's mark and sign can cover, in CSS pixels. The plate is taken at the
 * widest the stage lets it be, so the boxes hold it whatever name it carries and whether or not the
 * layout draws it.
 */
export function summitMarkerFootprint(
	summit: ScreenPoint,
	stageWidth: number,
	rootFontPixels = 16
): ScreenBox[] {
	const { paddingX } = SUMMIT_MARKER_STYLE.sign;
	const { plate, stem } = signBoxes(
		summit,
		signMaxContentWidth(stageWidth, rootFontPixels) + 2 * paddingX
	);

	return [plate, stem];
}

/** The pill as drawn, without the room its image keeps around it for the shadow. */
export function pillFootprint(sprite: SummitSprite): { width: number; height: number } {
	const { height, shadow } = SUMMIT_MARKER_STYLE.pill;

	return { width: Math.max(sprite.width - 2 * shadow.blur, 0), height };
}

export function planSummitMarker(target: SceneTarget): SummitMarker {
	const { name, latitude, longitude, elevationMeters } = target;

	return { latitude, longitude, elevationMeters, name };
}

export interface PillLayout {
	/** The text to draw for the name, shortened if it would not fit. */
	name: string;
	/** Everything below is in CSS pixels, within the padded image. */
	pillWidth: number;
	imageWidth: number;
	imageHeight: number;
	/** Space kept around the pill for its shadow. */
	padding: { left: number; right: number; top: number; bottom: number };
	nameX: number;
	elevationX: number;
}

export type PillText = 'name' | 'elevation';
export type MeasurePillText = (text: string, part: PillText) => number;

export function fitText(text: string, maxWidth: number, measure: (text: string) => number): string {
	if (measure(text) <= maxWidth) {
		return text;
	}

	const characters = Array.from(text);
	let kept = characters.length;
	while (kept > 1 && measure(`${characters.slice(0, kept).join('').trimEnd()}…`) > maxWidth) {
		kept -= 1;
	}

	return `${characters.slice(0, kept).join('').trimEnd()}…`;
}

export function layoutSummitPill(
	measure: MeasurePillText,
	name: string,
	elevation: string,
	maxContentWidth: number = SUMMIT_MARKER_STYLE.pill.maxContentWidth,
	scale = 1
): PillLayout {
	const { shadow } = SUMMIT_MARKER_STYLE.pill;
	const { height, paddingLeft, paddingRight, gap } = pillGeometry(scale);
	const elevationWidth = measure(elevation, 'elevation');
	const nameBudget = maxContentWidth - elevationWidth - gap;
	const shown = fitText(name, nameBudget, (text) => measure(text, 'name'));
	const nameWidth = measure(shown, 'name');
	const pillWidth = Math.ceil(paddingLeft + nameWidth + gap + elevationWidth + paddingRight);
	const side = shadow.blur;
	const padding = {
		left: side,
		right: side,
		top: Math.max(shadow.blur - shadow.offsetY, 0),
		bottom: shadow.blur + shadow.offsetY
	};

	return {
		name: shown,
		pillWidth,
		imageWidth: pillWidth + padding.left + padding.right,
		imageHeight: height + padding.top + padding.bottom,
		padding,
		nameX: padding.left + paddingLeft,
		elevationX: padding.left + paddingLeft + nameWidth + gap
	};
}

export type MeasureSignText = (text: string, part: PillText, sizePixels: number) => number;

export interface SignLayout {
	name: string;
	nameSize: number;
	elevationSize: number;
	plateWidth: number;
	imageWidth: number;
	imageHeight: number;
	/** Space kept around the plate for its shadow. */
	padding: number;
	nameX: number;
	elevationX: number;
	baseline: number;
}

export function layoutSummitSign(
	measure: MeasureSignText,
	name: string,
	elevation: string,
	maxContentWidth: number = SUMMIT_MARKER_STYLE.sign.maxContentWidth
): SignLayout {
	const { sign } = SUMMIT_MARKER_STYLE;
	const { gap, paddingX, height, leader, shadow } = sign;
	const elevationAt = (scale: number) =>
		Math.max(sign.smallestElevation, sign.elevation.size * scale);
	const widthAt = (scale: number) =>
		measure(name, 'name', sign.name.size * scale) +
		gap +
		measure(elevation, 'elevation', elevationAt(scale));
	const scale = Math.max(sign.smallestScale, Math.min(1, maxContentWidth / widthAt(1)));
	const elevationSize = elevationAt(scale);
	const elevationWidth = measure(elevation, 'elevation', elevationSize);
	const nameBudget = maxContentWidth - elevationWidth - gap;
	// An elevation already at its smallest leaves the name less than its share.
	const nameScale = Math.max(
		sign.smallestScale,
		Math.min(scale, nameBudget / measure(name, 'name', sign.name.size))
	);
	const nameSize = sign.name.size * nameScale;
	const shown = fitText(name, nameBudget, (text) => measure(text, 'name', nameSize));
	const nameWidth = measure(shown, 'name', nameSize);
	const plateWidth = Math.ceil(nameWidth + gap + elevationWidth + 2 * paddingX);
	const padding = shadow.blur + shadow.offsetY;

	return {
		name: shown,
		nameSize,
		elevationSize,
		plateWidth,
		imageWidth: plateWidth + 2 * padding,
		imageHeight: height + leader + 2 * padding,
		padding,
		nameX: padding + paddingX,
		elevationX: padding + paddingX + nameWidth + gap,
		// Optically centred over the edge along the plate's foot.
		baseline: padding + height / 2 + nameSize * 0.34 - 1
	};
}

/**
 * Drawing-buffer pixels per CSS pixel of the Cesium canvas. Sprites are drawn at this density so
 * one texel lands on one pixel, whether the Viewer renders at browser resolution or above it.
 */
export function renderRatio(canvas: { width: number; clientWidth: number }): number {
	if (!(canvas.clientWidth > 0) || !(canvas.width > 0)) {
		return 1;
	}

	return Math.round(Math.min(Math.max(canvas.width / canvas.clientWidth, 1), 3) * 100) / 100;
}
