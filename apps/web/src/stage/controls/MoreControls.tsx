import { useEffect, useId, useRef, useState, type FocusEvent, type ReactNode } from 'react';
import { useCopy } from '../../i18n/catalog';
import { OPEN_HELP } from '../stageBoxes';
import { STAGE_COPY } from '../stageCopy';
import { CLOSE_GLYPH, MORE_GLYPH } from './controlGlyphs';
import styles from './MoreControls.module.css';
import buttonStyles from './StageButton.module.css';
import { Tooltip } from './Tooltip';

interface MoreControlsProps {
	/** Folds the controls behind one button; otherwise they stand in the toolbar as they are. */
	folded: boolean;
	children: ReactNode;
}

/**
 * The stage's secondary controls. Folded, they open beside the toolbar and close when the reader
 * goes on to anything else: the map, a tool's card or fullscreen. They stay mounted while closed, so
 * whoever holds a reference to one of them keeps it.
 */
export function MoreControls({ folded, children }: MoreControlsProps) {
	return folded ? <FoldedControls>{children}</FoldedControls> : children;
}

function FoldedControls({ children }: { children: ReactNode }) {
	const copy = useCopy(STAGE_COPY);
	const [open, setOpen] = useState(false);
	const rootRef = useRef<HTMLDivElement>(null);
	const toggleRef = useRef<HTMLButtonElement>(null);
	const groupId = useId();
	const label = open ? copy.fewerControls : copy.moreControls;

	useEffect(() => {
		if (!open) {
			return;
		}
		const close = () => {
			// The focused button is about to disappear, and focus with it.
			if (rootRef.current?.contains(document.activeElement)) {
				toggleRef.current?.focus({ preventScroll: true });
			}
			setOpen(false);
		};
		const onKeyDown = (event: KeyboardEvent) => {
			// Escape closes one thing at a time, and the help opens from in here.
			if (event.key === 'Escape' && !rootRef.current?.querySelector(OPEN_HELP)) {
				close();
			}
		};
		const onPointerDown = (event: PointerEvent) => {
			if (!(event.target instanceof Node) || !rootRef.current?.contains(event.target)) {
				setOpen(false);
			}
		};
		// Capturing, so the help is still open when its own listener has not run yet.
		document.addEventListener('keydown', onKeyDown, true);
		document.addEventListener('pointerdown', onPointerDown, true);
		document.addEventListener('fullscreenchange', close);

		return () => {
			document.removeEventListener('keydown', onKeyDown, true);
			document.removeEventListener('pointerdown', onPointerDown, true);
			document.removeEventListener('fullscreenchange', close);
		};
	}, [open]);

	const onBlur = (event: FocusEvent<HTMLDivElement>) => {
		const next = event.relatedTarget;
		if (next instanceof Node && !event.currentTarget.contains(next)) {
			setOpen(false);
		}
	};

	return (
		<div ref={rootRef} onBlur={onBlur}>
			<Tooltip text={label} side="end">
				<button
					ref={toggleRef}
					type="button"
					className={buttonStyles.button}
					aria-expanded={open}
					aria-controls={groupId}
					onClick={() => setOpen(!open)}
				>
					<svg viewBox="0 0 24 24" aria-hidden="true">
						{open ? CLOSE_GLYPH : MORE_GLYPH}
					</svg>
					<span className={buttonStyles.spoken}>{label}</span>
				</button>
			</Tooltip>
			<div
				id={groupId}
				className={styles.group}
				hidden={!open}
				data-more-controls=""
				data-stage-obstacle=""
			>
				{children}
			</div>
		</div>
	);
}
