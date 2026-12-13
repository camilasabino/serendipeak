import type { MountainIndexEntry, MountainIndexResult } from '../api/contract';
import type { MountainApi } from '../api/MountainApi';
import type { Locale } from '../i18n/locales';

export type IndexFailure = 'unreachable' | 'api-error';

export type MountainIndexState =
	| { status: 'idle' }
	| { status: 'loading' }
	| { status: 'ready'; mountains: readonly MountainIndexEntry[] }
	| { status: 'failed'; reason: IndexFailure };

/** Matches the API's own cache lifetime for the index. */
export const INDEX_MAX_AGE_MS = 5 * 60_000;

/** How long after a failed attempt a refresh that nobody is waiting on stays quiet. */
export const FAILED_ATTEMPT_BACKOFF_MS = 30_000;

export interface MountainIndexStoreOptions {
	api: Pick<MountainApi, 'getMountainIndex'>;
	/** The language the index's names are read in; omitted, the default one. */
	locale?: Locale;
	now?: () => number;
	maxAgeMs?: number;
	retryAfterMs?: number;
	onError?: (error: unknown) => void;
}

const IDLE: MountainIndexState = { status: 'idle' };
const LOADING: MountainIndexState = { status: 'loading' };

function reportUnexpectedError(error: unknown): void {
	console.error('The mountain index could not be loaded', error);
}

// One per app and language, shared by every consumer of that language. It loads the index only
// when a consumer asks (search opening) or hands it one (a page rendered with the index), never on
// an ordinary page load. Names differ by language, so an index never serves another language.
//
// The index is fresh for `maxAgeMs` after the last answer that was taken as valid. A stale index
// stays in use while the next ask refreshes it in the background; a failed attempt changes
// nothing about its age, so the old index keeps being served and is tried again once the backoff
// passes. Nothing here runs on a timer: a tab left alone is refreshed by its next ask or wake.
export class MountainIndexStore {
	private snapshot: MountainIndexState = IDLE;
	private loadedAt = 0;
	private failedAt: number | undefined;
	private pending: Promise<void> | undefined;
	// Raised by every seed: an answer requested before it is older than what the seed brought.
	private generation = 0;
	private watchers = 0;
	private readonly listeners = new Set<() => void>();
	private readonly now: () => number;
	private readonly maxAgeMs: number;
	private readonly retryAfterMs: number;
	private readonly onError: (error: unknown) => void;

	constructor(private readonly options: MountainIndexStoreOptions) {
		this.now = options.now ?? Date.now;
		this.maxAgeMs = options.maxAgeMs ?? INDEX_MAX_AGE_MS;
		this.retryAfterMs = options.retryAfterMs ?? FAILED_ATTEMPT_BACKOFF_MS;
		this.onError = options.onError ?? reportUnexpectedError;
	}

	// Arrow properties because React receives them detached (useSyncExternalStore).
	readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	readonly getSnapshot = (): MountainIndexState => this.snapshot;

	/**
	 * Loads an index that is missing or failed, and refreshes one older than the maximum age in the
	 * background, keeping it searchable meanwhile. At most one request is in flight, so answers can
	 * never arrive out of order. Right after a failed refresh the index in use is kept without
	 * asking again, so a backend that is down is not hit on every ask; an index that is missing
	 * is always asked for, since someone is waiting on it.
	 */
	request(): Promise<void> {
		return this.ensure(false);
	}

	/**
	 * Marks the index as on screen: asks for it, and while at least one watcher remains, asks again
	 * whenever the tab comes back to the foreground. One pair of listeners serves every watcher, and
	 * the returned function stops watching (calling it twice is harmless).
	 */
	watch(): () => void {
		this.watchers += 1;
		if (this.watchers === 1) {
			document.addEventListener('visibilitychange', this.wake);
			window.addEventListener('focus', this.wake);
		}
		void this.request();

		let watching = true;
		return () => {
			if (!watching) {
				return;
			}
			watching = false;
			this.watchers -= 1;
			if (this.watchers === 0) {
				document.removeEventListener('visibilitychange', this.wake);
				window.removeEventListener('focus', this.wake);
			}
		};
	}

	/**
	 * Takes an index that a page was rendered with as freshly loaded, so a consumer that asks next
	 * makes no request. A request already in flight no longer counts: it was made before this index
	 * arrived, and its answer is dropped.
	 */
	seed(mountains: readonly MountainIndexEntry[]): void {
		this.generation += 1;
		this.accept(mountains);
	}

	// Focus and visibility changes usually arrive together; the first one refreshes or fails, and
	// the freshness and backoff checks answer the second without a request.
	private readonly wake = (): void => {
		if (document.visibilityState === 'hidden') {
			return;
		}
		void this.ensure(true);
	};

	private ensure(automatic: boolean): Promise<void> {
		if (this.isFresh()) {
			return Promise.resolve();
		}
		if (this.pending) {
			return this.pending;
		}
		if (this.isBackingOff() && (automatic || this.snapshot.status === 'ready')) {
			return Promise.resolve();
		}

		const attempt: Promise<void> = this.load().finally(() => {
			if (this.pending === attempt) {
				this.pending = undefined;
			}
		});
		this.pending = attempt;

		return attempt;
	}

	private isFresh(): boolean {
		return this.snapshot.status === 'ready' && this.now() - this.loadedAt < this.maxAgeMs;
	}

	private isBackingOff(): boolean {
		return this.failedAt !== undefined && this.now() - this.failedAt < this.retryAfterMs;
	}

	private async load(): Promise<void> {
		const generation = this.generation;
		if (this.snapshot.status !== 'ready') {
			this.publish(LOADING);
		}

		const result = await this.fetchIndex();
		if (generation !== this.generation) {
			return;
		}
		if (result.kind === 'found') {
			this.accept(result.mountains);
			return;
		}
		this.failedAt = this.now();
		// A failed refresh keeps the index already shown.
		if (this.snapshot.status !== 'ready') {
			this.publish({
				status: 'failed',
				reason: result.kind === 'unreachable' ? 'unreachable' : 'api-error'
			});
		}
	}

	// An answer identical to the index in use renews its age and nothing else, so what a reader is
	// looking at (results, the highlighted option) does not move for a refresh that changed nothing.
	private accept(mountains: readonly MountainIndexEntry[]): void {
		this.loadedAt = this.now();
		this.failedAt = undefined;
		if (this.snapshot.status === 'ready' && sameIndex(this.snapshot.mountains, mountains)) {
			return;
		}
		this.publish({ status: 'ready', mountains });
	}

	private async fetchIndex(): Promise<MountainIndexResult> {
		try {
			return await this.options.api.getMountainIndex({ locale: this.options.locale });
		} catch (error) {
			this.onError(error);
			return { kind: 'api-error', status: 0 };
		}
	}

	private publish(state: MountainIndexState): void {
		this.snapshot = state;
		for (const listener of [...this.listeners]) {
			listener();
		}
	}
}

function sameIndex(
	current: readonly MountainIndexEntry[],
	next: readonly MountainIndexEntry[]
): boolean {
	return current.length === next.length && JSON.stringify(current) === JSON.stringify(next);
}
