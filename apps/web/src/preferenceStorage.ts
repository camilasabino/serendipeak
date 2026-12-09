/** The part of `Storage` a remembered preference needs. */
export type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** `window.localStorage`, or nothing where reading the property itself throws. */
export function browserPreferenceStorage(): PreferenceStorage | undefined {
	try {
		return typeof window === 'undefined' ? undefined : window.localStorage;
	} catch {
		return undefined;
	}
}
