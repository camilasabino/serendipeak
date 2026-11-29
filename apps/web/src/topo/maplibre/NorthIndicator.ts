import type { IControl } from 'maplibre-gl';
import styles from './NorthIndicator.module.css';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * A fixed north arrow for the flat map, which never turns: a mark that the top of the map is
 * north, not a control. It is decoration for the eye, so it is hidden from assistive technology and
 * lets every pointer event through to the map.
 */
export class NorthIndicator implements IControl {
	private root: HTMLElement | undefined;

	onAdd(): HTMLElement {
		const arrow = document.createElementNS(SVG_NS, 'svg');
		arrow.setAttribute('class', styles.arrow!);
		arrow.setAttribute('viewBox', '0 0 12 16');
		const head = document.createElementNS(SVG_NS, 'path');
		head.setAttribute('d', 'M6 1l4.5 11L6 9.6 1.5 12z');
		arrow.append(head);

		const letter = document.createElement('span');
		letter.className = styles.letter!;
		letter.textContent = 'N';

		const root = document.createElement('div');
		root.className = `maplibregl-ctrl ${styles.north}`;
		root.setAttribute('aria-hidden', 'true');
		root.append(arrow, letter);
		this.root = root;

		return root;
	}

	onRemove(): void {
		this.root?.remove();
		this.root = undefined;
	}
}
