import { useState } from 'react';

export type StageMode = 'terrain' | 'topo';

/** Whichever view the reader explores in; only a mountain has the map, so the atlas is always 3D. */
export function stageModeFor(mode: StageMode, mountainPresented: boolean): StageMode {
	return mountainPresented ? mode : 'terrain';
}

/**
 * The stage's view: 3D unless the reader picked the map. The choice outlives the mountain, so
 * moving between mountains keeps exploring the same way; the atlas lets it go, and a fresh page
 * load starts in 3D.
 */
export function useStageMode(mountainPresented: boolean): [StageMode, (mode: StageMode) => void] {
	const [mode, setMode] = useState<StageMode>('terrain');
	if (!mountainPresented && mode !== 'terrain') {
		setMode('terrain');
	}

	return [stageModeFor(mode, mountainPresented), setMode];
}
