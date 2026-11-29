import type { ArchivedMountain, PastDiscoveriesPage, PastDiscovery } from '../api/contract';

export const EVEREST: ArchivedMountain = {
	slug: 'mount-everest',
	name: 'Mount Everest',
	continent: { code: 'AS', name: 'Asia' },
	countries: [
		{ code: 'CN', name: 'China' },
		{ code: 'NP', name: 'Nepal' }
	]
};

export const ACONCAGUA: ArchivedMountain = {
	slug: 'aconcagua',
	name: 'Aconcagua',
	continent: { code: 'SA', name: 'South America' },
	countries: [{ code: 'AR', name: 'Argentina' }]
};

export function discovery(
	date: string,
	mountain: ArchivedMountain | null = ACONCAGUA
): PastDiscovery {
	return { date, mountain };
}

export function archivePage(
	discoveries: PastDiscovery[],
	nextBefore: string | null = null
): PastDiscoveriesPage {
	return { discoveries, nextBefore };
}
