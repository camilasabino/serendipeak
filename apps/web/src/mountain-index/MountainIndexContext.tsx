import { createContext, useContext } from 'react';
import type { MountainIndexStore } from './MountainIndexStore';

// The app provides the store of the page's language, so a consumer that outlives a change of
// language moves to the other language's store with it.

const MountainIndexContext = createContext<MountainIndexStore | undefined>(undefined);

export const MountainIndexProvider = MountainIndexContext.Provider;

export function useMountainIndex(): MountainIndexStore {
	const store = useContext(MountainIndexContext);
	if (!store) {
		throw new Error('MountainIndexProvider is missing above this component.');
	}

	return store;
}
