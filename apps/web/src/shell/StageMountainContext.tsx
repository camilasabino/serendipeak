import { createContext, useContext } from 'react';

export interface StageMountain {
	slug: string;
}

const StageMountainContext = createContext<StageMountain | undefined>(undefined);

export const StageMountainProvider = StageMountainContext.Provider;

/** The mountain the stage presents, for a loader to draw before its terrain or map arrives. */
export function useStageMountain(): StageMountain | undefined {
	return useContext(StageMountainContext);
}
