import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useRef,
	useSyncExternalStore
} from 'react';
import { useLocale } from '../i18n/LocaleContext';
import { effectiveUnitSystem } from './localeUnits';
import { DEFAULT_UNIT_SYSTEM, type UnitSystem } from './unitSystem';

/** What the components need of the preference, so tests can serve a fixed system. */
export interface UnitPreference {
	subscribe: (listener: () => void) => () => void;
	getSnapshot: () => UnitSystem;
	getServerSnapshot: () => UnitSystem;
	set: (system: UnitSystem) => void;
}

const UnitPreferenceContext = createContext<UnitPreference | undefined>(undefined);

export const UnitPreferenceProvider = UnitPreferenceContext.Provider;

const subscribeNothing = () => () => {};
const metric = () => DEFAULT_UNIT_SYSTEM;

/**
 * The unit system to display: the visitor's preference where the page's language offers it. Metric
 * where no provider is above (isolated renders).
 */
export function useUnitSystem(): UnitSystem {
	const store = useContext(UnitPreferenceContext);
	const locale = useLocale();
	const preferred = useSyncExternalStore(
		store?.subscribe ?? subscribeNothing,
		store?.getSnapshot ?? metric,
		store?.getServerSnapshot ?? metric
	);

	return effectiveUnitSystem(preferred, locale);
}

export function useSetUnitSystem(): (system: UnitSystem) => void {
	const store = useContext(UnitPreferenceContext);

	return useCallback((system: UnitSystem) => store?.set(system), [store]);
}

/**
 * Calls back when the visitor switches unit system. It listens to the preference's own change
 * events, so renders, remounts and the hydration pass from the server's default to a stored
 * preference never count as a switch.
 */
export function useOnUnitSystemChange(onChange: (system: UnitSystem) => void): void {
	const store = useContext(UnitPreferenceContext);
	const latest = useRef(onChange);
	useEffect(() => {
		latest.current = onChange;
	});

	useEffect(() => {
		if (!store) {
			return;
		}
		let seen = store.getSnapshot();

		return store.subscribe(() => {
			const next = store.getSnapshot();
			if (next !== seen) {
				seen = next;
				latest.current(next);
			}
		});
	}, [store]);
}
