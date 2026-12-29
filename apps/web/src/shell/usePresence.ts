import { useEffect, useState } from 'react';

/** How long what covers the stage takes to fade, `--sp-duration-back` in tokens.css. */
export const LEAVING_MS = 320;

export type Presence = 'shown' | 'leaving' | 'gone';

/**
 * Keeps something on the page for as long as its stylesheet needs to fade it. Nothing waits for it:
 * what it covered is already live underneath, and showing it again brings the same instance back.
 */
export function usePresence(shown: boolean): Presence {
	const [presence, setPresence] = useState<Presence>(shown ? 'shown' : 'gone');
	const leaving = !shown && presence !== 'gone';

	if (shown && presence !== 'shown') {
		setPresence('shown');
	} else if (leaving && presence !== 'leaving') {
		setPresence('leaving');
	}

	useEffect(() => {
		if (!leaving) {
			return;
		}
		const timer = setTimeout(() => setPresence('gone'), LEAVING_MS);
		return () => clearTimeout(timer);
	}, [leaving]);

	return presence;
}
