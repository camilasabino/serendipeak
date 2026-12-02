import { DETAILS_TOGGLE_ID } from './detailsCopy';

export const MOUNTAIN_HEADING_ID = 'mountain-name';

// Focus follows the new mountain only while nobody claimed it: after the user moved on to another
// control, or while a dialog holds it, it must stay where they put it. While the details sheet is
// closed its heading is out of reach, so focus goes to the control that reopens it instead of being
// lost; it is the nearest thing a reader can act on to reach the new mountain's details.
export function focusMountainHeading(origin: HTMLElement | null, doc: Document = document): void {
	const active = doc.activeElement;
	const unclaimed = active === null || active === doc.body || active === origin;
	if (!unclaimed) {
		return;
	}

	const heading = doc.getElementById(MOUNTAIN_HEADING_ID);
	const reachable = heading?.checkVisibility?.({ visibilityProperty: true }) !== false;
	if (reachable) {
		heading?.focus();
		return;
	}

	doc.getElementById(DETAILS_TOGGLE_ID)?.focus();
}
