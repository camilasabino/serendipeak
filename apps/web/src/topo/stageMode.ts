import { useState } from 'react';

export type StageMode = 'terrain' | 'topo';

/** What a fresh page load shows: a mountain's 3D terrain, or the atlas's globe. */
export const FRESH_STAGE_MODE: StageMode = 'terrain';

/**
 * The one choice between the 3D view and the topographic map. Whoever holds it outlives the pages
 * of the atlas and the mountains, so the last choice, made on either, is the one both show. Kept in
 * memory only.
 */
export function useStageMode(): [StageMode, (mode: StageMode) => void] {
	return useState<StageMode>(FRESH_STAGE_MODE);
}
