import { useEffect, useState, useSyncExternalStore } from 'react';

export type StageMode = 'terrain' | 'topo';

/** What a fresh page load shows: a mountain's 3D terrain, or the atlas's globe. */
export const FRESH_STAGE_MODE: StageMode = 'terrain';

const STORAGE_KEY = 'serendipeak:stage-mode';

/**
 * Runs in the document, right after the stage's server markup and before it is painted. That markup
 * is the same for everyone and prepares the 3D view, so a page reloaded on the map would announce one
 * view and open the other. A link, a bookmark or a new tab is a fresh load, and starts in 3D. Without
 * a loader to correct, it leaves the document alone.
 */
export const RELOADED_VIEW_SCRIPT = `try{const loader=document.querySelector('[data-stage-loader]');if(loader&&sessionStorage.getItem('${STORAGE_KEY}')==='topo'&&performance.getEntriesByType('navigation')[0].type==='reload'){document.documentElement.dataset.stageMode='topo';loader.dataset.view='topo'}}catch{}`;

function reloadedMode(): StageMode {
	return typeof document !== 'undefined' && document.documentElement.dataset.stageMode === 'topo'
		? 'topo'
		: FRESH_STAGE_MODE;
}

// The tab's own storage, read only by the script above and written only while the map is up: nothing
// outlives the tab or reaches another.
function rememberForReload(mode: StageMode): void {
	delete document.documentElement.dataset.stageMode;
	try {
		if (mode === 'topo') {
			window.sessionStorage.setItem(STORAGE_KEY, mode);
		} else {
			window.sessionStorage.removeItem(STORAGE_KEY);
		}
	} catch {
		// Blocked site data throws; a reload then starts in 3D.
	}
}

const subscribeNothing = () => () => {};

/**
 * The one choice between the 3D view and the topographic map. Whoever holds it outlives the pages
 * of the atlas and the mountains, so the last choice, made on either, is the one both show. Kept in
 * memory, and by the tab for a reload alone.
 */
export function useStageMode(): [StageMode, (mode: StageMode) => void] {
	const [reloaded] = useState(reloadedMode);
	const [chosen, setChosen] = useState<StageMode>();
	// Hydration has to match the server's markup, which knows of no reload.
	const initial = useSyncExternalStore(
		subscribeNothing,
		() => reloaded,
		() => FRESH_STAGE_MODE
	);
	const mode = chosen ?? initial;

	useEffect(() => rememberForReload(mode), [mode]);

	return [mode, setChosen];
}
