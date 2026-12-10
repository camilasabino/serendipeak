import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from 'react';
import { useCopy } from '../i18n/catalog';
import { clampMenuPosition } from './contextMenuPlacement';
import styles from './MapContextMenu.module.css';
import type { ContextMenuState } from './PlaceContextMenu';
import { INSPECTION_COPY } from './inspectionCopy';

/** Keeps the menu off the stage's edges, as the other overlays keep off them. */
const EDGE_MARGIN_PX = 8;

interface MapContextMenuProps {
	menu: ContextMenuState;
	/** The box the menu is placed in, which the map's or the globe's canvas fills. */
	stageRef: RefObject<HTMLElement | null>;
	onInspect: () => void;
	onCopy: () => void;
	/** `restoreFocus` is true where the reader dismissed it from the keyboard and focus is theirs to get back. */
	onClose: (restoreFocus: boolean) => void;
}

/**
 * The two actions for the place under a right-click, in a compact menu beside the pointer: no modal
 * and nothing that hides the ground. They are plain buttons, so Tab reaches both and leaves the menu
 * by closing it, and the arrow keys move between them. Escape, a press anywhere else, a change of
 * fullscreen and focus leaving all close it; a press on the bare map that dismisses it is not also
 * a pick or a pan's start.
 */
export function MapContextMenu({
	menu,
	stageRef,
	onInspect,
	onCopy,
	onClose
}: MapContextMenuProps) {
	const copy = useCopy(INSPECTION_COPY);
	const rootRef = useRef<HTMLDivElement>(null);

	// Measured before paint, so the menu never shows at the pointer first and then jumps.
	useLayoutEffect(() => {
		const root = rootRef.current;
		const stage = stageRef.current;
		if (!root || !stage) {
			return;
		}
		const { x, y } = clampMenuPosition(
			menu.at,
			{ width: root.offsetWidth, height: root.offsetHeight },
			{ width: stage.clientWidth, height: stage.clientHeight },
			EDGE_MARGIN_PX
		);
		root.style.left = `${x}px`;
		root.style.top = `${y}px`;
		root.querySelector('button')?.focus({ preventScroll: true });
	}, [menu, stageRef]);

	useEffect(() => {
		const root = rootRef.current;
		if (!root) {
			return;
		}
		const onKeyDown = (event: globalThis.KeyboardEvent) => {
			if (event.key === 'Escape') {
				onClose(true);
			}
		};
		const onPointerDown = (event: PointerEvent) => {
			const target = event.target;
			if (target instanceof Node && root.contains(target)) {
				return;
			}
			onClose(false);
			// A right-click elsewhere opens the menu again where it was made; a press on the bare map
			// only dismisses, so a measurement is never given a point by the click that closed this.
			if (event.button !== 0 || !(target instanceof HTMLCanvasElement)) {
				return;
			}
			const stop = (click: Event) => {
				click.stopPropagation();
				click.preventDefault();
			};
			window.addEventListener('click', stop, { capture: true, once: true });
			window.addEventListener(
				'pointerup',
				() => window.setTimeout(() => window.removeEventListener('click', stop, true), 0),
				{ once: true }
			);
		};
		const onFullscreenChange = () => onClose(false);
		document.addEventListener('keydown', onKeyDown);
		document.addEventListener('pointerdown', onPointerDown, true);
		document.addEventListener('fullscreenchange', onFullscreenChange);

		return () => {
			document.removeEventListener('keydown', onKeyDown);
			document.removeEventListener('pointerdown', onPointerDown, true);
			document.removeEventListener('fullscreenchange', onFullscreenChange);
		};
	}, [onClose]);

	const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const buttons = [...event.currentTarget.querySelectorAll('button')];
		const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
		const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
		if (step === 0 || buttons.length === 0) {
			return;
		}
		event.preventDefault();
		buttons[(index + step + buttons.length) % buttons.length]?.focus();
	};

	return (
		<div
			ref={rootRef}
			role="group"
			aria-label={copy.contextMenu}
			className={styles.menu}
			data-map-context-menu=""
			onKeyDown={onMenuKeyDown}
			onContextMenu={(event) => event.preventDefault()}
			onBlur={(event) => {
				const next = event.relatedTarget;
				if (next instanceof Node && !event.currentTarget.contains(next)) {
					onClose(false);
				}
			}}
		>
			<button type="button" className={styles.item} onClick={onInspect}>
				{copy.contextInspect}
			</button>
			<button type="button" className={styles.item} onClick={onCopy}>
				{copy.contextCopy}
			</button>
		</div>
	);
}
