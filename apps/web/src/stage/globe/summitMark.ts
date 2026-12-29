import { MAP_LABELS } from '../../mapLabels';

interface Layer {
	stroke: string;
	width: number;
	fill?: string;
}

/** The mark's box in CSS pixels; its centre is the summit. */
export const SUMMIT_MARK_SIZE = 34;
/** How far from the summit the mark is drawn, with its outline: to the sides and up, and down. */
export const SUMMIT_MARK_REACH = { side: 12, below: 8 } as const;

const TRIANGLE = 'M17 9.4L23.7 21.4H10.3Z';
/** From the outside in: a dark outline, a pale one and the mark itself. */
const LAYERS: readonly Layer[] = [
	{ stroke: MAP_LABELS.ink, width: 6.6 },
	{ stroke: MAP_LABELS.paper, width: 4 },
	{ stroke: MAP_LABELS.mark, width: 0.8, fill: MAP_LABELS.mark }
];

export function paintSummitMark(
	context: CanvasRenderingContext2D,
	toPath: (data: string) => Path2D = (data) => new Path2D(data)
): void {
	const triangle = toPath(TRIANGLE);
	context.save();
	context.lineJoin = 'round';
	LAYERS.forEach(({ stroke, width, fill }, index) => {
		// One soft shadow, under the outermost shape only.
		context.shadowColor = index === 0 ? 'rgb(0 0 0 / .6)' : 'transparent';
		context.shadowBlur = 6;
		context.shadowOffsetY = 1;
		context.strokeStyle = stroke;
		context.lineWidth = width;
		context.stroke(triangle);
		if (fill) {
			context.fillStyle = fill;
			context.fill(triangle);
		}
	});
	context.restore();
}

/** The same drawing for the topographic map, whose marks are elements. */
export function summitMarkElement(): SVGSVGElement {
	const namespace = 'http://www.w3.org/2000/svg';
	const svg = document.createElementNS(namespace, 'svg');
	svg.setAttribute('viewBox', `0 0 ${SUMMIT_MARK_SIZE} ${SUMMIT_MARK_SIZE}`);
	svg.setAttribute('width', `${SUMMIT_MARK_SIZE}`);
	svg.setAttribute('height', `${SUMMIT_MARK_SIZE}`);
	svg.setAttribute('aria-hidden', 'true');
	for (const { stroke, width, fill } of LAYERS) {
		const path = document.createElementNS(namespace, 'path');
		path.setAttribute('d', TRIANGLE);
		path.setAttribute('fill', fill ?? 'none');
		path.setAttribute('stroke', stroke);
		path.setAttribute('stroke-width', `${width}`);
		path.setAttribute('stroke-linejoin', 'round');
		svg.append(path);
	}

	return svg;
}
