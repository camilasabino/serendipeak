import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { CopyNotice } from '../../inspection/CopyNotice';
import type { InspectionState } from '../../inspection/inspection';
import { useCopy } from '../../i18n/catalog';
import { useLocale } from '../../i18n/LocaleContext';
import { INSPECTION_COPY, inspectionAnnouncement } from '../../inspection/inspectionCopy';
import { InspectionPanel } from '../../inspection/InspectionPanel';
import { MapCenterCrosshair } from '../../inspection/MapCenterCrosshair';
import { MapContextMenu } from '../../inspection/MapContextMenu';
import { useCoordinateCopy } from '../../inspection/useCoordinateCopy';
import { useUnitSystem } from '../../units/UnitPreferenceContext';
import type { GroundInspection } from '../GroundInspection';
import { focusStageControl } from './focusStageControl';
import styles from './GroundInspectionLayer.module.css';
import buttonStyles from './StageButton.module.css';
import { TooltipSuppressionProvider } from './Tooltip';

interface GroundInspectionLayerProps {
	tool: GroundInspection;
	/** The toolbar's Point info button, which takes focus back when the card or the menu goes. */
	buttonRef: RefObject<HTMLButtonElement | null>;
	/** Set by the toolbar's button, so that starting the tool there moves focus into its card. */
	focusRequestRef: RefObject<boolean>;
	/** While true the navigation help is open, and no tooltip may lie over it. */
	tooltipsSuppressed?: boolean;
}

/**
 * Point info over the 3D stage: the topographic map's card, crosshair and context menu, drawn from
 * the globe's own inspection. The layer is a box of the stage's size, which the card and the menu
 * measure themselves against, and takes no pointer of its own: the globe stays draggable.
 */
export function GroundInspectionLayer({
	tool,
	buttonRef,
	focusRequestRef,
	tooltipsSuppressed = false
}: GroundInspectionLayerProps) {
	const system = useUnitSystem();
	const copy = useCopy(INSPECTION_COPY);
	const locale = useLocale();
	const layerRef = useRef<HTMLDivElement>(null);
	const markCenterRef = useRef<HTMLButtonElement>(null);
	const inspection = useGroundSnapshot(tool.inspection);
	const elevation = useGroundSnapshot(tool.elevation);
	const menu = useGroundSnapshot(tool.contextMenu);
	const { notice, copyCoordinates } = useCoordinateCopy();
	// Tied to the state it was missed in, so the next place taken leaves it behind without an effect.
	const [missed, setMissed] = useState<InspectionState>();
	const inspecting = inspection.phase !== 'inactive';

	useEffect(() => {
		if (inspecting && focusRequestRef.current) {
			focusRequestRef.current = false;
			markCenterRef.current?.focus();
		}
	}, [inspecting, focusRequestRef]);

	const focusButton = () => focusStageControl(buttonRef.current, { preventScroll: true });
	const closeMenu = (restoreFocus: boolean) => {
		tool.contextMenu.close();
		if (restoreFocus) {
			focusButton();
		}
	};
	const inspectHere = () => {
		tool.inspectHere();
		focusButton();
	};
	const copyHere = () => {
		const place = tool.contextMenu.snapshot()?.place;
		if (place) {
			closeMenu(true);
			void copyCoordinates(place);
		}
	};

	return (
		<div ref={layerRef} className={styles.layer}>
			<MapCenterCrosshair shown={inspecting} />
			<TooltipSuppressionProvider value={tooltipsSuppressed}>
				<InspectionPanel
					state={inspection}
					elevation={elevation}
					notice={missed === inspection ? copy.noTerrain : ''}
					markCenterRef={markCenterRef}
					onMarkCenter={() => setMissed(tool.inspectCenter() ? undefined : inspection)}
					onDone={() => {
						tool.stop();
						focusStageControl(buttonRef.current);
					}}
				/>
			</TooltipSuppressionProvider>
			{menu && (
				<MapContextMenu
					menu={menu}
					stageRef={layerRef}
					onInspect={inspectHere}
					onCopy={copyHere}
					onClose={closeMenu}
				/>
			)}
			<CopyNotice text={notice} />
			{/* Kept mounted: a live region inserted already filled is not reliably read. */}
			<div role="status" className={buttonStyles.spoken}>
				{inspectionAnnouncement(inspection, elevation, system, locale)}
			</div>
		</div>
	);
}

interface Observable<T> {
	snapshot(): T;
	subscribe(listener: () => void): () => void;
}

export function useGroundSnapshot<T>(source: Observable<T>): T {
	const [bound] = useState(() => ({
		subscribe: (listener: () => void) => source.subscribe(listener),
		snapshot: () => source.snapshot()
	}));

	return useSyncExternalStore(bound.subscribe, bound.snapshot, bound.snapshot);
}
