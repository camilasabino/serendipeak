import type { RandomMountainResult } from '../api/contract';
import type { MountainApi } from '../api/MountainApi';
import { prefetchDrawing, prefetchPrimaryImage, type ImagePreloader } from '../media/preload';
import type { Transition, TransitionCoordinator } from '../stage/TransitionCoordinator';
import { mountainHref } from './navigate';
import type { ExploreFailure } from './exploreCopy';

// A failure is kept as its reason, not as text, so it is worded in whatever language the reader is
// in when it is shown.
export type ExploreState =
	| { status: 'idle' }
	| { status: 'loading' }
	| { status: 'failed'; reason: ExploreFailure; from: string };

export interface ExplorerOptions {
	api: Pick<MountainApi, 'getRandomMountain'>;
	coordinator: Pick<TransitionCoordinator, 'begin'>;
	preloader: ImagePreloader;
	/** Resolves true once the destination route is shown, false when a newer navigation replaced it. */
	navigate: (slug: string) => Promise<boolean>;
	/** Called once, while the run is still current, after the destination route is shown. */
	onNavigated?: (slug: string) => void;
	onError?: (error: unknown) => void;
}

interface Run {
	transition?: Transition;
	/** The route this run asked the router for; the route change it causes is not a competitor. */
	route?: string;
}

const IDLE: ExploreState = { status: 'idle' };

function reportUnexpectedError(error: unknown): void {
	console.error('Explore failed unexpectedly', error);
}

function failureReason(result: Exclude<RandomMountainResult, { kind: 'found' }>): ExploreFailure {
	switch (result.kind) {
		case 'unreachable':
		case 'no-eligible-mountains':
			return result.kind;
		default:
			return 'api-error';
	}
}

export class Explorer {
	private snapshot: ExploreState = IDLE;
	private run: Run | undefined;
	private readonly listeners = new Set<() => void>();
	private readonly onError: (error: unknown) => void;

	constructor(private readonly options: ExplorerOptions) {
		this.onError = options.onError ?? reportUnexpectedError;
	}

	// Arrow properties because React receives them detached (useSyncExternalStore).
	readonly subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	readonly getSnapshot = (): ExploreState => this.snapshot;

	async explore(currentSlug: string): Promise<void> {
		if (this.run) {
			return;
		}
		const run: Run = {};
		this.run = run;
		this.publish({ status: 'loading' });

		try {
			await this.travelFrom(currentSlug, run);
		} catch (error) {
			run.transition?.cancel();
			this.onError(error);
			this.publishIfCurrent(run, {
				status: 'failed',
				reason: 'api-error',
				from: currentSlug
			});
		} finally {
			if (this.run === run) {
				this.run = undefined;
			}
		}
	}

	// Any route change the run did not ask for supersedes it. Lookup and photo warm-up cannot be
	// aborted, so a late completion is dropped by the run identity check instead.
	readonly routeChangeStarted = (url: string): void => {
		if (this.run && this.run.route !== url) {
			this.cancel();
		}
	};

	// Leaves the explorer usable again: a remounted control (Strict Mode) reuses the same instance.
	cancel(): void {
		const run = this.run;
		this.run = undefined;
		run?.transition?.cancel();
		this.publish(IDLE);
	}

	private async travelFrom(currentSlug: string, run: Run): Promise<void> {
		const { api, coordinator, preloader, navigate } = this.options;

		const result = await api.getRandomMountain(currentSlug);
		if (this.run !== run) {
			return;
		}
		if (result.kind !== 'found') {
			this.publish({ status: 'failed', reason: failureReason(result), from: currentSlug });
			return;
		}

		const { mountain } = result;
		this.warm(() => {
			prefetchPrimaryImage(preloader, mountain.primaryImage);
			prefetchDrawing(preloader, mountain.slug);
		});

		const transition = coordinator.begin(mountain.slug);
		run.transition = transition;
		run.route = mountainHref(mountain.slug);
		const navigated = await navigate(mountain.slug);
		if (navigated) {
			if (this.run === run && mountain.slug !== currentSlug) {
				this.notifyNavigated(mountain.slug);
			}
			// A camera that failed or was interrupted leaves the destination fully readable, so the
			// outcome is deliberately not surfaced: the page already shows the new mountain.
			await transition.arrival;
		} else {
			transition.cancel();
		}
		this.publishIfCurrent(run, IDLE);
	}

	private notifyNavigated(slug: string): void {
		try {
			this.options.onNavigated?.(slug);
		} catch (error) {
			this.onError(error);
		}
	}

	private warm(preload: () => void): void {
		try {
			preload();
		} catch (error) {
			this.onError(error);
		}
	}

	private publishIfCurrent(run: Run, state: ExploreState): void {
		if (this.run === run) {
			this.publish(state);
		}
	}

	private publish(state: ExploreState): void {
		if (state.status === 'idle' && this.snapshot.status === 'idle') {
			return;
		}
		this.snapshot = state;
		for (const listener of [...this.listeners]) {
			listener();
		}
	}
}
