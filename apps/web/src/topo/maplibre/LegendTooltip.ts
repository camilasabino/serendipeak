import tooltipStyles from '../../stage/controls/Tooltip.module.css';
import { placeTooltip } from '../../stage/controls/tooltipShift';
import styles from './LegendControl.module.css';

/**
 * The stage controls' tooltip on a button MapLibre draws, where their React component cannot wrap
 * it, with the same manners: a visual aid outside the accessibility tree, opened by a mouse or pen
 * on entry and by a keyboard focus ring, never by touch, and dismissed by Escape. It stays away
 * while the button's own panel is open.
 */
export class LegendTooltip {
	private readonly element = document.createElement('span');
	private hovered = false;
	private focused = false;
	private dismissed = false;

	constructor(
		private readonly anchor: HTMLElement,
		private readonly button: HTMLButtonElement
	) {
		anchor.classList.add(styles.anchor!);
		this.element.className = `${tooltipStyles.tooltip} ${styles.tooltip}`;
		this.element.setAttribute('aria-hidden', 'true');
		this.element.dataset.visible = 'false';
		anchor.append(this.element);
		anchor.addEventListener('pointerenter', this.enter);
		anchor.addEventListener('pointerleave', this.leave);
		button.addEventListener('focus', this.focus);
		button.addEventListener('blur', this.blur);
		// Added after the control's own listener, so the panel has already opened or closed.
		button.addEventListener('click', this.render);
	}

	setText(text: string): void {
		this.element.textContent = text;
		this.render();
	}

	dispose(): void {
		this.anchor.removeEventListener('pointerenter', this.enter);
		this.anchor.removeEventListener('pointerleave', this.leave);
		this.button.removeEventListener('focus', this.focus);
		this.button.removeEventListener('blur', this.blur);
		this.button.removeEventListener('click', this.render);
		document.removeEventListener('keydown', this.dismiss);
		this.element.remove();
	}

	// Arrow properties: added and removed as detached listeners.
	private readonly enter = (event: PointerEvent): void => {
		if (event.pointerType === 'touch') {
			return;
		}
		this.hovered = true;
		this.dismissed = false;
		this.render();
	};

	private readonly leave = (): void => {
		this.hovered = false;
		this.render();
	};

	private readonly focus = (): void => {
		if (!this.button.matches(':focus-visible')) {
			return;
		}
		this.focused = true;
		this.dismissed = false;
		this.render();
	};

	private readonly blur = (): void => {
		this.focused = false;
		this.render();
	};

	private readonly dismiss = (event: KeyboardEvent): void => {
		if (event.key === 'Escape') {
			this.dismissed = true;
			this.render();
		}
	};

	private readonly render = (): void => {
		const visible =
			(this.hovered || this.focused) &&
			!this.dismissed &&
			this.button.getAttribute('aria-expanded') !== 'true';
		this.element.dataset.visible = String(visible);
		if (!visible) {
			document.removeEventListener('keydown', this.dismiss);
			return;
		}
		document.addEventListener('keydown', this.dismiss);
		// The stack moves to the right corner on a narrow stage, and the tooltip opens inwards.
		this.element.dataset.side = this.anchor.closest('.maplibregl-ctrl-bottom-right')
			? 'start'
			: 'end';
		placeTooltip(this.element, this.anchor);
	};
}
