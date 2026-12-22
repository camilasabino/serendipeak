import type { ScreenBox, ScreenPoint } from './atlasMarkers';
import type { SceneTarget } from './camera';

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

/** What the presented summit draws with: the disc and pill of the topographic map's marker. */
export interface SummitSpriteSource {
	disc(ratio: number): SummitSprite;
	summitPill(
		name: string,
		elevation: string,
		ratio: number,
		maxContentWidth: number
	): Promise<SummitSprite>;
}

/** What the atlas draws with: its dot in two states and its labelled pill. */
export interface AtlasSpriteSource {
	dot(state: AtlasDotState, ratio: number): SummitSprite;
	pill(
		name: string,
		elevation: string,
		ratio: number,
		maxContentWidth: number,
		scale?: number
	): Promise<SummitSprite>;
}

/** The dark plate under every atlas label, so names read over snow as well as over rock. */
export const MARKER_LABEL_PLATE = {
	// Basalt; Cesium cannot read the CSS variable, and marker.spec compares the two.
	color: '#110f0e',
	alpha: 0.78,
	paddingPixels: { x: 7, y: 4 }
} as const;

/**
 * Cesium cannot read CSS variables, so the colours and font stacks below mirror the `--sp-*`
 * tokens in shell/tokens.css; marker.spec.ts compares the two copies.
 */
export const SUMMIT_MARKER_STYLE = {
	maxDistanceMeters: 300_000,
	/**
	 * From the summit to the bottom edge of the summit pill: the map offsets its pill 6 px from the
	 * disc's padding box, which is inside the ring, so 5 + 6.
	 */
	labelOffsetPixels: 11,
	colors: {
		basalt: '#110f0e',
		snow: '#f3eee8',
		copper: '#df9a66'
	},
	/**
	 * The presented summit, as the topographic map draws it (topo/maplibre/SummitMarker.module.css,
	 * at a 16 px root): a 14 px copper disc inside a 2 px snow ring and a 1 px basalt outline, under
	 * a dark plate holding the name and the elevation on one baseline. The plate is as tall as the
	 * nearby chips (2 rem, see nearby/NearbyIndicators.module.css) so neither reads as the lesser mark.
	 */
	summit: {
		disc: {
			radius: 5,
			ringWidth: 2,
			haloWidth: 1,
			shadow: { blur: 6, offsetY: 2, alpha: 0.6 }
		},
		pill: {
			paddingX: 11.2,
			paddingY: 7.5,
			gap: 6.4,
			borderWidth: 1,
			radius: 6,
			lineHeightEm: 1.15,
			backgroundAlpha: 0.88,
			ringAlpha: 0.14,
			shadow: { blur: 6, offsetY: 2, alpha: 0.5 },
			maxContentWidth: 300,
			minContentWidth: 140,
			name: { weight: 600, sizePixels: 13 },
			elevation: { weight: 400, sizePixels: 12 }
		}
	},
	/** The atlas's labelled pill, sized as a nearby chip (2 rem tall, 13 px name, 11 px elevation). */
	pill: {
		height: 32,
		paddingLeft: 11.2,
		paddingRight: 11.2,
		gap: 6.4,
		/** Longest name plus elevation the pill will draw; longer names end in an ellipsis. */
		maxContentWidth: 300,
		/** Narrowest run a narrow stage may shrink it to, so a name still reads. */
		minContentWidth: 140,
		ringAlpha: 0.16,
		shadow: { blur: 10, offsetY: 4, alpha: 0.5 },
		name: {
			family:
				"'Marcellus', 'Marcellus Fallback Optima', 'Marcellus Fallback Georgia', 'Marcellus Fallback Noto', 'Optima', 'Candara', serif",
			weight: 400,
			sizePixels: 13,
			letterSpacingEm: 0.015
		},
		elevation: {
			family: "'Archivo Variable', 'Archivo Fallback', 'Helvetica Neue', Arial, sans-serif",
			weight: 600,
			sizePixels: 11,
			// Canvas takes width keywords only; the approved 92 % has none, and 87.5 % is the nearest.
			stretch: 'semi-condensed'
		}
	}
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

/** The same bound for the presented summit's pill, which is narrower in its padding. */
export function presentedPillMaxContentWidth(stageWidth: number, rootFontPixels = 16): number {
	const { paddingX, maxContentWidth, minContentWidth } = SUMMIT_MARKER_STYLE.summit.pill;

	return fitToControls(
		stageWidth,
		rootFontPixels,
		2 * paddingX + 2 * SUMMIT_MARKER_STYLE.summit.pill.borderWidth,
		maxContentWidth,
		minContentWidth
	);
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

/** The presented summit's pill box: its text line, padding and border, in CSS pixels. */
export function presentedPillGeometry() {
	const { paddingX, paddingY, borderWidth, lineHeightEm, name } = SUMMIT_MARKER_STYLE.summit.pill;

	return {
		height: name.sizePixels * lineHeightEm + 2 * (paddingY + borderWidth),
		lineHeight: name.sizePixels * lineHeightEm,
		paddingLeft: paddingX + borderWidth,
		paddingRight: paddingX + borderWidth,
		insetTop: paddingY + borderWidth
	};
}

/** Radius of the presented summit's disc with its ring and outline. */
export function presentedDiscRadius(): number {
	const { radius, ringWidth, haloWidth } = SUMMIT_MARKER_STYLE.summit.disc;

	return radius + ringWidth + haloWidth;
}

/**
 * Where the presented summit's disc and pill can be drawn around the summit's place on screen, in
 * CSS pixels. The pill is taken at the widest the stage lets it be, so the box holds it whatever
 * name it carries and whether or not the layout draws it.
 */
export function summitMarkerFootprint(
	summit: ScreenPoint,
	stageWidth: number,
	rootFontPixels = 16
): ScreenBox {
	const { labelOffsetPixels } = SUMMIT_MARKER_STYLE;
	const { height, paddingLeft, paddingRight } = presentedPillGeometry();
	const pillWidth =
		presentedPillMaxContentWidth(stageWidth, rootFontPixels) + paddingLeft + paddingRight;
	const discRadius = presentedDiscRadius();
	const halfWidth = Math.max(pillWidth / 2, discRadius);

	return {
		left: summit.x - halfWidth,
		right: summit.x + halfWidth,
		top: summit.y - labelOffsetPixels - height,
		bottom: summit.y + discRadius
	};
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

/** The presented summit's pill, laid out as the topographic map's flex row of name and elevation. */
export function layoutPresentedPill(
	measure: MeasurePillText,
	name: string,
	elevation: string,
	maxContentWidth: number = SUMMIT_MARKER_STYLE.summit.pill.maxContentWidth
): PillLayout {
	const { gap, shadow } = SUMMIT_MARKER_STYLE.summit.pill;
	const { height, paddingLeft, paddingRight } = presentedPillGeometry();
	const elevationWidth = measure(elevation, 'elevation');
	const shown = fitText(name, maxContentWidth - elevationWidth - gap, (text) =>
		measure(text, 'name')
	);
	const nameWidth = measure(shown, 'name');
	const pillWidth = Math.ceil(paddingLeft + nameWidth + gap + elevationWidth + paddingRight);
	const padding = {
		left: shadow.blur,
		right: shadow.blur,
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
