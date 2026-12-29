import { atlasDotLayers } from './atlasMarkers';
import {
	SUMMIT_MARKER_STYLE,
	layoutSummitPill,
	layoutSummitSign,
	pillGeometry,
	type AtlasDotState,
	type AtlasSpriteSource,
	type PillLayout,
	type SignLayout,
	type SummitSprite,
	type SummitSpriteSource
} from './marker';
import { SUMMIT_MARK_SIZE, paintSummitMark } from './summitMark';

export interface SpriteCanvas {
	width: number;
	height: number;
	getContext(type: '2d'): CanvasRenderingContext2D | null;
	toDataURL(type: string): string;
}

export interface SpriteHost {
	createCanvas(): SpriteCanvas;
	/** Resolves once the faces that draw `text` are usable, whether or not they could be loaded. */
	loadFaces(faces: readonly string[], text: string): Promise<void>;
	createPath(data: string): Path2D;
}

const MAX_CACHED_SPRITES = 16;

const browserHost: SpriteHost = {
	createCanvas: () => document.createElement('canvas'),
	createPath: (data) => new Path2D(data),
	async loadFaces(faces, text) {
		try {
			await Promise.all(faces.map((face) => document.fonts.load(face, text)));
		} catch {
			// A face that cannot load leaves the fallback in the stack, which measures and draws the same.
		}
	}
};

const { colors, sign, namePlate, pill, family } = SUMMIT_MARKER_STYLE;
const FIRST_FAMILY = family.split(',')[0]!.trim();

interface TextStyle {
	weight: number;
	size: number;
}

/** Waiting for one face, not the whole stack, tells when the text will be drawn as designed. */
function faceOf({ weight, size }: TextStyle): string {
	return `${weight} ${size}px ${FIRST_FAMILY}`;
}

function setText(context: CanvasRenderingContext2D, { weight, size }: TextStyle): void {
	context.font = `${weight} ${size}px ${family}`;
	context.textAlign = 'left';
}

function withAlpha(hex: string, alpha: number): string {
	const value = Number.parseInt(hex.slice(1), 16);

	return `rgb(${value >> 16} ${(value >> 8) & 255} ${value & 255} / ${alpha})`;
}

interface Shadow {
	blur: number;
	offsetY: number;
	alpha: number;
}

function paintPlate(
	context: CanvasRenderingContext2D,
	x: number,
	y: number,
	width: number,
	height: number,
	shadow: Shadow
): void {
	context.save();
	context.shadowColor = `rgb(0 0 0 / ${shadow.alpha})`;
	context.shadowBlur = shadow.blur;
	context.shadowOffsetY = shadow.offsetY;
	context.beginPath();
	context.roundRect(x, y, width, height, height / 2);
	context.fillStyle = colors.basalt;
	context.fill();
	context.restore();
}

/**
 * The globe's marks, signs and name plates as images for billboards. Each is drawn once per size and pixel density
 * and handed over as a data URL, which Cesium uses as the image's identity: showing the same
 * mountain again reuses the texture it already holds instead of adding another to the atlas, which
 * never gives textures back. The cache is small, since only the mountain on stage is ever drawn.
 */
export class SummitSprites implements SummitSpriteSource, AtlasSpriteSource {
	private readonly marks = new Map<string, SummitSprite>();
	private readonly dots = new Map<string, SummitSprite>();
	private readonly texts = new Map<string, Promise<SummitSprite>>();

	constructor(private readonly host: SpriteHost = browserHost) {}

	mark(ratio: number): SummitSprite {
		const key = `${ratio}`;
		const cached = this.marks.get(key);
		if (cached) {
			return cached;
		}

		const sprite = this.drawMark(ratio);
		this.marks.set(key, sprite);
		evictOldest(this.marks);

		return sprite;
	}

	/** The atlas dot: at most two images per pixel density, shared by every marker. */
	dot(state: AtlasDotState, ratio: number): SummitSprite {
		const key = `${state}@${ratio}`;
		const cached = this.dots.get(key);
		if (cached) {
			return cached;
		}

		const sprite = this.drawDot(state, ratio);
		this.dots.set(key, sprite);
		evictOldest(this.dots);

		return sprite;
	}

	pill(
		name: string,
		elevation: string,
		ratio: number,
		maxContentWidth: number,
		scale = 1
	): Promise<SummitSprite> {
		return this.once(
			`pill\u0000${ratio}\u0000${scale}\u0000${maxContentWidth}\u0000${elevation}\u0000${name}`,
			() => this.drawPill(name, elevation, ratio, maxContentWidth, scale)
		);
	}

	/** The presented summit's sign, drawn as the topographic map draws it. */
	sign(
		name: string,
		elevation: string,
		ratio: number,
		maxContentWidth: number
	): Promise<SummitSprite> {
		return this.once(
			`sign\u0000${ratio}\u0000${maxContentWidth}\u0000${elevation}\u0000${name}`,
			() => this.drawSign(name, elevation, ratio, maxContentWidth)
		);
	}

	/** Not cached: the atlas keeps the one plate of each mountain it has named. */
	async namePlate(name: string, ratio: number): Promise<SummitSprite> {
		const { height, paddingX, shadow } = namePlate;
		await this.host.loadFaces([faceOf(namePlate)], name);

		const probe = this.surface(1, 1, 1).context;
		setText(probe, namePlate);
		const width = Math.ceil(probe.measureText(name).width + 2 * paddingX);
		const room = shadow.blur + shadow.offsetY;
		const { canvas, context } = this.surface(width + 2 * room, height + 2 * room, ratio);
		paintPlate(context, room, room, width, height, shadow);
		setText(context, namePlate);
		context.textBaseline = 'middle';
		context.fillStyle = colors.snow;
		context.fillText(name, room + paddingX, room + height / 2 + 0.5);

		return {
			image: canvas.toDataURL('image/png'),
			width: width + 2 * room,
			height: height + 2 * room,
			bottomInset: room
		};
	}

	private once(key: string, draw: () => Promise<SummitSprite>): Promise<SummitSprite> {
		const cached = this.texts.get(key);
		if (cached) {
			this.texts.delete(key);
			this.texts.set(key, cached);
			return cached;
		}

		const drawn = draw();
		this.texts.set(key, drawn);
		evictOldest(this.texts);
		drawn.catch(() => this.texts.delete(key));

		return drawn;
	}

	private drawMark(ratio: number): SummitSprite {
		const size = SUMMIT_MARK_SIZE;
		const { canvas, context } = this.surface(size, size, ratio);
		paintSummitMark(context, this.host.createPath);

		return { image: canvas.toDataURL('image/png'), width: size, height: size, bottomInset: 0 };
	}

	private drawDot(state: AtlasDotState, ratio: number): SummitSprite {
		const layers = atlasDotLayers(state);
		// The outermost disc comes first.
		const size = Math.ceil(layers[0]!.radius * 2 + 2);
		const { canvas, context } = this.surface(size, size, ratio);
		const center = size / 2;
		for (const { radius, color, alpha } of layers) {
			context.beginPath();
			context.arc(center, center, radius, 0, Math.PI * 2);
			context.fillStyle = alpha === 1 ? color : withAlpha(color, alpha);
			context.fill();
		}

		return { image: canvas.toDataURL('image/png'), width: size, height: size, bottomInset: 0 };
	}

	private async drawPill(
		name: string,
		elevation: string,
		ratio: number,
		maxContentWidth: number,
		scale: number
	): Promise<SummitSprite> {
		await this.host.loadFaces([faceOf(pill.name), faceOf(pill.elevation)], `${name} ${elevation}`);

		const probe = this.surface(1, 1, 1).context;
		const layout = layoutSummitPill(
			(text, part) => {
				setText(probe, pill[part]);
				return probe.measureText(text).width;
			},
			name,
			elevation,
			maxContentWidth,
			scale
		);
		const { canvas, context } = this.surface(layout.imageWidth, layout.imageHeight, ratio);
		paintPill(context, layout, elevation, scale);

		return {
			image: canvas.toDataURL('image/png'),
			width: layout.imageWidth,
			height: layout.imageHeight,
			bottomInset: layout.padding.bottom
		};
	}

	private async drawSign(
		name: string,
		elevation: string,
		ratio: number,
		maxContentWidth: number
	): Promise<SummitSprite> {
		await this.host.loadFaces([faceOf(sign.name), faceOf(sign.elevation)], `${name} ${elevation}`);

		const probe = this.surface(1, 1, 1).context;
		const layout = layoutSummitSign(
			(text, part, size) => {
				setText(probe, { weight: sign[part].weight, size });
				return probe.measureText(text).width;
			},
			name,
			elevation,
			maxContentWidth
		);
		const { canvas, context } = this.surface(layout.imageWidth, layout.imageHeight, ratio);
		paintSign(context, layout, elevation);

		return {
			image: canvas.toDataURL('image/png'),
			width: layout.imageWidth,
			height: layout.imageHeight,
			bottomInset: layout.padding
		};
	}

	private surface(width: number, height: number, ratio: number) {
		const canvas = this.host.createCanvas();
		canvas.width = Math.ceil(width * ratio);
		canvas.height = Math.ceil(height * ratio);

		const context = canvas.getContext('2d');
		if (!context) {
			throw new Error('A 2D canvas context is not available.');
		}
		context.scale(ratio, ratio);

		return { canvas, context };
	}
}

function paintPill(
	context: CanvasRenderingContext2D,
	layout: PillLayout,
	elevation: string,
	scale: number
): void {
	const { padding, pillWidth } = layout;
	const { height } = pillGeometry(scale);
	const middle = padding.top + height / 2;

	paintPlate(context, padding.left, padding.top, pillWidth, height, pill.shadow);
	context.textBaseline = 'middle';

	setText(context, pill.name);
	context.fillStyle = colors.snow;
	context.fillText(layout.name, layout.nameX, middle);

	setText(context, pill.elevation);
	context.fillStyle = colors.figure;
	context.fillText(elevation, layout.elevationX, middle);
}

function paintSign(context: CanvasRenderingContext2D, layout: SignLayout, elevation: string): void {
	const { padding, plateWidth } = layout;
	const { height, leader, edge, shadow } = sign;
	const radius = height / 2;

	const middle = Math.round(layout.imageWidth / 2);
	const strokeLeader = (color: string, width: number) => {
		context.beginPath();
		// It starts under the plate, which is painted over it.
		context.moveTo(middle, padding + height - 2);
		context.lineTo(middle, padding + height + leader);
		context.strokeStyle = color;
		context.lineWidth = width;
		context.stroke();
	};
	strokeLeader(withAlpha(colors.basalt, 0.7), 5);
	strokeLeader(colors.mark, 2);

	paintPlate(context, padding, padding, plateWidth, height, shadow);

	// The edge follows the plate's foot and tapers up its ends: the plate less itself, a little higher.
	context.save();
	context.beginPath();
	context.roundRect(padding, padding, plateWidth, height, radius);
	context.clip();
	context.beginPath();
	context.rect(padding, padding - edge, plateWidth, height + edge);
	context.roundRect(padding, padding - edge, plateWidth, height, radius);
	context.fillStyle = colors.mark;
	context.fill('evenodd');
	context.restore();

	context.textBaseline = 'alphabetic';
	setText(context, { weight: sign.name.weight, size: layout.nameSize });
	context.fillStyle = colors.snow;
	context.fillText(layout.name, layout.nameX, layout.baseline);

	setText(context, { weight: sign.elevation.weight, size: layout.elevationSize });
	context.fillStyle = colors.figure;
	context.fillText(elevation, layout.elevationX, layout.baseline);
}

function evictOldest<K>(cache: Map<K, unknown>): void {
	while (cache.size > MAX_CACHED_SPRITES) {
		cache.delete(cache.keys().next().value as K);
	}
}
