import { unlocalizedPath } from '../i18n/paths';

export interface RoutePusher {
	push(url: string): Promise<boolean>;
}

export function mountainHref(slug: string): string {
	return `/mountains/${encodeURIComponent(slug)}`;
}

// Next rejects a push that a newer navigation replaced; that is supersession, not a failure.
function isCancelledNavigation(error: unknown): boolean {
	return error instanceof Error && 'cancelled' in error && error.cancelled === true;
}

// The router is read per call: Next hands components a new router object on each route change.
export function createNavigate(router: () => RoutePusher): (slug: string) => Promise<boolean> {
	return async (slug) => {
		try {
			return await router().push(mountainHref(slug));
		} catch (error) {
			if (isCancelledNavigation(error)) {
				return false;
			}
			throw error;
		}
	};
}

export interface RouteEvents {
	on(event: 'routeChangeStart', handler: (url: string) => void): void;
	off(event: 'routeChangeStart', handler: (url: string) => void): void;
}

/**
 * Calls `started` with the destination of every route change, as the app's own routes spell it:
 * without a language prefix, which Next adds to the URLs it announces but not to the ones it is
 * given. Observes only: the router is never intercepted, so unrelated navigation behaves as before.
 */
export function bindRouteChanges(events: RouteEvents, started: (url: string) => void): () => void {
	const handler = (url: string) => started(unlocalizedPath(url));
	events.on('routeChangeStart', handler);

	return () => events.off('routeChangeStart', handler);
}
